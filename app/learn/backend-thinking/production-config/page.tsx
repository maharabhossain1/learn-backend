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
  title: 'Backend Thinking 07 — Production Config & the Endpoint Checklist',
  description:
    'Committed secrets, ALLOWED_HOSTS="*", fail-open limits behind proxies, secrets in Celery args, CI supply chain — plus the seven-question checklist for every endpoint you ship.',
};

export default function ProductionConfigPage() {
  return (
    <article>
      <LessonHeader
        section="Backend Thinking · 07"
        title="Production Config & the Endpoint Checklist"
        intro="The audit's very first recommendation wasn't about code at all: rotate the cloud credentials committed to the repo, today. Configuration is code that nobody reviews, that differs per environment, and that often lives in a dashboard you can't grep. This last lesson covers the config mistakes the audit found, then condenses the whole section into a checklist you can run on every endpoint you write."
      />

      <ConceptBlock title="Secrets in git are already leaked">
        <p>
          A tracked local env file contained a live-looking Cloudflare API token and an AWS key
          pair. The file was named <code>.local</code>, so everyone assumed it was harmless. Once a
          secret is in git history, deleting the line does nothing — every clone has it.{' '}
          <strong>Rotate first</strong>, then clean up, then prevent:
        </p>
        <CodeBlock
          code={`# CI: fail the build on secret patterns (gitleaks, trufflehog, or a simple grep)
gitleaks detect --source . --redact --exit-code 1

# .env.example has KEYS ONLY; real values come from the platform's secret store
CLOUDFLARE_API_TOKEN=
AWS_ACCESS_KEY_ID=`}
          language="bash"
          className="mt-3"
        />
        <p>
          Related: the production app spec was committed with the admin URL and sandbox payment
          credentials; OTP codes and OAuth refresh tokens travelled as Celery task arguments, so
          they persisted in the Redis result backend and showed up in Flower. Pass ids to tasks, not
          secrets; let the task load what it needs.
        </p>
      </ConceptBlock>

      <ConceptBlock title="ALLOWED_HOSTS = '*' is a password-reset bug">
        <p>
          It looks like a convenience setting. But Django builds absolute URLs — including
          password-reset links in emails — from the request&apos;s <code>Host</code> header. With{' '}
          <code>&apos;*&apos;</code>, an attacker requests a reset for the victim with{' '}
          <code>Host: attacker.example</code>; the victim gets a genuine email whose link points to
          the attacker&apos;s server, carrying a working reset key. One click and the key leaks.
          Always list real hostnames, and add a test that refuses <code>&apos;*&apos;</code> in
          production settings.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Behind a proxy, who is the client?">
        <p>
          DRF&apos;s anon throttle identifies clients with <code>X-Forwarded-For</code> when{' '}
          <code>NUM_PROXIES</code> is unset — and takes the whole header, which the client can set.
          Send a different fake <code>X-Forwarded-For</code> per request and you&apos;re a new
          client every time; the per-IP limit never trips. With <code>NUM_PROXIES = 1</code>, DRF
          takes the address your one trusted proxy appended.
        </p>
        <p>
          The opposite failure was also present: the Next.js admin made server-side sign-in calls to
          the API, so every staff login came from <em>one</em> server IP. A guest flooding logins
          from that same bucket (or 100 failed staff logins) could lock all staff out. Know which
          hop each request arrives through, and key limits accordingly (per-target limits like
          per-email don&apos;t depend on IP at all). See the <code>/learn/networking/proxies</code>{' '}
          lesson for X-Forwarded-For mechanics.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Fail open or fail closed — decide on purpose">
        <p>
          Production ran django-redis with <code>IGNORE_EXCEPTIONS=True</code>. Reasonable for a
          page cache: Redis down means slower, not broken. But throttles and per-email counters used
          the same cache, so{' '}
          <strong>when Redis was down, every rate limit silently disappeared</strong>. For routes
          that check a secret (login, OTP, reset), a security control that vanishes under failure is
          a gift to attackers. Use a separate cache alias for security counters, or handle{' '}
          <code>None</code> explicitly.
        </p>
        <p>
          Same family — silent fallbacks: production didn&apos;t require the storage bucket setting;
          without it, uploads (KYC documents!) silently fell back to the local filesystem with
          permanent unsigned <code>/media/</code> URLs. A missing production setting should crash at
          startup, not degrade quietly.
        </p>
        <CodeBlock
          code={`# config/settings/production.py — make unsafe configs impossible to boot
from django.core.exceptions import ImproperlyConfigured

assert not DEBUG
if "*" in ALLOWED_HOSTS:
    raise ImproperlyConfigured("ALLOWED_HOSTS must list real hosts in production")
if PAYMENT_GATEWAY_SANDBOX:
    raise ImproperlyConfigured("Sandbox payment gateway in production")
if not env("STORAGE_BUCKET_NAME", default=""):
    raise ImproperlyConfigured("Private object storage is required in production")
SECURE_HSTS_SECONDS = 31536000   # 60 seconds with preload is a misconfiguration`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="Supply chain and the rest of the hygiene list">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>CI:</strong> third-party actions pinned by SHA, not mutable tags — especially in
            jobs with <code>packages: write</code>. Don&apos;t run fork pull-request code on
            self-hosted runners shared with deploy jobs. Deploy images by digest, not by a mutable
            tag that any workflow can overwrite.
          </li>
          <li>
            <strong>Dependency advisories:</strong> run <code>pip-audit</code> /{' '}
            <code>npm audit</code> / <code>osv-scanner</code> in CI. The audit had to defer this
            entirely — it&apos;s a real gap if nobody runs it.
          </li>
          <li>
            <strong>Caching:</strong> signed-in admin pages and CSV exports were sent with{' '}
            <code>Cache-Control: public, max-age=3600</code>. Authenticated responses must be{' '}
            <code>private, no-store</code>.
          </li>
          <li>
            <strong>CORS:</strong> regexes that match <code>localhost.&lt;any-domain&gt;</code> or
            every preview deploy, with credentials allowed, are one SameSite change away from a
            breach. Anchor them.
          </li>
          <li>
            <strong>Seed commands</strong> that create fixed-password superusers must refuse to run
            outside dev.
          </li>
          <li>
            <strong>Webhook secrets</strong> in a query string end up in access logs — use a header
            or HMAC signature.
          </li>
        </ul>
      </ConceptBlock>

      <CompareTable
        caption="The whole section as one checklist — run it on every endpoint you ship"
        columns={['#', 'Question', 'Lesson']}
        rows={[
          [
            '1',
            'Who can call this, and does the permission class enforce exactly that — including for an owner acting on their own object?',
            '01, 05',
          ],
          [
            '2',
            'Which fields are writable, and should every caller be able to write each one?',
            '05',
          ],
          [
            '3',
            'Is there any other route (PATCH, admin, task, nested serializer, export) that reaches the same state or data? Does it apply the same rule?',
            '01, 05',
          ],
          [
            '4',
            'Is every check-then-write done under a lock that is taken before the check, and backed by a DB constraint?',
            '02, 03',
          ],
          [
            '5',
            'Does anything need to survive a rollback (attempt counters) or must not escape one (.delay → on_commit)?',
            '02',
          ],
          [
            '6',
            'Can an empty, reused or mismatched identifier from the client match the wrong row? Is every proof bound and single-use?',
            '04, 06',
          ],
          [
            '7',
            'Does user input enter markup, CSV or a decoder without escaping or a bound on the expanded size?',
            '06',
          ],
        ]}
      />

      <ConceptBlock title="Also worth copying: what the audit praised">
        <p>
          Learning only from bugs gives a skewed picture. These patterns held up under three waves
          of attack and are worth making your defaults:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Every investor-owned queryset scoped to <code>request.user</code>.
          </li>
          <li>
            Explicit transition tables for state machines, plus <code>select_for_update</code> on
            transitions; idempotent batch confirm/cancel; ledger rows unique per reference.
          </li>
          <li>
            No raw SQL, <code>eval</code>, <code>pickle</code>, <code>yaml.load</code> or{' '}
            <code>subprocess</code> in app code; Celery JSON-only.
          </li>
          <li>
            Server-built storage keys (no path traversal), private buckets, 1-hour signed URLs.
          </li>
          <li>
            Google ID tokens fully verified: signature, issuer, audience,{' '}
            <code>email_verified</code>.
          </li>
          <li>
            CI on <code>pull_request</code> (not <code>pull_request_target</code>) with read-only
            permissions and no secrets.
          </li>
        </ul>
      </ConceptBlock>

      <PracticeLab
        title="Practice: harden a settings file"
        exercises={[
          {
            prompt:
              'Write a pytest that imports production settings with a minimal fake environment and asserts the dangerous values are impossible: DEBUG False, no "*" in ALLOWED_HOSTS, HSTS ≥ 1 year, sandbox gateway off.',
            hint: 'Use monkeypatch.setenv for required env vars, then importlib.reload the settings module.',
            solution:
              'import importlib\nimport pytest\n\nREQUIRED = {\n    "DJANGO_SECRET_KEY": "x" * 50,\n    "DJANGO_ALLOWED_HOSTS": "api.example.com",\n    "DATABASE_URL": "postgres://u:p@localhost/db",\n    "STORAGE_BUCKET_NAME": "private-bucket",\n    "PAYMENT_GATEWAY_SANDBOX": "False",\n}\n\n@pytest.fixture\ndef prod(monkeypatch):\n    for k, v in REQUIRED.items():\n        monkeypatch.setenv(k, v)\n    import config.settings.production as p\n    return importlib.reload(p)\n\ndef test_prod_settings_are_safe(prod):\n    assert prod.DEBUG is False\n    assert "*" not in prod.ALLOWED_HOSTS\n    assert prod.SECURE_HSTS_SECONDS >= 31536000\n    assert prod.PAYMENT_GATEWAY_SANDBOX is False\n\ndef test_wildcard_host_refuses_to_boot(monkeypatch):\n    for k, v in {**REQUIRED, "DJANGO_ALLOWED_HOSTS": "*"}.items():\n        monkeypatch.setenv(k, v)\n    import config.settings.production as p\n    with pytest.raises(Exception):\n        importlib.reload(p)',
            explanation:
              'Settings drift is invisible in code review because the real values live in dashboards. A test plus a boot-time guard means a bad dashboard value crashes the deploy instead of shipping.',
            language: 'python',
          },
          {
            prompt:
              'Run the seven-question checklist on the last endpoint you shipped at work. Write one line per question. Any "I don’t know" is the next thing to check.',
            hint: 'Be honest about question 3 — it needs a grep, not memory.',
            solution:
              '1. Who: IsAuthenticated + owner queryset. Owner on own object: N/A (read-only). ✅\n2. Writable fields: none. ✅\n3. Other paths: admin list_display shows the same model — includes the private notes field. ❌ fix\n4. Lock before check: no writes. ✅\n5. Rollback: no counters, no tasks. ✅\n6. Empty ids: slug from URL, 404 on empty. ✅\n7. Markup/CSV: export button uses the same queryset; no formula neutralisation. ❌ fix',
            explanation:
              'The checklist is only useful if it produces findings. Two minutes per endpoint is cheap compared with an audit finding — or an incident.',
            language: 'markdown',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'A secret committed to git is leaked: rotate first, then remove, then add secret scanning to CI. Pass ids, not secrets, to Celery tasks.',
          'ALLOWED_HOSTS="*" lets attackers put their own host in genuine password-reset emails.',
          'Behind proxies, set NUM_PROXIES correctly, and know when many users share one IP (server-side relays).',
          'Decide fail-open vs fail-closed on purpose: security counters must not vanish when Redis does; missing production settings should crash at boot.',
          'Pin CI actions by SHA and images by digest, run dependency audits, never cache authenticated responses publicly, anchor CORS patterns.',
          'Run the seven-question endpoint checklist on everything you ship — and keep the patterns that held up (scoped querysets, transition tables, row locks, private signed storage).',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You discover an AWS key committed six months ago in a file nobody uses. You delete the file in a new commit. Is the incident closed?',
            options: [
              'Yes, the file is gone',
              'No — the key is in history and every clone; rotate the key immediately, check its usage logs, then consider history rewriting and add secret scanning',
              'Only if the repo is private',
            ],
            answer: 1,
            explanation:
              'Rotation is the only real fix. History rewriting is cleanup, not remediation.',
          },
          {
            question:
              'Production sets ALLOWED_HOSTS = ["*"] "because the load balancer handles hosts". What concrete attack does this allow?',
            options: [
              'SQL injection through the Host header',
              'Password-reset poisoning: Django builds the reset link from the attacker-supplied Host header, so the victim’s email links to the attacker’s server with a valid key',
              'None, if HTTPS is enforced',
            ],
            answer: 1,
            explanation:
              'Absolute URL generation trusts Host. Only listed hosts should reach Django.',
          },
          {
            question:
              'DRF throttles use the default cache, which has IGNORE_EXCEPTIONS=True. Redis restarts during an attack. What happens to login rate limiting?',
            options: [
              'It switches to database counting',
              'It stops limiting until Redis is back — throttles read None and allow the request',
              'Every login fails with 500',
            ],
            answer: 1,
            explanation:
              'Fail-open is right for a page cache, wrong for security counters. Separate them or handle the failure explicitly.',
          },
          {
            question: 'Why pin third-party GitHub Actions by commit SHA instead of @v3?',
            options: [
              'SHAs run faster',
              'Tags are mutable: whoever controls the action repo can repoint v3 to malicious code that then runs with your job’s permissions and secrets',
              'GitHub requires it for self-hosted runners',
            ],
            answer: 1,
            explanation: 'A tag is a pointer someone else controls. A SHA is content-addressed.',
          },
          {
            question:
              'Which checklist question would have caught the "plain staff settle the year via PATCH" bug?',
            options: [
              'Question 7 — markup and CSV',
              'Question 3 — is there another route reaching the same state, and does it apply the same rule?',
              'Question 5 — rollback behaviour',
            ],
            answer: 1,
            explanation:
              'Settlement was protected on its own endpoint; the generic PATCH reached the same state without the superuser check.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
