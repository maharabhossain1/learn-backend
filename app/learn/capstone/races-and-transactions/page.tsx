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
  title: 'Capstone 05 — Races & Transactions',
  description:
    'Three beta bug reports, one root cause: read-modify-write races and non-idempotent writes. Fix vote_count drift with F() expressions, duplicate reviews with unique constraints, and retried reading events with idempotency keys — then prove it with a 20-thread hammer test.',
};

export default function RacesAndTransactionsPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 05"
        title="Races & Transactions"
        intro="We're still in private beta — a few hundred users — and support just forwarded me three bug reports in one week. Individually each looks like a weird one-off. Together they're the same bug wearing three costumes, and it will get catastrophically worse the moment real traffic arrives. Before we go anywhere near launch, Maktabah's write paths need to survive concurrency. This milestone is about making them correct, and — this is the part I'll hold the review on — proving it with a test that hammers them from 20 threads."
      />

      <ConceptBlock title="Three bug reports, one root cause">
        <p>Here are the reports, verbatim from the support queue:</p>
        <p>
          <strong>Bug #1 (data integrity):</strong> &quot;My review shows{' '}
          <strong>41 votes but has 43 vote rows</strong>. I counted them in the admin. Un-voting and
          re-voting doesn&apos;t fix it — the counter and the rows just keep drifting apart.&quot;
        </p>
        <p>
          <strong>Bug #2 (duplicate writes):</strong> &quot;A user managed to{' '}
          <strong>post two reviews on the same book by double-clicking submit</strong>. Our UI
          disables the button, but apparently not fast enough. Both reviews are in the database now,
          which the product spec says should be impossible — one review per user per book.&quot;
        </p>
        <p>
          <strong>Bug #3 (retries):</strong> &quot;My streak counted the same day twice — I was on
          flaky wifi and the app retried. Now <code>GET /api/me/streak/</code> says I read twice as
          long as I did. I want my real numbers back.&quot;
        </p>
        <p>
          All three are the same disease: <strong>read-modify-write races</strong> and{' '}
          <strong>non-idempotent writes</strong>. Our views read state in Python, decide in Python,
          then write — and between the read and the write, another request (a second thread, a
          double-click, a network retry) changed the world. At beta scale this happens once a week.
          At the traffic we&apos;re planning for, it happens constantly. Nothing here is a Django
          bug, a DRF bug, or a Postgres bug — every one of these is a bug in how <em>we</em> use
          them.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The ticket">
        <p>
          <strong>User story:</strong> as a Maktabah user, my vote counts, reviews, and reading
          stats are exactly right no matter how flaky my connection is or how fast I click — because
          a reading platform that miscounts your reading is a reading platform you stop trusting.
        </p>
        <p>Acceptance criteria — every box checked before this ships:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <code>reviews.vote_count</code> can <strong>never</strong> drift from{' '}
            <code>COUNT(*)</code> of matching <code>review_votes</code> rows — proven by a
            concurrent test that hammers vote/unvote from <strong>20 threads</strong> and asserts
            equality at the end.
          </li>
          <li>
            Posting a duplicate review (same user, same book) returns a clean{' '}
            <strong>409 Conflict</strong> even when two requests race — no 500s, no second row.
          </li>
          <li>
            <code>POST /api/reading-events/</code> is{' '}
            <strong>idempotent under client retries</strong>: the client sends an idempotency key,
            and replaying the same request N times produces exactly one row and the same 2xx
            response.
          </li>
          <li>
            A load script <strong>demonstrates each bug before the fix</strong> and its absence
            after — I want to see the failure on demand, not take it on faith.
          </li>
          <li>
            One written paragraph in the PR description on what <strong>autovacuum</strong> does
            with the hot <code>vote_count</code> row after the hammer test, with{' '}
            <code>pg_stat_user_tables</code> numbers to back it up.
          </li>
        </ul>
        <p>
          Constraints: the fixes must hold at the database level — I don&apos;t care how clever the
          serializer validation is, because validation runs <em>before</em> the race window, not
          inside it. Budgets from milestone 04 still apply: ≤ 5 queries per endpoint, and none of
          these fixes may regress the p95 &lt; 50 ms list endpoints.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Reproduce first — never fix a race you can't trigger">
        <p>
          Rule one of concurrency bugs: if you can&apos;t reproduce it on demand, you can&apos;t
          prove you fixed it. A race that fires once a week in beta fires on every run when you aim
          20 threads at it. Here&apos;s the reproduction harness for bug #1 — plain{' '}
          <code>threading</code> against the running dev server (a locustfile works too, but this
          needs zero extra dependencies):
        </p>
        <CodeBlock
          code={`# scripts/hammer_votes.py — run against docker compose's web service
import threading
import requests

BASE = 'http://localhost:8000'
REVIEW_ID = 1
TOKENS = [...]  # 20 distinct users' auth tokens

def vote_unvote(token: str) -> None:
    h = {'Authorization': f'Token {token}'}
    for _ in range(25):
        requests.post(f'{BASE}/api/reviews/{REVIEW_ID}/vote/', headers=h)
        requests.delete(f'{BASE}/api/reviews/{REVIEW_ID}/vote/', headers=h)

threads = [threading.Thread(target=vote_unvote, args=(t,)) for t in TOKENS]
[t.start() for t in threads]
[t.join() for t in threads]

# Every user voted and unvoted 25 times → vote_count MUST be 0
# and review_votes MUST have 0 rows for this review. Check both:
#   docker compose exec db psql -U maktabah -c \\
#     "SELECT vote_count, (SELECT count(*) FROM review_votes
#       WHERE review_id = 1) AS actual FROM reviews WHERE id = 1;"`}
          language="python"
          className="mt-3"
        />
        <p>
          Run this against the current view — the one that does{' '}
          <code>review.vote_count += 1; review.save()</code> — and the counter lands on some random
          nonzero number every single time. Two threads both read <code>vote_count = 40</code>, both
          compute 41, both write 41: one increment vanished. That&apos;s the{' '}
          <strong>lost update</strong> from{' '}
          <Link href="/learn/databases/transactions-isolation" className="text-primary underline">
            lesson 05 — Transactions &amp; Isolation
          </Link>
          , now with a Maktabah bug number attached. Keep this script — the acceptance criteria
          require the before/after demonstration.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The three fix families — and which bug gets which">
        <p>
          There are three standard fixes for read-modify-write races, and picking the right one per
          bug is most of this milestone. You met the machinery in{' '}
          <Link href="/learn/databases/transactions-isolation" className="text-primary underline">
            Transactions &amp; Isolation
          </Link>{' '}
          and{' '}
          <Link href="/learn/databases/locks-deadlocks" className="text-primary underline">
            Locks &amp; Deadlocks
          </Link>{' '}
          — this is where it earns its keep.
        </p>
        <p>
          <strong>Family 1: atomic expressions.</strong> When the operation is a pure
          increment/decrement, don&apos;t read-then-write — push the arithmetic into the UPDATE
          itself. Django&apos;s <code>F()</code> renders{' '}
          <code>UPDATE reviews SET vote_count = vote_count + 1 WHERE id = %s</code>. Postgres takes
          a row lock for the duration of the statement, and each concurrent UPDATE reads the{' '}
          <em>current</em> value under that lock. No gap, no lost update, no explicit locking in
          your code. This is the fix for <code>vote_count</code>.
        </p>
        <p>
          <strong>Family 2: database unique constraint + IntegrityError handling.</strong> When the
          invariant is &quot;at most one row per (X, Y)&quot;, only the database can enforce it —
          schema from milestone 02 already declares <code>UNIQUE(user_id, book_id)</code> on{' '}
          <code>reviews</code> and <code>UNIQUE(review_id, user_id)</code> on{' '}
          <code>review_votes</code>. The application pattern is <code>get_or_create()</code> (which
          handles the race internally by catching the constraint violation and re-fetching) or an
          explicit <code>try/except IntegrityError</code> mapped to 409. This is the fix for the
          double review and the double vote.
        </p>
        <p>
          <strong>Family 3: idempotency key.</strong> When the same <em>logical</em> request may
          legitimately arrive twice (retries!), no constraint on the natural columns can help — a
          user genuinely can read the same chapter twice in a day, so{' '}
          <code>UNIQUE(user_id, chapter_id, occurred_at)</code> would be both too strict and too
          loose. Instead, the <em>client</em> generates a unique key per logical event (a UUID
          minted when the reading session ends, reused across retries), the server stores it in an{' '}
          <code>idempotency_key</code> column with a UNIQUE constraint, and a replay collides with
          the constraint instead of inserting a second row. This is the fix for reading events, and
          it&apos;s the same pattern Stripe uses for payment APIs.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Bug → fix family — why each fits and the others don't"
        columns={['Bug', 'Fix', 'Why not the alternatives?']}
        rows={[
          [
            '#1 vote_count drift',
            "F('vote_count') + 1 — atomic UPDATE, arithmetic in SQL",
            'select_for_update also works but serializes voters behind a lock for no benefit; a unique constraint fixes double-votes, not lost increments',
          ],
          [
            '#2 double review',
            'UNIQUE(user_id, book_id) + IntegrityError → 409',
            'Check-then-create in Python has a race window between the check and the INSERT; serializer validation is UX, not enforcement',
          ],
          [
            '#3 retried reading event',
            'Client idempotency key, UNIQUE column, replay → same response',
            'No natural-column constraint exists (same user CAN read the same chapter twice); dedup-by-timestamp heuristics guess, keys know',
          ],
        ]}
      />

      <ConceptBlock title="Why 'check in Python, then write' is always a race">
        <p>
          The pattern I keep rejecting in review looks responsible:{' '}
          <code>if ReviewVote.objects.filter(review=r, user=u).exists(): return 409</code>, then
          create. It reads like defensive programming. It is a race, <em>always</em>, in every
          framework, and here&apos;s the mechanical reason: the check and the write are two separate
          statements, and under READ COMMITTED each statement sees its own snapshot. Between your
          SELECT (which found nothing) and your INSERT, another request&apos;s INSERT can commit.
          Both requests saw &quot;no existing vote&quot;; both insert. The window is microseconds
          wide, which is why it passes every manual test and every single-threaded test suite — and
          why the double-click found it in week one of beta.
        </p>
        <p>
          No amount of application code closes the window, because the window <em>is</em> the gap
          between two round-trips to the database. Async Python, Go, Rust — same race. The only
          actors that can enforce &quot;at most one&quot; are the ones that see all concurrent
          writers at once: the database (unique constraint, or a lock held across check and write)
          or a single serialized writer. This is why the acceptance criteria say the fix must hold
          at the database level. Keep the serializer validation if you like — it gives polite errors
          on the 99% non-racing path — but it is UX, not correctness.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The MVCC angle: what the hammer test does to the reviews table">
        <p>
          There&apos;s a second-order effect hiding in the fix for bug #1, and it&apos;s why the
          ticket asks for the autovacuum paragraph. From{' '}
          <Link href="/learn/databases/mvcc-vacuum" className="text-primary underline">
            lesson 04 — MVCC &amp; Vacuum
          </Link>
          : Postgres never updates a row in place. Every <code>vote_count = vote_count + 1</code>{' '}
          writes a <strong>whole new row version</strong> and marks the old one dead. Your hammer
          test runs 20 threads × 25 vote/unvote pairs = 1,000 UPDATEs against <em>one</em> review
          row — that&apos;s ~1,000 dead tuples for a table that logically changed by nothing. Run{' '}
          <code>pgstattuple(&apos;reviews&apos;)</code> right after the test and you&apos;ll see{' '}
          <code>dead_tuple_count</code> in the hundreds-to-1,000 range (minus whatever HOT pruning
          and autovacuum already reclaimed); <code>pg_stat_user_tables</code> shows{' '}
          <code>n_tup_upd</code> jumping by 1,000 and <code>n_dead_tup</code> climbing then dropping
          when <code>autovacuum_count</code> ticks up. Hot counter columns are dead-tuple factories.
        </p>
        <p>
          Why we&apos;re not panicking: at 500k rows, autovacuum&apos;s default trigger (~50 + 0.2 ×
          rows ≈ 100k dead tuples) means one hammer test won&apos;t even wake it — and when
          sustained voting does, a vacuum pass over reviews takes seconds and most of these UPDATEs
          qualify for HOT (no indexed column changes), so many dead versions are pruned page-locally
          without vacuum at all. The paragraph I want in the PR is you saying exactly that, with
          your own numbers.
        </p>
        <p>
          <strong>Design note worth one honest paragraph:</strong> the alternative is no counter
          column at all — derive votes with{' '}
          <code>annotate(vote_count=Count(&apos;votes&apos;))</code> or a correlated subquery. Zero
          drift by construction, zero dead tuples on reviews, one less invariant to defend. The
          trade-off: every review list now pays a count against 1.5M <code>review_votes</code> rows
          at read time, and Maktabah is ~95% reads — we&apos;d be moving cost from the rare path
          (voting) to the hot path (browsing). With the index from milestone 04 on{' '}
          <code>review_votes(review_id)</code> it&apos;s defensible either way; we&apos;re keeping
          the counter because reads dominate, and because now it can&apos;t drift.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Transaction boundaries in DRF — where atomic() goes">
        <p>
          The vote endpoint touches two tables: insert into <code>review_votes</code>, increment{' '}
          <code>reviews.vote_count</code>. If the process dies between them, the counter drifts —
          permanently, silently. Those two writes must commit or fail <strong>together</strong>:
          wrap exactly them in <code>with transaction.atomic():</code>, inside the view, as tight as
          possible.
        </p>
        <p>
          Django offers the blunt version: <code>ATOMIC_REQUESTS = True</code> wraps <em>every</em>{' '}
          view in a transaction. Tempting — nobody can ever forget <code>atomic()</code> again — but
          wrong for Maktabah, for reasons straight from the anti-patterns list in{' '}
          <Link href="/learn/databases/transactions-isolation" className="text-primary underline">
            Transactions &amp; Isolation
          </Link>
          : it holds a transaction (and a connection) open for the view&apos;s entire duration,
          including serialization and any external call; it wraps our ~95% read-only endpoints in
          transactions they don&apos;t need, which matters once PgBouncer arrives in milestone 06
          (transaction-mode pooling holds a real connection for the length of every transaction);
          and long-lived transactions pin old snapshots, which blocks vacuum from cleaning the very
          dead tuples the hot counter generates. Narrow <code>atomic()</code> blocks around
          multi-write sequences, nothing wrapping reads — that&apos;s the house style from here on.
        </p>
        <p>
          One sharp edge before you hit it in exercise 2: catching <code>IntegrityError</code>{' '}
          <em>inside</em> an <code>atomic()</code> block leaves the transaction aborted — the next
          query raises <code>TransactionManagementError</code>. Either catch outside the block, or
          wrap just the failing statement in its own inner <code>atomic()</code> (a savepoint) so
          the rollback is partial.
        </p>
      </ConceptBlock>

      <PracticeLab
        title="The work"
        intro="In order — the reproduction script comes first because every fix must be demonstrated against it. All commands run inside docker compose (docker compose exec web python manage.py ...). The schema already has the UNIQUE constraints from milestone 02; this milestone makes the code worthy of them."
        exercises={[
          {
            prompt:
              'Write the race-reproduction script: 20 threads, each doing 25 vote/unvote pairs against one review, then a SQL check comparing vote_count to the actual row count. Run it against the current naive view and record the drift.',
            setup:
              '# current view code (the bug):\nclass ReviewVoteView(APIView):\n    def post(self, request, pk):\n        review = Review.objects.get(pk=pk)\n        if ReviewVote.objects.filter(review=review, user=request.user).exists():\n            return Response(status=409)\n        ReviewVote.objects.create(review=review, user=request.user)\n        review.vote_count += 1\n        review.save()\n        return Response(status=201)',
            hint: 'threading.Thread per user token, join them all, then one SQL query with a scalar subquery to compare the counter to reality. Expect vote_count to be wrong AND possibly duplicate vote rows — the naive view has both bugs.',
            solution:
              "# scripts/hammer_votes.py\nimport threading\nimport requests\n\nBASE = 'http://localhost:8000'\nREVIEW_ID = 1\nTOKENS = open('scripts/tokens.txt').read().split()  # 20 tokens\n\ndef vote_unvote(token: str) -> None:\n    h = {'Authorization': f'Token {token}'}\n    for _ in range(25):\n        requests.post(f'{BASE}/api/reviews/{REVIEW_ID}/vote/', headers=h)\n        requests.delete(f'{BASE}/api/reviews/{REVIEW_ID}/vote/', headers=h)\n\nthreads = [threading.Thread(target=vote_unvote, args=(t,)) for t in TOKENS]\nfor t in threads:\n    t.start()\nfor t in threads:\n    t.join()\nprint('done — now check the DB')\n\n-- the check (psql):\nSELECT vote_count,\n       (SELECT count(*) FROM review_votes WHERE review_id = 1) AS actual\nFROM reviews WHERE id = 1;\n-- naive view, typical run:  vote_count | actual\n--                                  -7 |      0\n-- (negative! unvotes raced too — and some runs leave duplicate vote rows)",
            explanation:
              'Every vote is paired with an unvote, so the only correct end state is vote_count = 0 and zero rows. Any other number is proof of a lost update. Note the counter can go negative — the decrement path has the identical read-modify-write race. A senior interviewer would ask: why 20 threads and not 2? Answer: two threads CAN show it, but 20 makes the collision probability high enough that the test fails deterministically on every run — a flaky reproduction is barely better than none.',
          },
          {
            prompt:
              'Fix vote_count with F() expressions, and rewrite the vote/unvote pair inside transaction.atomic() so the ReviewVote row and the counter always move together — handling the UNIQUE(review_id, user_id) violation as a 409.',
            hint: "F('vote_count') + 1 inside a queryset .update(). Put the create + increment in one atomic() block; catch IntegrityError OUTSIDE the block (or use an inner atomic() as a savepoint). For unvote, only decrement if the delete actually deleted something.",
            solution:
              "from django.db import IntegrityError, transaction\nfrom django.db.models import F\nfrom rest_framework import status\nfrom rest_framework.response import Response\nfrom rest_framework.views import APIView\n\nfrom library.models import Review, ReviewVote\n\n\nclass ReviewVoteView(APIView):\n    def post(self, request, pk):\n        try:\n            with transaction.atomic():\n                ReviewVote.objects.create(review_id=pk, user=request.user)\n                Review.objects.filter(pk=pk).update(\n                    vote_count=F('vote_count') + 1\n                )\n        except IntegrityError:\n            # UNIQUE(review_id, user_id) fired: already voted.\n            # atomic() rolled back, so the counter was NOT incremented.\n            return Response(\n                {'detail': 'You have already voted on this review.'},\n                status=status.HTTP_409_CONFLICT,\n            )\n        return Response(status=status.HTTP_201_CREATED)\n\n    def delete(self, request, pk):\n        with transaction.atomic():\n            deleted, _ = ReviewVote.objects.filter(\n                review_id=pk, user=request.user\n            ).delete()\n            if deleted:\n                Review.objects.filter(pk=pk).update(\n                    vote_count=F('vote_count') - 1\n                )\n        return Response(status=status.HTTP_204_NO_CONTENT)",
            explanation:
              "Three races die at once. F() makes each increment a single atomic UPDATE — Postgres row-locks for the statement, so concurrent increments serialize correctly. The UNIQUE constraint (not an .exists() check) makes double-voting impossible, and because the create and the increment share one atomic() block, a constraint violation rolls back BOTH — the counter only moves when a row actually appeared. The unvote guards the decrement on deleted > 0, so replayed DELETEs can't drive the counter negative. Interviewer probe: why catch IntegrityError outside atomic()? Because inside, the transaction is already aborted and the next query raises TransactionManagementError — the rollback must complete before you touch the connection again.",
          },
          {
            prompt:
              'Fix the double review: POST /api/reviews/ must return 409 under concurrent duplicate submissions — via IntegrityError from UNIQUE(user_id, book_id), not a check-then-create.',
            setup:
              "# current serializer \"fix\" someone proposed in review — explain why it is not enough:\ndef validate(self, data):\n    if Review.objects.filter(user=self.context['request'].user,\n                             book=data['book']).exists():\n        raise ValidationError('You already reviewed this book.')\n    return data",
            hint: 'Keep the serializer validation for friendly errors on the non-racing path if you want — but the view must catch IntegrityError from the INSERT and map it to 409. The constraint already exists from milestone 02.',
            solution:
              "from django.db import IntegrityError\nfrom rest_framework import status\nfrom rest_framework.response import Response\nfrom rest_framework.views import APIView\n\nfrom library.serializers import ReviewSerializer\n\n\nclass ReviewCreateView(APIView):\n    def post(self, request):\n        serializer = ReviewSerializer(\n            data=request.data, context={'request': request}\n        )\n        serializer.is_valid(raise_exception=True)\n        try:\n            review = serializer.save(user=request.user)\n        except IntegrityError:\n            # Two requests passed validation simultaneously;\n            # UNIQUE(user_id, book_id) let exactly one INSERT through.\n            return Response(\n                {'detail': 'You have already reviewed this book.'},\n                status=status.HTTP_409_CONFLICT,\n            )\n        return Response(\n            ReviewSerializer(review).data, status=status.HTTP_201_CREATED\n        )\n\n# Why the serializer validate() alone fails: both double-click requests\n# run .exists() before either INSERT commits. Both see False. Both insert.\n# The SELECT and the INSERT are separate statements — the race lives in\n# the gap between them, and no Python code can close that gap.",
            explanation:
              'The layering is the lesson: serializer validation is the UX layer (nice message, no exception noise, catches 99% of duplicates), the unique constraint is the correctness layer (catches the racing 1% that validation physically cannot). Under the double-click, one request gets 201, the other gets a clean 409 — no 500, no second row. Interviewer probe: why not get_or_create()? It fits when "already exists" should return the existing object as a success; here the product wants an explicit conflict error, so try/except with a 409 expresses the intent better.',
          },
          {
            prompt:
              'Make POST /api/reading-events/ idempotent: add a client-generated idempotency_key column with a UNIQUE constraint, and give the view on-conflict-ignore semantics — a replay returns success without inserting a second row. Full model change + migration + view.',
            hint: 'UUIDField, unique=True, null=True (old rows have no key). The client mints one UUID per logical reading session and reuses it on retry. In the view: insert, catch the violation, return the same 2xx either way. get_or_create(idempotency_key=...) is the compact form.',
            solution:
              "# library/models.py\nclass ReadingEvent(models.Model):\n    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)\n    chapter = models.ForeignKey('library.Chapter', on_delete=models.CASCADE)\n    occurred_at = models.DateTimeField(default=timezone.now)\n    seconds_read = models.IntegerField()\n    idempotency_key = models.UUIDField(unique=True, null=True, blank=True)\n\n# docker compose exec web python manage.py makemigrations library\n# migration: AddField reading_events.idempotency_key uuid NULL UNIQUE\n# (UNIQUE allows many NULLs in Postgres, so historical rows are fine)\n# docker compose exec web python manage.py migrate\n\n# library/views.py\nclass ReadingEventCreateView(APIView):\n    def post(self, request):\n        serializer = ReadingEventSerializer(data=request.data)\n        serializer.is_valid(raise_exception=True)\n        key = serializer.validated_data.get('idempotency_key')\n        if key is None:\n            # No key: legacy client — plain insert, retries WILL duplicate.\n            event = serializer.save(user=request.user)\n            return Response(status=status.HTTP_201_CREATED)\n        event, created = ReadingEvent.objects.get_or_create(\n            idempotency_key=key,\n            defaults={\n                'user': request.user,\n                'chapter': serializer.validated_data['chapter'],\n                'seconds_read': serializer.validated_data['seconds_read'],\n            },\n        )\n        # Replay (created=False) returns the SAME success the original got —\n        # from the client's point of view the retry simply 'worked'.\n        return Response(\n            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK\n        )\n\n# client contract: mint uuid4() when the reading session ends,\n# send it in the body, REUSE the same value on every retry of that event.",
            explanation:
              'get_or_create is itself race-safe: under the hood it tries the INSERT and, on the unique violation, catches IntegrityError inside a savepoint and re-fetches — so even two simultaneous retries produce one row. The key design point is WHO mints the key: only the client knows that two requests are the same logical event, so only a client-generated key works — anything server-side is a heuristic. Interviewer probes: (1) 5M rows and growing at 100M/year — the unique index on the key is the real storage cost of idempotency; (2) production systems expire keys after ~24h and store them in a side table; a column is the right scope for this milestone; (3) 200-on-replay vs 201-on-create is a nice observable distinction, but returning 201 for both is also defensible.',
          },
          {
            prompt:
              'Write the 20-thread proof test: a test case that hammers vote/unvote concurrently and asserts with assertEqual that vote_count equals the actual row count (both zero) at the end. This is the acceptance-criteria gate.',
            setup:
              "# why not Django's default TestCase? It wraps each test in one\n# transaction on one connection — your 20 threads would all see one\n# uncommitted world and the race never fires. You need real commits.",
            hint: 'Use TransactionTestCase (real commits, visible across connections) and threads calling the view logic or the live endpoints. Each thread needs its own DB connection — call connection.close() at thread end or Django leaks them.',
            solution:
              "from concurrent.futures import ThreadPoolExecutor\n\nfrom django.db import connection\nfrom django.test import TransactionTestCase\n\nfrom library.models import Book, Review, ReviewVote\nfrom library.services import vote, unvote  # the atomic() bodies from ex. 2\n\n\nclass VoteRaceTest(TransactionTestCase):\n    THREADS = 20\n    ROUNDS = 25\n\n    def setUp(self):\n        self.users = [\n            User.objects.create_user(f'u{i}') for i in range(self.THREADS)\n        ]\n        book = Book.objects.create(title='Riyadh as-Salihin', slug='riyadh',\n                                   author_name='An-Nawawi', language='ar')\n        self.review = Review.objects.create(\n            user=self.users[0], book=book, rating=5, body='...'\n        )\n\n    def _hammer(self, user):\n        try:\n            for _ in range(self.ROUNDS):\n                vote(self.review.id, user)\n                unvote(self.review.id, user)\n        finally:\n            connection.close()  # each thread opened its own connection\n\n    def test_vote_count_never_drifts(self):\n        with ThreadPoolExecutor(max_workers=self.THREADS) as pool:\n            futures = [pool.submit(self._hammer, u) for u in self.users]\n            for f in futures:\n                f.result()  # re-raise any thread exception\n\n        self.review.refresh_from_db()\n        actual_rows = ReviewVote.objects.filter(review=self.review).count()\n        self.assertEqual(self.review.vote_count, actual_rows)\n        self.assertEqual(self.review.vote_count, 0)\n\n# docker compose exec web python manage.py test library.tests.VoteRaceTest\n# Against the naive view: fails every run (e.g. -7 != 0).\n# Against the F() + atomic() view: passes every run.",
            explanation:
              'TransactionTestCase is the whole trick: regular TestCase runs inside one never-committed transaction, so concurrent threads can never observe each other and the test would pass against broken code — the worst kind of test. With real commits, 20 threads × 25 rounds gives ~1,000 interleaved read-modify-write opportunities; the naive code fails deterministically. The double assertEqual matters: counter == rows proves no drift, counter == 0 proves the vote/unvote pairing itself is correct. Interviewer probe: what about the connection-per-thread cost? That is exactly the pressure PgBouncer relieves in milestone 06.',
          },
          {
            prompt:
              'Measure the MVCC cost: run the hammer test, then inspect dead tuples on reviews with pgstattuple and pg_stat_user_tables. Write the autovacuum paragraph the ticket asks for, backed by your numbers.',
            setup: '-- enable the extension once:\nCREATE EXTENSION IF NOT EXISTS pgstattuple;',
            hint: "pgstattuple('reviews') for dead_tuple_count and dead_tuple_percent; pg_stat_user_tables for n_tup_upd, n_dead_tup, last_autovacuum, autovacuum_count. Compare n_dead_tup to the autovacuum threshold formula: 50 + 0.2 × reltuples.",
            solution:
              "-- right after the hammer test:\nSELECT * FROM pgstattuple('reviews');\n-- typical: dead_tuple_count ≈ 400–900 (of ~1,000 UPDATEs; HOT pruning\n-- already reclaimed some in-page), dead_tuple_percent well under 1%\n-- against 500k live rows.\n\nSELECT n_live_tup, n_dead_tup, n_tup_upd, n_tup_hot_upd,\n       last_autovacuum, autovacuum_count\nFROM pg_stat_user_tables WHERE relname = 'reviews';\n-- n_tup_upd jumped by ~1,000; n_tup_hot_upd shows most were HOT\n-- (vote_count is not indexed, so the new version stays on the same\n-- page when there's room and no index entry is written).\n\n-- autovacuum trigger for this table:\n--   50 + 0.2 × 500,000 = 100,050 dead tuples\n-- 1,000 dead tuples is 1% of the threshold → autovacuum correctly\n-- ignores one hammer run; sustained voting eventually trips it and a\n-- pass over reviews takes seconds.\n\nThe PR paragraph:\n\"Every F() increment UPDATEs the review row, and under MVCC each UPDATE\nwrites a new row version and marks the old one dead — the hammer test's\n~1,000 UPDATEs left ~600 dead tuples on reviews (pgstattuple). Most were\nHOT updates since vote_count isn't indexed, so page-local pruning\nreclaims them without touching indexes. Autovacuum fires at\n50 + 0.2 × n_live_tup ≈ 100k dead tuples for this table, so it stays\nasleep for a single test run and comfortably keeps up with sustained\nvote traffic — a vacuum pass here is seconds, not hours. The one thing\nthat would break this is a long-open transaction pinning an old\nsnapshot (e.g. ATOMIC_REQUESTS wrapping a slow endpoint), which blocks\nvacuum from reclaiming anything newer — one more reason we scoped\natomic() tightly.\"",
            explanation:
              'This exercise turns the abstract MVCC lesson into numbers from your own database. The two insights that matter: hot counter columns are dead-tuple factories but HOT updates plus autovacuum absorb this workload easily at our scale, and the real threat to vacuum is not update volume but long-lived snapshots — which connects directly back to why ATOMIC_REQUESTS was rejected. Interviewer probe: at what point does the counter column lose to an aggregate? When write volume makes the vacuum debt or the update contention on hot rows exceed the read savings — at 95% reads with vote traffic this thin, the counter wins comfortably.',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Three beta bugs — drifting vote_count, double reviews, double-counted reading events — were all read-modify-write races or non-idempotent writes. Same disease, three costumes.',
          'Match the fix family to the bug: F() atomic expressions for pure increments, UNIQUE constraint + IntegrityError → 409 for at-most-one-row invariants, client idempotency keys with a UNIQUE column for legitimate retries.',
          'Check-then-write in Python is always a race — the window is the gap between the SELECT and the INSERT, and only the database (constraint or lock) sees all concurrent writers. Serializer validation is UX, not enforcement.',
          'Multi-table writes (vote row + counter) share one tightly-scoped transaction.atomic(). ATOMIC_REQUESTS is a blunt instrument: it wraps 95%-read traffic in useless transactions, holds connections through serialization, and pins snapshots that block vacuum.',
          'A race fix without a concurrent test is a guess: TransactionTestCase + 20 threads + assertEqual on final counts turns "should be fine" into a failing-then-passing gate.',
          'Every counter UPDATE writes a dead tuple under MVCC — the hammer test left ~600 on reviews — but HOT updates and autovacuum (threshold ≈ 100k dead tuples at our size) absorb it. The alternative, deriving the count with an aggregate, trades that write cost for read cost — wrong trade at 95% reads.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              "In the design review, the tech lead asks: 'Why F(\"vote_count\") + 1 instead of select_for_update, which also fixes the lost update?' What's the strongest answer?",
            options: [
              'select_for_update is deprecated in Django 5 in favor of F() expressions',
              'For a pure increment there is nothing to decide between the read and the write, so pushing the arithmetic into one UPDATE gets correctness for free — select_for_update adds a lock round-trip and serializes voters behind an explicit lock to protect a decision that does not exist',
              'F() is faster because it skips the WHERE clause',
            ],
            answer: 1,
            explanation:
              'select_for_update is for when you must read a value, make a decision in Python, and write based on that decision — the lock holds the row stable across the gap. An increment has no gap: vote_count = vote_count + 1 is decision-free, so a single atomic UPDATE is both correct and cheaper (one statement, row lock held only for its duration). Reaching for locks when an atomic expression suffices is the concurrency equivalent of jumping rungs on the scaling ladder.',
          },
          {
            question:
              'Where in Maktabah WOULD select_for_update be the right tool rather than F() or a constraint?',
            options: [
              'Anywhere we update reading_events, since it is the highest-volume table',
              "A wallet-like invariant — say a future 'donate to digitize a book' feature where a pledge must not exceed the user's remaining balance: read the balance, decide if the pledge is allowed, then write — the decision in the middle needs the row locked across the gap",
              'The books list endpoint, to prevent readers from seeing half-written rows',
            ],
            answer: 1,
            explanation:
              "The signature is read → decide → write, where the decision depends on the value read. 'Balance must never go below zero' cannot be an F() expression (there's a conditional) and isn't a uniqueness fact (no constraint expresses it). SELECT ... FOR UPDATE holds the row from read to commit so the decision stays valid — the classic pattern from lesson 06, Locks & Deadlocks. Readers never need it: MVCC already gives them consistent snapshots without locks, which is why option 3 is a non-problem.",
          },
          {
            question:
              "A reviewer argues: 'The serializer already validates one-review-per-book. The IntegrityError handler is dead code — remove it.' What's wrong with this?",
            options: [
              'Nothing — DRF validation runs atomically with the INSERT, so the constraint can never fire',
              "The validation's .exists() check and the later INSERT are separate statements; two concurrent requests both pass validation before either inserts, and only the UNIQUE constraint stops the second one. The validation is the friendly-message layer; the constraint + handler is the correctness layer",
              'IntegrityError should be handled by middleware instead of per-view',
            ],
            answer: 1,
            explanation:
              'This is the check-then-write fallacy in serializer clothing. Validation runs before the race window, not inside it — under a double-click both requests see no existing review and both proceed to save(). Exactly one INSERT survives the constraint; without the handler, the loser is a 500 in production. Keep both layers: validation for the 99% polite path, the constraint + 409 for the racing 1% that no application code can catch.',
          },
          {
            question:
              "An engineer proposes running the whole app at SERIALIZABLE isolation instead of any of these fixes: 'the database will just prevent all anomalies.' Why does the team say no?",
            options: [
              'SERIALIZABLE does not actually prevent lost updates in Postgres',
              'SERIALIZABLE would be correct but charges rent everywhere: every transaction can now fail with serialization errors (40001), so EVERY write path — not just the three buggy ones — needs retry loops, and the monitoring overhead lands on a 95%-read workload. Targeted fixes (F(), constraints, idempotency keys) solve the actual bugs with zero retry machinery',
              'Django does not support setting the isolation level per connection',
            ],
            answer: 1,
            explanation:
              "SERIALIZABLE genuinely would prevent the lost update and the double review — it's the correctness sledgehammer from lesson 05. The cost is that correctness-by-retry becomes a global contract: any transaction may abort with a serialization failure and must be replayed, including ones that were never racy. The idempotency bug isn't even fixed — two retries are two separate, individually-serializable transactions that both commit. When three targeted, retry-free fixes cover the actual failure modes, the blanket setting is complexity without corresponding benefit.",
          },
          {
            question:
              'What happens to the reading-events idempotency design if a client never sends an idempotency_key?',
            options: [
              'The UNIQUE constraint rejects the second NULL, so old clients break immediately',
              'Nothing enforces deduplication for that client: Postgres allows unlimited NULLs in a UNIQUE column, so keyless requests insert plainly and retries duplicate again — idempotency is a contract that needs both sides. The server-side options are to tolerate it for legacy clients, or require the key and reject keyless writes with a 400 once clients have migrated',
              'Django auto-generates a key server-side, so the guarantee is preserved',
            ],
            answer: 1,
            explanation:
              "NULLs don't collide in a standard UNIQUE index, which is exactly why the migration was safe for historical rows — and exactly why a keyless client gets no protection. A server-generated key is useless for dedup: the server would mint a different key per retry because it cannot know two requests are the same logical event. Only the client has that knowledge, so the fix for keyless clients is client migration plus, eventually, making the key mandatory.",
          },
          {
            question:
              "Spot the race — a teammate ships this streak-freeze feature: 'freezes_left = profile.freezes_left; if freezes_left > 0: profile.freezes_left = freezes_left - 1; profile.save(); apply_freeze()'. Two requests arrive simultaneously for a user with freezes_left = 1. What happens, and what's the right fix?",
            options: [
              'Both read 1, both pass the check, both write 0 and apply a freeze — the user spends one freeze twice. Fix: the check and decrement must be one atomic statement, e.g. a conditional UPDATE (filter(freezes_left__gt=0).update(freezes_left=F("freezes_left") - 1)) and only apply the freeze if it updated a row — or select_for_update around the read-check-write',
              "Postgres detects the conflict and aborts the second request with a deadlock error, so it's self-correcting",
              "The second .save() raises IntegrityError because the row version changed — Django's ORM does optimistic locking by default",
            ],
            answer: 0,
            explanation:
              "Classic read-modify-write with a decision in the middle. No deadlock occurs (each request takes one lock, briefly, in sequence) and Django does no optimistic locking on save() — the second write silently overwrites. The conditional-UPDATE fix is the elegant one: filter(freezes_left__gt=0).update(...) returns the number of rows changed, so the losing request updates 0 rows and skips apply_freeze(). It's the check and the write fused into one statement — the same move as F() on vote_count, one level up in sophistication.",
          },
          {
            question:
              "Six months from now, someone proposes ATOMIC_REQUESTS = True 'so nobody ever forgets a transaction again.' Given where Maktabah is heading (PgBouncer in M6, 40× traffic at M7), what's the strongest objection?",
            options: [
              'ATOMIC_REQUESTS makes every endpoint slower by exactly one round-trip, which breaks the 5-query budget',
              "It wraps every request — including the ~95% that are read-only — in a transaction held open for the view's full duration. Under PgBouncer's transaction pooling that pins a real server connection per request for its whole lifetime, gutting the pool; and long-open transactions pin MVCC snapshots, blocking vacuum on exactly the hot tables the vote traffic bloats",
              'It disables the ability to use transaction.atomic() manually anywhere else in the codebase',
            ],
            answer: 1,
            explanation:
              "The objection is architectural, not micro-performance. Transaction-mode PgBouncer assigns a server connection for the span of each transaction — ATOMIC_REQUESTS makes that span the entire request, serialization included, so pool multiplexing collapses to roughly connection-per-request. Meanwhile every open transaction holds a snapshot, and vacuum cannot reclaim dead tuples newer than the oldest snapshot — on a hot-counter table that's compounding bloat. Manual atomic() still works fine alongside it (option 3 is false); the problem is what the blanket setting costs, not what it forbids.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
