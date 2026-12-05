import type { Metadata } from 'next';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Backend Thinking 01 — Think in Trust Boundaries',
  description:
    'How a senior reviewer reads a backend: list the principals, map every trust boundary, find every path to the same state, and prove each bug with a failing test.',
};

export default function TrustBoundariesPage() {
  return (
    <article>
      <LessonHeader
        section="Backend Thinking · 01"
        title="Think in Trust Boundaries"
        intro="This section is distilled from a real security audit of a Django + DRF investment platform: investors put money into projects, staff approve applications, payments come in through a gateway, profit gets settled yearly, withdrawals go out through a bank CSV. The audit found 20 confirmed bugs — three of them high severity — in code whose core was, honestly, careful. Every lesson here takes one family of those bugs and turns it into a habit of thought you can apply to any backend. Details are anonymized; the patterns are not. This first lesson is the meta-skill: how a strong reviewer looks at a system before reading a single view."
      />

      <ConceptBlock title="Start with principals, not with code">
        <p>
          A junior review opens <code>views.py</code> and reads top to bottom. A senior review
          starts with a list: <strong>who can talk to this system, and what do they own?</strong>{' '}
          For the audited platform that list was:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Guest</strong> — anyone on the internet holding the app-wide API token.
          </li>
          <li>
            <strong>Investor</strong> — a signed-in user who owns a profile, bank accounts,
            applications, payments, withdrawals.
          </li>
          <li>
            <strong>Staff</strong> — <code>is_staff</code>; drives the whole money flow.
          </li>
          <li>
            <strong>Superuser</strong> — the only role allowed to settle a business year.
          </li>
          <li>
            <strong>Machines</strong> — the payment gateway calling back, email webhooks, Celery
            workers.
          </li>
        </ul>
        <p>
          Between every pair is a <strong>trust boundary</strong>, and for each one you write down
          the strongest control that protects it. The audit literally had this table: guest →
          account (OTP + rate limit), investor → other investor (queryset filters), investor → staff
          action (<code>IsAdminUser</code>), staff → superuser action (inline{' '}
          <code>is_superuser</code> check), gateway → payment state (validation API call). Once the
          table exists, the hunt becomes concrete: for each row, try to cross it without passing the
          control.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Anything you ship to a client is public">
        <p>
          The platform guarded its API with an <code>X-API-TOKEN</code> header compared against a
          setting. That token was compiled into the Flutter app and the Next.js admin. Anyone can
          unzip an APK or open DevTools, so the token is <strong>not a secret</strong> — it is an
          app identifier. The audit treated every endpoint guarded only by it as <em>anonymous</em>,
          and that framing is what found the worst bugs: a public payment callback, a guest-readable
          draft, an OTP endpoint any guest could brute-force.
        </p>
        <p>
          The rule generalizes: API keys in mobile apps, Firebase config, &quot;secret&quot; headers
          in a SPA, obfuscated JS constants — none of these authenticate a <em>person</em>.
          Rate-limit by them, analyze by them, but never authorize by them.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The core is careful; the edges bleed">
        <p>
          The audit&apos;s posture summary is worth quoting in spirit: querysets filtered on{' '}
          <code>request.user</code>, state changes locked rows and followed explicit transition
          tables, ledger rows were unique per reference, no raw SQL, private storage with signed
          URLs. <strong>The serious gaps sat at the edges of that core.</strong>
        </p>
        <p>Where are the edges in any Django project?</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Public callbacks and webhooks (no user, no token, <code>AllowAny</code>).
          </li>
          <li>
            Template leftovers — cookiecutter&apos;s <code>/accounts/</code>, <code>/users/</code>,
            allauth MFA pages nobody uses but which are still routed.
          </li>
          <li>
            Generic CRUD routes (a <code>PATCH</code> on a model with powerful side effects).
          </li>
          <li>Nested serializers that re-expose data a dedicated endpoint carefully filters.</li>
          <li>The Django admin — a second login door with its own rules.</li>
          <li>Exports (CSV, PDF) where user strings land in another format.</li>
        </ul>
        <p>
          When time is short, review the edges first. The main flow has been exercised by every
          tester and every user; the edges have been exercised by nobody.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The rule that found the most bugs: every path to the same state">
        <p>
          A control protects an <em>endpoint</em>. An attacker wants a <em>state</em>. If there are
          two endpoints that reach the same state and only one is protected, the control is
          decoration. Three real examples from the audit:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Settling a business year was superuser-only on <code>/settle/</code>. But{' '}
            <code>PATCH /business-years/&#123;id&#125;/</code> (plain staff) left{' '}
            <code>actual_profit</code> and <code>status</code> writable, and{' '}
            <code>perform_update</code> queued the settlement task whenever{' '}
            <code>actual_profit</code> changed. Same state, weaker door.
          </li>
          <li>
            The API login allowed 10 attempts per email per 5 minutes. The stock Django admin login
            checked the same staff passwords with <strong>no limit at all</strong>.
          </li>
          <li>
            <code>/project-updates/</code> hid unpublished drafts from non-staff.{' '}
            <code>GET /projects/&#123;id&#125;/</code> nested <em>every</em> update, drafts
            included, for guests.
          </li>
        </ul>
        <p>
          The technique: pick a sensitive field or state (<code>status=SETTLED</code>,{' '}
          <code>is_staff</code>, a password check, a draft row) and{' '}
          <strong>grep for every writer and every reader</strong>. Serializers with that field
          writable, admin actions, signals, Celery tasks, management commands, nested serializers.
          Then check the control on each one.
        </p>
        <CodeBlock
          code={`# "Who can write BusinessYear.status?" — ask the codebase, not your memory
rg -n "status" app/projects/api/serializers.py   # writable fields?
rg -n "run_settlement_task" -g '*.py'                # who triggers the side effect?
rg -n "class .*BusinessYear.*Admin" -g 'admin.py'    # admin actions?
rg -n "permission_classes" app/projects/api/views.py`}
          language="bash"
          className="mt-3"
        />
      </ConceptBlock>

      <CompareTable
        caption="The reviewer's question per boundary"
        columns={['Boundary', 'Question to ask', 'Real failure found']}
        rows={[
          [
            'Guest → account',
            'Can a guest guess, replay, or race the proof of ownership (OTP, reset, social link)?',
            'OTP attempt counter rolled back on every wrong guess — unlimited tries',
          ],
          [
            'Investor → staff action',
            'Does every staff-only action carry IsAdminUser, or does it inherit a weak default?',
            'ViewSet with no permission_classes: investor approved their own KYC',
          ],
          [
            'Staff → superuser',
            'Can a lower role reach the higher role’s state through any other route?',
            'Plain staff settled a year via PATCH; de-staffed a superuser',
          ],
          [
            'Gateway → payment',
            'Is the callback’s proof bound to *this* transaction, and is it single-use?',
            'One validation id completed a second transaction of the same amount',
          ],
          [
            'Investor → investor',
            'Is every lookup scoped to the owner, including nested and exported data?',
            'Held under test — this boundary was the healthy one',
          ],
        ]}
      />

      <ConceptBlock title="Prove it, don't argue it">
        <p>
          Every finding in the audit came with an <strong>observed result</strong> from a pytest
          file run in a sandbox: &quot;12 wrong reset codes left the try counter at 0; the right
          code then reset a staff password.&quot; Not &quot;this might be exploitable&quot; — a test
          that fails today and passes after the fix. That changes the conversation with the team
          completely: nobody debates a red test.
        </p>
        <p>
          It also kept the audit honest. Fifteen leads stayed in a separate &quot;needs
          validation&quot; file because the deciding fact (a dashboard setting, a proxy config)
          wasn&apos;t in the repo, and one candidate was <em>rejected</em> after the test showed it
          was a documented staff power. Separate what you proved from what you suspect.
        </p>
        <CodeBlock
          code={`# The shape of every finding test: arrange the attacker's position,
# do exactly what they would do, assert the invariant that should hold.
def test_investor_cannot_approve_own_kyc(api, investor, pending_kyc):
    api.force_authenticate(investor)
    r = api.post(f"/api/users/{investor.id}/kyc/approve/")
    assert r.status_code == 403
    pending_kyc.refresh_from_db()
    assert pending_kyc.status == "PENDING"   # the invariant, not just the status code`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="A fix that breaks the shipped app is not a fix">
        <p>
          The audit&apos;s verification pass <em>replaced</em> 14 of its own proposed fixes, because
          several would have broken released mobile apps, made OTPs reusable, or failed every login
          while Redis was down. A web backend with a mobile client has a constraint pure web apps
          don&apos;t: <strong>old app builds stay in the wild for months</strong>.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Add response fields; don&apos;t rename or remove them.</li>
          <li>
            New required request fields go behind a settings flag (default off), turned on once old
            builds are gone.
          </li>
          <li>
            Have clients send <code>X-App-Version</code> / <code>X-App-Platform</code> so you can
            later return <code>426 Upgrade Required</code> below a minimum.
          </li>
          <li>Think about the failure mode of the fix itself (what if Redis is down?).</li>
        </ul>
      </ConceptBlock>

      <PracticeLab
        title="Practice: run the method on your own project"
        intro="Use any Django project you have — a work project, the capstone, a side project. The point is to build the reflex."
        exercises={[
          {
            prompt:
              'Write the principal table for your project: every kind of caller (including machines), what each one owns, and the strongest control on every boundary between them.',
            hint: 'Include the ones people forget: webhook senders, Celery beat, management commands, the Django admin, and "guest holding the public app key".',
            solution:
              '| Principal | Owns | Reaches via |\n|---|---|---|\n| Guest (public app key) | nothing | auth/*, public reads, webhooks |\n| User | profile, orders, payments | JWT + queryset filters |\n| Staff | moderation, refunds | IsAdminUser per action |\n| Superuser | role changes, settlement | inline is_superuser |\n| Gateway | payment status | public callback + validation API |\n| Celery | scheduled state changes | system |\n\nBoundary table:\n| From → To | Strongest control | Weak spot to test |\n|---|---|---|\n| Guest → account | OTP + per-email limit | Is the counter durable? Atomic? |\n| User → other user | get_queryset filter | Nested serializers, exports |\n| User → staff | IsAdminUser | ViewSets with no permission_classes |\n| Staff → superuser | is_superuser in 2 views | Every other writer of the same field |\n| Gateway → payment | validation call | Is the proof bound to this txn? |',
            explanation:
              'The table is the attack plan. Each "weak spot" column is a test you can write in under 30 minutes. Doing this before reading code stops you from spending a day on the healthy core while the public callback goes unread.',
            language: 'markdown',
          },
          {
            prompt:
              'Pick one sensitive state (e.g. order.status = REFUNDED, user.is_staff = True). List every code path in the repo that can produce it, and the permission on each.',
            hint: 'Search for the field name in serializers (writable?), views (perform_update/perform_create), admin.py (actions, list_editable), tasks.py, signals.py, management/commands.',
            solution:
              '# is_staff = True can be written by:\n# 1. createsuperuser / manage.py shell     -> ops only, fine\n# 2. Django admin UserAdmin                  -> is_superuser? check has_change_permission\n# 3. AdminUserSerializer (PATCH /users/{id}) -> fields include is_staff! permission: IsAdminUser\n#    => plain staff can mint staff. Gap.\n# 4. A signal on social signup?              -> grep post_save\n\nrg -n "is_staff" -g "*.py" | rg -v "tests/"',
            explanation:
              'This is exactly how the audit found that plain staff could grant staff and deactivate superusers. Almost always the "official" route is protected and some generic route is not.',
            language: 'bash',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Begin every review with principals and trust boundaries, then hunt each boundary for a way across that skips its control.',
          'Anything compiled into a client — app keys, "secret" headers — is public. Endpoints guarded only by it are anonymous endpoints.',
          'Careful cores usually have bleeding edges: public callbacks, template leftovers, generic PATCH routes, nested serializers, the admin login, exports.',
          'A control protects an endpoint; attackers want a state. Enumerate every writer and reader of a sensitive field and check the control on each.',
          'Prove findings with a failing test that asserts the invariant; keep suspicions separate from proofs.',
          'With mobile clients, fixes must be backward compatible: additive fields, flags, version headers — and consider how the fix itself fails.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Your API requires an X-API-KEY header that is hard-coded in the Android app. A teammate says the newsletter-export endpoint is "protected" because it needs that header. What is the right response?',
            options: [
              'Agree — the header is not documented anywhere, so outsiders cannot know it',
              'Treat the endpoint as anonymous: anyone can extract the key from the APK, so it needs real user authentication and a staff permission',
              'Rotate the key monthly so leaked copies expire',
            ],
            answer: 1,
            explanation:
              'A value shipped to clients identifies the app, not a person. Rotation just breaks old app builds without stopping anyone who extracts the new key from the new build.',
          },
          {
            question:
              'Refunds are protected by a dedicated POST /refund/ with IsSuperuser. Where should you look next?',
            options: [
              'Nowhere — the dedicated endpoint is protected',
              'Every other writer of order.status and refund side effects: generic PATCH serializers, admin actions, Celery tasks, signals',
              'The frontend, to check the refund button is hidden for staff',
            ],
            answer: 1,
            explanation:
              'The "every path to the same state" rule. In the audit, settlement was superuser-only on its endpoint but reachable by plain staff via a PATCH that left the triggering field writable.',
          },
          {
            question:
              'You have half a day to review a large Django codebase. Which order finds the most impactful bugs per hour?',
            options: [
              'Models first, alphabetically, then views',
              'The main happy-path flow, since it handles the most traffic',
              'The edges: AllowAny endpoints and callbacks, leftover template routes, generic CRUD on powerful models, admin login, exports',
            ],
            answer: 2,
            explanation:
              'The happy path is exercised daily by users and QA. Edges are exercised by nobody, and they are where the audit found the high-severity issues.',
          },
          {
            question:
              'A proposed fix makes a new field required on the password-reset confirm request. The mobile app is in the stores. What should happen?',
            options: [
              'Ship it — users will update when reset fails',
              'Make the field optional, gate enforcement behind a settings flag, have new builds send it plus an app-version header, and turn enforcement on once old builds are retired',
              'Do the fix only on the web admin',
            ],
            answer: 1,
            explanation:
              'Old builds stay installed for months; requiring the field breaks password reset for every one of them. Additive change plus a flag plus version headers is the standard rollout.',
          },
          {
            question: 'Which finding write-up is most useful to the team?',
            options: [
              '"The OTP flow might be brute-forceable under some conditions."',
              '"A test submits 12 wrong codes then the right one; the attempt counter stays 0 and the reset succeeds. Expected: 429 after 5." — with the test file attached',
              '"OTP security is weak, recommend a rewrite."',
            ],
            answer: 1,
            explanation:
              'A reproducible test with an observed vs expected result ends debate, becomes the regression test, and tells the fixer exactly what "done" means.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
