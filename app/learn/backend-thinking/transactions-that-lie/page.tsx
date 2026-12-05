import type { Metadata } from 'next';
import Link from 'next/link';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Backend Thinking 02 — Transactions That Lie',
  description:
    'A rollback that erases your OTP attempt counter, eligibility checks that run before the lock, get-then-set rate limiters, and Celery tasks that escape a rolled-back request.',
};

export default function TransactionsThatLiePage() {
  return (
    <article>
      <LessonHeader
        section="Backend Thinking · 02"
        title="Transactions That Lie"
        intro="You already know atomic() makes writes all-or-nothing. This lesson is about the surprises on the other side of that guarantee: the writes you WANTED to survive that got rolled back, the checks you thought were protected that ran outside the lock, and the side effects that escaped a rollback. Four of the audit's findings — including one high-severity account takeover — were nothing more than these."
      />

      <ConceptBlock title="Bug 1: the attempt counter that never counts">
        <p>
          The platform had a sensible OTP model: 6 digits, max 5 attempts, then the code is dead.
          The test showed <strong>12 wrong guesses left the counter at 0</strong>, and the right
          code then reset a staff account&apos;s password. Here is the shape of the code:
        </p>
        <CodeBlock
          code={`# settings: ATOMIC_REQUESTS = True  (every request is one transaction)

class OTP(models.Model):
    def verify(self, code: str) -> bool:
        with transaction.atomic():                 # a savepoint, not a commit!
            self.verification_attempts = F("verification_attempts") + 1
            self.save(update_fields=["verification_attempts"])
        if self.verification_attempts >= 5:
            return False
        return constant_time_compare(self.code, code)

# service
@transaction.atomic
def verify_reset_code(email, code):
    otp = OTP.objects.get(email=email, purpose="RESET")
    if not otp.verify(code):
        raise ValidationError("Invalid code")      # ← exception propagates…

# DRF's exception handler calls set_rollback(True)
# → the WHOLE request transaction rolls back
# → the increment inside the savepoint is gone`}
          language="python"
          className="mt-3"
        />
        <p>
          The developer reasonably thought &quot;I wrapped the increment in <code>atomic()</code>,
          so it&apos;s committed.&quot; But a nested <code>atomic()</code> is a{' '}
          <strong>savepoint</strong>. Nothing is durable until the <em>outermost</em> transaction
          commits, and the outermost one is the request — which the wrong-code path always rolls
          back. The counter&apos;s whole purpose is to record failures, and it only survives on
          success. Perfectly inverted.
        </p>
        <p>
          <strong>General law:</strong> any record whose job is to remember a <em>failed</em>{' '}
          attempt (attempt counters, lockouts, audit log of denied access, fraud signals) must be
          written somewhere the failure&apos;s rollback can&apos;t reach.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Fixing it: count outside the transaction">
        <CodeBlock
          code={`from django.core.cache import cache

MAX_ATTEMPTS = 5

def register_attempt(otp_id: int) -> int:
    """Atomic in Redis, and outside the DB transaction — a rollback can't undo it."""
    key = f"otp-attempts:{otp_id}"
    cache.add(key, 0, timeout=15 * 60)    # create only if missing (atomic)
    n = cache.incr(key)                   # atomic increment
    if n is None:                         # django-redis IGNORE_EXCEPTIONS → Redis down
        raise ServiceUnavailable()        # fail CLOSED on a secret-checking route
    return n

def verify_reset_code(email, code):
    otp = OTP.objects.filter(email=email, purpose="RESET", is_used=False).latest("id")
    if register_attempt(otp.id) > MAX_ATTEMPTS:
        raise Throttled()
    with transaction.atomic():
        locked = OTP.objects.select_for_update().get(pk=otp.pk)   # re-read under lock
        if locked.is_used or not constant_time_compare(locked.code, code):
            raise ValidationError("Invalid code")
        locked.is_used = True                                     # single-use, under lock
        locked.save(update_fields=["is_used"])`}
          language="python"
          className="mt-3"
        />
        <p>
          Two things beyond the counter. First, the audit noticed the <em>original proposed fix</em>{' '}
          checked <code>is_used</code> on a stale instance and marked it used with an unlocked
          UPDATE — two concurrent correct submissions both returned True. Lock, then re-read, then
          decide. Second, decide what happens when Redis is down. For a public endpoint that checks
          a secret, &quot;stop counting&quot; is the wrong default.
        </p>
        <p>
          Alternatives if you&apos;d rather keep it in Postgres: write the counter on a{' '}
          <strong>separate database connection</strong> (a second DB alias with autocommit), or
          commit the increment in its own transaction <em>before</em> entering the service
          transaction. What doesn&apos;t work: anything nested inside the request transaction.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Bug 2: the check that ran before the lock">
        <p>
          Reinvestment had a gate: &quot;no reinvestment already in progress for this source
          investment.&quot; The code checked eligibility, <em>then</em> locked the source row,{' '}
          <em>then</em> inserted. Two simultaneous submits both passed the gate; the second waited
          on the lock, got it, and — never re-checking — inserted a second application.{' '}
          <strong>5 out of 5 local attempts</strong> produced two approved reinvestments of the same
          money.
        </p>
        <CodeBlock
          code={`# ❌ check → lock → write: the lock protects nothing
def submit_reinvestment(user, investment_id):
    inv = Investment.objects.get(pk=investment_id, user=user)
    check_eligibility(inv)                       # both requests pass here
    with transaction.atomic():
        Investment.objects.select_for_update().get(pk=inv.pk)   # second one waits…
        return Application.objects.create(source=inv, ...)       # …then inserts anyway

# ✅ lock → check → write, plus a constraint as the backstop
def submit_reinvestment(user, investment_id):
    with transaction.atomic():
        inv = Investment.objects.select_for_update().get(pk=investment_id, user=user)
        check_eligibility(inv)                   # runs on the locked, current row
        return Application.objects.create(source=inv, ...)

class Application(models.Model):
    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["source"],
                condition=~Q(status="REJECTED"),
                name="one_live_reinvestment_per_source",
            )
        ]`}
          language="python"
          className="mt-3"
        />
        <p>
          A lock only helps if{' '}
          <strong>
            every decision that depends on the locked state is made after acquiring it
          </strong>
          . If you see <code>select_for_update()</code> after a <code>check_*</code> or{' '}
          <code>validate_*</code> call, that is a bug until proven otherwise. And the partial unique
          constraint means even a future developer who moves the check back out can&apos;t create
          the duplicate. See{' '}
          <Link href="/learn/databases/locks-deadlocks" className="text-primary underline">
            Locks &amp; Deadlocks
          </Link>{' '}
          for the lock mechanics.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Bug 3: the rate limiter that loses counts">
        <p>
          The per-email login limit was 10 per 5 minutes. Thirty concurrent wrong logins got{' '}
          <strong>30 × 401 and zero 429s</strong>. The limiter did this:
        </p>
        <CodeBlock
          code={`# ❌ two round-trips; concurrent requests read the same value and overwrite each other
count = cache.get(key, 0)
if count >= LIMIT:
    raise Throttled()
cache.set(key, count + 1, timeout=300)

# ✅ one atomic operation; every request moves the counter
added = cache.add(key, 1, timeout=300)   # first request in the window
count = 1 if added else cache.incr(key)
if count is None:                        # Redis down with IGNORE_EXCEPTIONS
    raise ServiceUnavailable()           # or fall back to a stricter local limit
if count > LIMIT:
    raise Throttled(wait=cache.ttl(key))`}
          language="python"
          className="mt-3"
        />
        <p>
          It&apos;s the same read-modify-write race as a <code>vote_count += 1</code>, just in Redis
          instead of Postgres. Telling detail: the project <em>already had</em> a correct atomic
          throttle class elsewhere. The bug was in a hand-rolled mixin written later. When you find
          a correct primitive in a codebase, grep for places that reimplemented it.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Bug 4: side effects that escape the rollback">
        <p>
          The mirror image of bug 1. Several views called <code>send_email.delay(...)</code> or{' '}
          <code>run_settlement_task.delay(...)</code> inside the request transaction. Celery
          publishes to the broker <em>immediately</em>. If the request later rolls back, the task
          still runs — notifying investors of something that didn&apos;t happen, or starting
          settlement against rows that don&apos;t exist (or worse, reading the old state because the
          worker&apos;s query ran before commit).
        </p>
        <CodeBlock
          code={`# ❌ task is in the broker before the data is committed
with transaction.atomic():
    year.actual_profit = new_value
    year.save()
    run_settlement_task.delay(year.id)

# ✅ enqueue only if (and after) the transaction commits
with transaction.atomic():
    year.actual_profit = new_value
    year.save()
    transaction.on_commit(lambda: run_settlement_task.delay(year.id))`}
          language="python"
          className="mt-3"
        />
        <p>
          And a related trap the audit flagged on payment callbacks: holding a{' '}
          <code>select_for_update</code> row lock <strong>while making a blocking HTTP call</strong>{' '}
          to the gateway&apos;s validation API. Every other callback for that row queues behind it,
          each holding a gunicorn thread and a pooled DB connection. Do the network call first, then
          lock briefly to apply the result.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Four bugs, one question: what does the transaction boundary actually guarantee?"
        columns={['Symptom', 'What the dev assumed', 'What actually happens']}
        rows={[
          [
            'Attempt counter stuck at 0',
            'Nested atomic() commits the increment',
            'Nested atomic() is a savepoint; the request rollback discards it',
          ],
          [
            'Duplicate application despite a gate',
            'select_for_update makes the flow safe',
            'The check ran before the lock; waiters never re-check',
          ],
          [
            'Rate limit never trips under burst',
            'Redis is fast so get/set is fine',
            'Two round-trips = lost updates, exactly like an ORM counter',
          ],
          [
            'Email sent for a rolled-back change',
            '.delay() runs after the view returns',
            'The broker receives it immediately; use transaction.on_commit',
          ],
        ]}
      />

      <PracticeLab
        title="Practice: make the race fail on demand"
        intro="Use TransactionTestCase (real commits) and threads, as in the capstone's races milestone."
        exercises={[
          {
            prompt:
              'Write a test that proves an OTP attempt counter is rolled back under ATOMIC_REQUESTS: post 6 wrong codes via the API, then assert the 6th returns 429.',
            hint: 'Use the real API client, not the model method — the bug only exists through the request transaction and the DRF exception handler.',
            solution:
              'from django.test import TransactionTestCase, override_settings\nfrom rest_framework.test import APIClient\n\n\n@override_settings(ATOMIC_REQUESTS=True)\nclass OTPAttemptTest(TransactionTestCase):\n    def test_sixth_wrong_guess_is_throttled(self):\n        user = User.objects.create_user(email="a@x.io", password="pw-123456")\n        otp = OTP.objects.create(email=user.email, purpose="RESET", code="482913")\n        c = APIClient()\n        codes = [r.status_code for r in (\n            c.post("/api/auth/password/reset/verify/", {"email": user.email, "code": "000000"})\n            for _ in range(6)\n        )]\n        assert codes[:5] == [400] * 5\n        assert codes[5] == 429\n        # and the right code must now be refused too\n        r = c.post("/api/auth/password/reset/verify/", {"email": user.email, "code": "482913"})\n        assert r.status_code == 429',
            explanation:
              'Against the buggy code this fails with codes[5] == 400 and the correct code accepted. The lesson: a test calling otp.verify() directly would PASS, because there is no outer transaction to roll back. Test at the layer where the bug lives.',
            language: 'python',
          },
          {
            prompt:
              'Spot the bug and rewrite: a coupon redemption checks `coupon.uses < coupon.max_uses`, then does `with atomic(): Coupon.objects.select_for_update().get(pk=...)`, then increments uses and creates the redemption.',
            hint: 'Move the check after the lock, use the locked instance, and consider whether a conditional UPDATE makes the lock unnecessary.',
            solution:
              "# Option A: lock → check → write\nwith transaction.atomic():\n    c = Coupon.objects.select_for_update().get(pk=coupon_id)\n    if c.uses >= c.max_uses:\n        raise ValidationError('Coupon exhausted')\n    c.uses = F('uses') + 1\n    c.save(update_fields=['uses'])\n    Redemption.objects.create(coupon=c, user=user)\n\n# Option B: fuse check and write into one statement\nwith transaction.atomic():\n    updated = Coupon.objects.filter(pk=coupon_id, uses__lt=F('max_uses')).update(\n        uses=F('uses') + 1\n    )\n    if not updated:\n        raise ValidationError('Coupon exhausted')\n    Redemption.objects.create(coupon_id=coupon_id, user=user)",
            explanation:
              'Option B is a conditional UPDATE: the WHERE clause is the check, Postgres row-locks for the statement, and the loser updates 0 rows. Both options also want UNIQUE(coupon, user) if one-per-user is a rule.',
            language: 'python',
          },
          {
            prompt:
              'Audit a codebase for escaped side effects: find every .delay( / .apply_async( / send_mail( that runs inside a transaction, and convert it.',
            hint: 'If ATOMIC_REQUESTS is True, every call inside a view counts. Otherwise look inside atomic() blocks and @transaction.atomic functions.',
            solution:
              'rg -n "\\.delay\\(|apply_async\\(|send_mail\\(" -g "*.py" | rg -v tests/\n\n# for each hit inside a transaction:\ntransaction.on_commit(lambda: notify_investor.delay(app.id))\n\n# capture values, not mutable objects, in the lambda:\napp_id = app.id\ntransaction.on_commit(lambda: notify_investor.delay(app_id))',
            explanation:
              'on_commit callbacks run only if the outermost transaction commits, and are discarded on rollback. Outside any transaction they run immediately, so the conversion is always safe.',
            language: 'bash',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'A nested atomic() is a savepoint. Nothing is durable until the outermost transaction commits — with ATOMIC_REQUESTS, that is the request.',
          'Records of FAILED attempts (counters, lockouts, denied-access logs) must be written where the failure’s rollback cannot reach: Redis, a separate connection, or an earlier committed transaction.',
          'Lock first, then check, then write. A select_for_update after the eligibility check protects nothing; back it with a partial unique constraint.',
          'cache.get then cache.set is a lost-update race. Use cache.add + cache.incr, and decide explicitly whether to fail open or closed when Redis is down.',
          'Never .delay() inside a transaction; use transaction.on_commit. Never hold a row lock across a blocking network call.',
          'Test concurrency and rollback bugs through the real request layer with TransactionTestCase — unit tests of the model method pass against broken code.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'ATOMIC_REQUESTS is True. A login view increments failed_logins on the user inside `with transaction.atomic():` and then raises AuthenticationFailed. What is stored afterwards?',
            options: [
              'failed_logins + 1, because the inner atomic() block committed',
              'The old value — the inner block is a savepoint, and the exception rolls back the outer request transaction',
              'It depends on the isolation level',
            ],
            answer: 1,
            explanation:
              'Only the outermost atomic() issues COMMIT. DRF marks the request transaction for rollback on the exception, so the savepoint’s work disappears with it.',
          },
          {
            question:
              'Which code correctly prevents two concurrent "withdraw all" requests from both succeeding?',
            options: [
              'if inv.balance > 0: with atomic(): lock(inv); pay(inv.balance)',
              'with atomic(): inv = Investment.objects.select_for_update().get(pk=id); if inv.balance > 0: pay(inv.balance)',
              'Validate balance > 0 in the serializer, then call pay()',
            ],
            answer: 1,
            explanation:
              'The decision must read the locked, current row. Option A decides on a stale read; option C validates before the race window.',
          },
          {
            question:
              'Your rate limiter uses cache.incr correctly, but production sets django-redis IGNORE_EXCEPTIONS=True. Redis goes down. What happens on the login endpoint?',
            options: [
              'incr raises, so every login returns 500',
              'incr returns None; unless you handle it, the limiter silently stops limiting — an attacker’s best moment to brute-force',
              'Django falls back to the database cache automatically',
            ],
            answer: 1,
            explanation:
              'IGNORE_EXCEPTIONS turns errors into None. For routes that check a password or OTP, handle None explicitly: fail closed or use a conservative local fallback.',
          },
          {
            question:
              'A view saves an order inside atomic() and calls send_receipt.delay(order.id). A later line raises and the transaction rolls back. What does the customer experience?',
            options: [
              'Nothing — Celery tasks are deferred until the response is sent',
              'They may receive a receipt for an order that does not exist; the worker may even fail to find the row',
              'Celery detects the rollback and cancels the task',
            ],
            answer: 1,
            explanation:
              'The message hits the broker immediately. transaction.on_commit is the fix: the enqueue happens only after a successful commit.',
          },
          {
            question:
              'Payment success callbacks lock the transaction row, then call the gateway validation API (p95 800 ms), then update the row. Why is this risky?',
            options: [
              'It is not — the lock guarantees only one callback updates the row',
              'Concurrent callbacks for the same row queue behind the lock, each holding a worker thread and DB connection for the network call’s duration — one attacker-chosen transaction id can starve shared workers',
              'Row locks time out after 1 second in Postgres',
            ],
            answer: 1,
            explanation:
              'Locks should cover short, local decisions. Validate over the network first, then lock, re-check status, and apply.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
