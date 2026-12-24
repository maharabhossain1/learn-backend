import { Scale, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { ThreatModel3D } from '@/components/features/learn/three/threat-model';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Threat Modeling a Network',
  description:
    'Assets, attack surface, trust zones and data flows — STRIDE applied to a real backend, threats ranked by likelihood × impact and turned into controls.',
};

export default function ThreatModelingPage() {
  return (
    <article>
      <LessonHeader
        section="Network Security · 01"
        title="Threat Modeling a Network"
        intro="Most breaches are not clever. They are a Redis bound to 0.0.0.0, a webhook nobody verifies, a CI job that can read production keys. Every one of those was visible on a whiteboard before it was exploited. This track teaches you to think like an attacker so you can defend like an engineer — and it starts with no tools at all: a diagram, six letters, and the discipline to ask “what can go wrong here?” at every line you draw."
      />

      <Callout variant="watch-out" icon={Scale} title="Rules of engagement for this whole track">
        <p>
          Everything hands-on in these lessons targets <strong>your own machine</strong>, a lab you
          built (a VM, a <code>docker compose</code> stack), or a system you have{' '}
          <strong>explicit written permission</strong> to test. Scanning, probing or attacking
          systems you don&apos;t own is illegal in most countries (the US CFAA, the UK Computer
          Misuse Act and their equivalents elsewhere) even when “nothing happened”, and it breaks
          the terms of every cloud and hosting provider. Professionals work from a signed scope
          document that names the targets, the dates and the techniques allowed. Do the same, even
          for practice.
        </p>
      </Callout>

      <ConceptBlock title="Think like an attacker, defend like an engineer">
        <p>
          An attacker looks at your system and asks one question:{' '}
          <em>where is the cheapest path to something I want?</em> They don&apos;t care that your
          main API is well tested; they care that the forgotten staging box shares the production
          database password. Threat modeling is doing that search <strong>first</strong>, on
          purpose, while changes are cheap — at design time, not after the incident.
        </p>
        <p>
          The most widely used framing (from Adam Shostack&apos;s work on Microsoft&apos;s SDL) fits
          in four questions you can ask in any design review:
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            <strong>What are we working on?</strong> — draw the system: components, data flows,
            trust boundaries.
          </li>
          <li>
            <strong>What can go wrong?</strong> — walk every element and flow with a checklist
            (STRIDE, below).
          </li>
          <li>
            <strong>What are we going to do about it?</strong> — mitigate, eliminate, transfer, or
            consciously accept each threat.
          </li>
          <li>
            <strong>Did we do a good job?</strong> — verify the controls exist and work: tests,
            scans, configuration checks.
          </li>
        </ol>
        <p>
          Notice what is missing: nobody asks “who would attack us?” first. Guessing the
          attacker&apos;s motives is unreliable. Enumerating what the <em>system</em> allows is not.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Assets: what is actually worth protecting">
        <p>
          Start with what an attacker would want, because it tells you where impact is highest.
          Assets are not only data:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Data</strong> — personal data, password hashes, payment tokens, session stores,
            backups (often the least protected copy of everything).
          </li>
          <li>
            <strong>Capabilities</strong> — the power to deploy code, issue refunds, send email from
            your domain, sign tokens. A stolen deploy key is worth more than most tables.
          </li>
          <li>
            <strong>Availability</strong> — checkout being up during a sale is an asset; so is the
            queue that sends password-reset emails.
          </li>
          <li>
            <strong>Secrets that unlock the above</strong> — API keys, DB credentials, SSH keys,
            cloud IAM roles. These are the stepping stones attackers actually collect.
          </li>
        </ul>
      </ConceptBlock>

      <ConceptBlock title="Attack surface: every place input gets in">
        <p>
          Your <strong>attack surface</strong> is the sum of every point where someone outside a
          boundary can send you input or influence your behaviour. Engineers usually list the public
          API and stop. A realistic list for a modest backend is much longer:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Public HTTP routes — including old versions, debug routes, and the admin panel.</li>
          <li>Webhook endpoints that third parties (payments, email, Git hosting) call.</li>
          <li>SSH on bastions and servers; VPN endpoints; cloud consoles.</li>
          <li>The CI/CD pipeline — anyone who can open a pull request can make it run code.</li>
          <li>DNS records, TLS certificates and the subdomains they reveal.</li>
          <li>
            Dependencies and container base images — someone else&apos;s code running with your
            privileges.
          </li>
          <li>Ports you never meant to publish — the next lesson finds these with a scanner.</li>
        </ul>
        <p>
          Reducing attack surface is the cheapest security control there is. An endpoint that
          doesn&apos;t exist can&apos;t be exploited.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Trust boundaries, zones, and the data-flow diagram">
        <p>
          A <strong>trust boundary</strong> is any line where the level of trust changes: the
          internet meeting your load balancer, your app talking to a third party, a user&apos;s
          request becoming a background job. Group components that trust each other equally into{' '}
          <strong>zones</strong> — internet, edge/DMZ, app tier, data tier — and the boundaries
          between zones are where controls belong: TLS termination, authentication, firewall
          allow-lists, input validation.
        </p>
        <p>
          The standard notation is a <strong>data-flow diagram (DFD)</strong> with only four element
          types, plus the boundaries drawn as dashed lines. Each element type is prone to a
          predictable subset of threats — this mapping (“STRIDE per element”) is what turns a
          diagram into a checklist:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="DFD elements and the threats that apply to them"
        columns={['Element', 'In our backend', 'Threats to check']}
        rows={[
          [
            'External entity',
            'Browser, payment provider, admin, CI',
            'Spoofing, Repudiation — can it pretend to be someone else, or deny what it did?',
          ],
          [
            'Process',
            'Load balancer, app server, worker',
            'All six — processes parse input, hold credentials and make decisions',
          ],
          [
            'Data store',
            'Postgres, Redis, queue, backups',
            'Tampering, Information disclosure, Denial of service (Repudiation if it stores logs)',
          ],
          [
            'Data flow',
            'HTTPS request, SQL connection, webhook POST',
            'Tampering, Information disclosure, Denial of service — anything in transit',
          ],
        ]}
      />

      <Predict
        question="A payment provider POSTs to /webhooks/payments. Your handler parses the JSON and marks the order as paid. It does not verify the provider's signature header. Which STRIDE threat is most directly unaddressed?"
        options={[
          'Denial of service — the provider might send too many webhooks',
          'Spoofing — anyone who finds the URL can pretend to be the provider',
          'Information disclosure — the webhook body contains order IDs',
          'Repudiation — the provider could deny sending it',
        ]}
        answer={1}
        explanation="The handler trusts the claim “I am the payment provider” without proof. That is spoofing: an attack on authenticity. The consequence is tampering with order state (free orders), but the missing control is authentication of the sender — an HMAC signature over the raw body with a shared secret, plus a timestamp to stop replays. STRIDE names the property you failed to protect, which points straight at the fix."
      />

      <ConceptBlock title="STRIDE: six questions, six properties">
        <p>
          STRIDE was created at Microsoft in 1999 as a mnemonic. Each letter is a threat category,
          and each is the violation of one security property — which is what makes it useful: the
          property tells you the family of control that fixes it.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="STRIDE on our backend"
        columns={['Threat → property', 'Concrete example here', 'Typical control']}
        rows={[
          [
            'Spoofing → authenticity',
            'Forged payment webhook; stolen session cookie; stolen SSH key',
            'Signatures (HMAC), MFA, short-lived certificates, mTLS',
          ],
          [
            'Tampering → integrity',
            'Poisoned dependency in CI; SQL injection; cache poisoning',
            'Parameterized queries, signed artifacts, lockfiles, TLS',
          ],
          [
            'Repudiation → non-repudiation',
            'A refund with no record of who issued it; shared “ubuntu” login',
            'Per-person accounts, append-only audit logs shipped off-box',
          ],
          [
            'Information disclosure → confidentiality',
            'Redis with no AUTH on 0.0.0.0; secrets in CI logs; cached private pages',
            'Network allow-lists, encryption, secret masking, Cache-Control: private',
          ],
          [
            'Denial of service → availability',
            'Request floods; unbounded search; queue backlog; pool exhaustion',
            'Rate limits, timeouts, quotas, autoscaling, CDN absorption',
          ],
          [
            'Elevation of privilege → authorization',
            'IDOR on /orders/:id; pickle deserialization in a worker; PR jobs with deploy keys',
            'Object-level authz checks, safe formats (JSON), least-privilege roles',
          ],
        ]}
      />

      <Predict
        question="An attacker gets code execution on the app server through a deserialization bug. Network A is flat: any internal host can reach any other on any port. Network B is segmented: the app may only open connections to Postgres, Redis and the queue. What does segmentation change?"
        options={[
          'Nothing — the app has database credentials either way, so the damage is identical',
          'It stops the breach completely, because the attacker cannot leave the app tier',
          'It shrinks what the attacker can reach next, but the data stores the app legitimately uses are still exposed',
          'It only matters for traffic coming in from the internet, not between internal hosts',
        ]}
        answer={2}
        explanation="Segmentation limits lateral movement — the bastion, the worker and the load balancer stop being one hop away — but it cannot take away access the app genuinely needs. That is why segmentation is paired with least-privilege credentials (the app's DB role can't DROP tables or read the audit schema). In the scene, breach the app on both networks and compare the counter. Then breach CI: a credential path ignores the network entirely."
      >
        <ThreatModel3D />
      </Predict>

      <ConceptBlock title="Blast radius: assume something will be breached">
        <p>
          The scene makes the most important mindset shift in defensive engineering visible:{' '}
          <strong>assume breach</strong>. You will not prevent every bug, so design so that one
          compromised component does limited damage. The <strong>blast radius</strong> of a
          component is everything an attacker can reach from it — over the network <em>and</em> with
          the credentials it holds.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Network segmentation</strong> (security groups, subnets, Kubernetes
            NetworkPolicies) shrinks the network half: each tier can only open the connections it
            needs.
          </li>
          <li>
            <strong>Least-privilege identity</strong> shrinks the credential half: separate DB roles
            for the API and the worker, IAM roles scoped to one bucket, deploy keys that only
            deploy.
          </li>
          <li>
            <strong>Credential paths bypass the network.</strong> CI, cloud IAM and SaaS
            integrations reach your systems through APIs, not packets you can firewall. They need
            their own controls: short-lived OIDC tokens instead of stored keys, protected branches,
            required review, signed artifacts.
          </li>
        </ul>
      </ConceptBlock>

      <ConceptBlock title="Ranking threats: likelihood × impact">
        <p>
          A real model produces dozens of threats. You cannot fix them all this sprint, so rank
          them. The simplest scheme that works is a 1–5 score for <strong>likelihood</strong> (how
          reachable and how easy) times a 1–5 score for <strong>impact</strong> (what the attacker
          gets). Heavier scoring systems exist — DREAD fell out of use because its five scores were
          too subjective, and CVSS scores <em>known vulnerabilities</em> rather than design threats
          — but a two-number product forces the useful argument: “is this really reachable from the
          internet?”
        </p>
        <p>Likelihood goes up when the entry point is public, unauthenticated, or well known:</p>
      </ConceptBlock>

      <CompareTable
        caption="A slice of the threat register (L × I, highest first)"
        columns={['Threat', 'Likelihood × Impact', 'Why']}
        rows={[
          [
            'Forged payment webhook marks orders paid',
            '5 × 5 = 25',
            'Public URL, no auth, direct money impact. Fix this week.',
          ],
          [
            'PR pipeline can read prod deploy keys',
            '3 × 5 = 15',
            'Anyone who can open a PR can run code in CI. Total compromise.',
          ],
          [
            'Redis reachable without AUTH from app subnet',
            '2 × 5 = 10',
            'Needs a foothold first, but exposes every session.',
          ],
          [
            'Search endpoint has no rate limit',
            '4 × 2 = 8',
            'Easy to trigger; degrades but does not leak data.',
          ],
          [
            'Shared “ubuntu” SSH login on bastion',
            '2 × 3 = 6',
            'Doesn’t enable an attack; makes every incident unprovable.',
          ],
        ]}
      />

      <ConceptBlock title="Turning threats into controls">
        <p>
          Each ranked threat gets one of four decisions: <strong>mitigate</strong> (add a control),{' '}
          <strong>eliminate</strong> (remove the feature or the exposure), <strong>transfer</strong>{' '}
          (a provider or insurer takes it), or <strong>accept</strong> (written down, with an owner
          and a review date). And every control should come with how you will <em>verify</em> it —
          the fourth question. A control nobody tests quietly disappears in the next refactor.
        </p>
        <p>
          Good registers also mix control types. <strong>Prevent</strong> (signature check),{' '}
          <strong>detect</strong> (alert when a webhook fails verification), and{' '}
          <strong>respond</strong> (a runbook to rotate the webhook secret). Prevention fails
          eventually; detection tells you when.
        </p>
        <CodeBlock
          code={`# threat-register.yaml — lives in the repo, reviewed like code
- id: T-01
  element: provider -> lb -> app  (POST /webhooks/payments)
  stride: [Spoofing, Tampering]
  threat: Anyone can POST a fake "payment.succeeded" event
  score: { likelihood: 5, impact: 5 }
  decision: mitigate
  controls:
    prevent: Verify HMAC-SHA256 of the raw body; reject if timestamp > 5 min old
    detect:  Alert on > 5 signature failures / 10 min
    respond: Runbook — rotate webhook secret in provider dashboard + vault
  verify: test_webhook_rejects_unsigned_body, test_webhook_rejects_replay
  owner: payments-team

- id: T-07
  element: app -> redis
  stride: [Information disclosure]
  threat: Any foothold on the app subnet reads all sessions
  score: { likelihood: 2, impact: 5 }
  decision: mitigate
  controls:
    prevent: requirepass/ACL user, bind to private IP, SG allows app SG only
  verify: CI job runs "redis-cli -h redis PING" without auth and expects NOAUTH`}
          language="yaml"
          className="mt-3"
        />
      </ConceptBlock>

      <Callout variant="pattern" icon={ShieldCheck} title="Keep the model alive">
        <p>
          A threat model is not a document you write once. Revisit it whenever a change{' '}
          <strong>adds a flow that crosses a boundary</strong>: a new third-party integration, a new
          public route, a new queue consumer, a new person with production access. Ten minutes on
          the diagram in the design review is cheaper than any incident.
        </p>
      </Callout>

      <PracticeLab
        title="Practice: model your own stack"
        intro="Use a project you run locally with docker compose (or any side project). Everything here is read-only inspection of your own machine."
        exercises={[
          {
            prompt:
              'Draw the data-flow diagram of your stack: list every service, every flow between them (who opens the connection), the external entities, and draw the trust boundaries.',
            hint: 'docker compose config --services lists the services; docker compose ps shows published ports; look at environment variables to see who connects to whom (DATABASE_URL, REDIS_URL). Do not forget yourself (docker exec, psql from the host) and CI.',
            solution:
              '# Services: web (Next.js), api (Django), worker (Celery), db (Postgres), redis\n# External entities: browser, Stripe (webhooks), me (psql/ssh), GitHub Actions\n\nbrowser  --HTTPS-->  web            [boundary: internet | app]\nbrowser  --HTTPS-->  api            [boundary: internet | app]\nstripe   --POST /webhooks--> api    [boundary: internet | app]\napi      --SQL-->    db             [boundary: app | data]\napi      --RESP-->   redis          [boundary: app | data]\nworker   --RESP-->   redis (broker) [boundary: app | data]\nworker   --SQL-->    db             [boundary: app | data]\nme       --psql-->   db (5432 published!)   [boundary: host | data]\nGitHub Actions --deploy key--> server       [credential path]',
            explanation:
              'Writing "who opens the connection" for every arrow is what exposes surprises — like a database port published to the host that nothing in the design needs. Each arrow crossing a boundary is a row you will STRIDE in the next exercise.',
            language: 'bash',
          },
          {
            prompt:
              'Run STRIDE on every flow that crosses a boundary. Write at least six threats into a register with likelihood × impact scores, and pick your top three with a control and a way to verify each.',
            hint: 'Use the per-element table: external entities get S and R, processes get all six, data stores and flows get T, I, D. Score likelihood high when the entry point is public or unauthenticated.',
            solution:
              '- id: T-01\n  flow: stripe -> api /webhooks\n  stride: [S, T]\n  threat: forged event marks order paid\n  score: 5 x 5\n  control: verify Stripe-Signature (HMAC) + tolerance window\n  verify: test posting an unsigned body returns 400\n\n- id: T-02\n  flow: me -> db (5432 published on 0.0.0.0)\n  stride: [S, I]\n  threat: anyone on the same Wi-Fi reaches Postgres with the default password\n  score: 3 x 5\n  control: publish as 127.0.0.1:5432:5432 or not at all; strong password\n  verify: from another device, nc -vz <laptop-ip> 5432 fails\n\n- id: T-03\n  flow: GitHub Actions -> server\n  stride: [T, E]\n  threat: a PR workflow reads the deploy secret\n  score: 3 x 5\n  control: deploy only from protected main via OIDC, no secrets on pull_request\n  verify: workflow file review + branch protection rule exists',
            explanation:
              'The ranking almost always puts an unauthenticated public entry point first. Notice every control has a verification step — that is what keeps it from silently disappearing.',
            language: 'yaml',
          },
          {
            prompt:
              'Check one assumption from your model against reality: which ports on your machine are listening, and on which address?',
            hint: 'macOS: lsof -iTCP -sTCP:LISTEN -n -P. Linux: ss -tlnp. Look at the address column: 127.0.0.1 is local only, 0.0.0.0 / * means every interface.',
            solution:
              '$ lsof -iTCP -sTCP:LISTEN -n -P\nCOMMAND   PID  USER  FD  TYPE  NODE NAME\nnode     4120  me    23u IPv6  TCP  *:3000 (LISTEN)\ncom.docke 812  me    91u IPv6  TCP  *:5432 (LISTEN)   # <- every interface\ncom.docke 812  me    95u IPv4  TCP  127.0.0.1:6379 (LISTEN)\n\n# docker-compose.yml fix: publish to loopback only\nservices:\n  db:\n    ports:\n      - "127.0.0.1:5432:5432"',
            explanation:
              'Docker publishes "5432:5432" on all interfaces by default, so your dev database is reachable by anyone on the same network. The model said "data tier: app only"; reality disagreed. That gap between diagram and machine is exactly what the next lesson hunts with a scanner.',
            language: 'bash',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Only test systems you own or are explicitly authorised in writing to test. Everything in this track runs against localhost or your own lab.',
          'Four questions: what are we working on, what can go wrong, what will we do about it, did we do a good job.',
          'Assets include capabilities (deploy, refund, send email) and the secrets that unlock them — not just data.',
          'Draw a data-flow diagram with trust boundaries; controls belong on the lines that cross them.',
          'STRIDE = Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege — each the violation of one property, which points to the control family.',
          'Assume breach: segmentation shrinks the network blast radius, least privilege shrinks the credential blast radius, and credential paths like CI bypass the network entirely.',
          'Rank by likelihood × impact, decide mitigate / eliminate / transfer / accept, and give every control a way to verify it.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Your team puts Postgres, Redis and the API in separate security groups. A reviewer says "this doesn\'t protect us if the API is compromised." Is the reviewer right?',
            options: [
              'No — attackers cannot cross security groups',
              'Partly — the API can still reach the data stores it legitimately uses with its own credentials, so least-privilege DB roles matter as much as the groups',
              'Yes — security groups only filter internet traffic, so they do nothing internally',
            ],
            answer: 1,
            explanation:
              'Segmentation stops lateral movement to things the API never talks to, but the API must reach Postgres. What the attacker can do there is decided by the API’s database role: can it read every schema, DROP tables, COPY to a file? Shrink both halves of the blast radius.',
          },
          {
            question:
              'An internal admin dashboard is only reachable over the company VPN, so the team skips authentication on it. Which threat does this design under-weight?',
            options: [
              'Denial of service from the internet',
              'Spoofing and elevation of privilege from anything already inside — a phished laptop on the VPN, or a compromised internal service',
              'Tampering with TLS certificates',
            ],
            answer: 1,
            explanation:
              '"Inside the network" is a location, not an identity. Assume breach: a single compromised VPN laptop becomes an admin. Zero-trust designs authenticate every request regardless of where it comes from.',
          },
          {
            question:
              'A GitHub Actions workflow runs on every pull request, including from forks, and has the production deploy key in its environment. How would you score and fix it?',
            options: [
              'Low likelihood — attackers do not know the repo exists',
              'High likelihood and high impact: anyone who can open a PR can run code that reads the key. Never expose deploy secrets to PR workflows; deploy only from protected branches with short-lived OIDC credentials',
              'Medium — it is fine as long as the key is masked in logs',
            ],
            answer: 1,
            explanation:
              'Log masking hides the value from casual reading, not from code that sends it elsewhere. The control is to make the secret unavailable to untrusted triggers, and to prefer short-lived credentials so a leak expires quickly.',
          },
          {
            question:
              'An engineer ran a destructive SQL command on production through the bastion. Everyone logs in as the shared user "deploy". Which STRIDE category describes the failure, and what is the control?',
            options: [
              'Repudiation — without per-person identities and session logging, nobody can prove who did it',
              'Tampering — the fix is encrypting the database',
              'Information disclosure — the fix is a stronger password on "deploy"',
            ],
            answer: 0,
            explanation:
              'Repudiation is about being able to prove actions. Per-person SSH certificates (or SSO-backed access), sudo logging and session recording shipped off the box make actions attributable.',
          },
          {
            question: 'You have time to fix one thing this week. Which threat goes first?',
            options: [
              'Redis has no password but is reachable only from the app subnet (needs a prior foothold)',
              'The password-reset endpoint has no rate limit and is public, so tokens can be guessed at scale',
              'Logs are kept for 7 days instead of 30',
            ],
            answer: 1,
            explanation:
              'Public, unauthenticated and directly leading to account takeover: high likelihood × high impact. The Redis issue matters, but its likelihood depends on another bug first. Log retention matters for response, not prevention.',
          },
          {
            question:
              'A new feature adds an inbound webhook from a shipping provider. What should happen to the threat model?',
            options: [
              'Nothing — webhooks are covered by the existing API threat model',
              'Add the provider as an external entity and the webhook as a boundary-crossing flow, then STRIDE it (signature verification, replay protection, rate limits, input validation)',
              'Only update it if the provider has had a security incident',
            ],
            answer: 1,
            explanation:
              'Every new flow across a trust boundary is a new row in the model. Webhooks are classic gaps: public, unauthenticated by default, and trusted by the code that handles them.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
