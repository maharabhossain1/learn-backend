import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { ProductionRequest3D } from '@/components/features/learn/three/networking-in-production';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Networking in Production',
  description:
    'The timeout stack, keep-alive across Node/Django/Rails, where TLS actually terminates, and DNS caching mismatches — what a backend engineer actually touches versus what the framework hides.',
};

export default function NetworkingInProductionPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 19"
        title="Networking in Production — What the Framework Doesn't Hide"
        intro="Every lesson so far taught a protocol in isolation. In a real Node, Django, FastAPI, or Rails app, you never touch a raw socket — the framework opens it, times it out, and closes it for you. But the framework's defaults are guesses about your traffic, not facts about it. This lesson is about the handful of places those guesses break, and which layer actually owns the fix."
      />

      <ConceptBlock title="The timeout stack — four layers, one symptom">
        <p>
          A hung request can be killed by four completely different timeouts, each owned by a
          different layer, each invisible from the others. When a request &quot;just hangs&quot; in
          production, the real debugging question isn&apos;t &quot;why is it slow&quot; — it&apos;s
          &quot;which of these four fired, or failed to fire?&quot;
        </p>
        <p>
          <strong>OS / TCP layer:</strong> <code>TCP_KEEPALIVE_TIME</code> and{' '}
          <code>TCP_USER_TIMEOUT</code> decide how long the kernel waits on a silent connection
          before declaring it dead — usually hours by default. This is the layer you learned about
          in the TCP lesson; it almost never fires before the layers above it do.
        </p>
        <p>
          <strong>App socket layer:</strong> the timeout your HTTP server (Node&apos;s{' '}
          <code>http.Server</code>, Gunicorn, Puma) sets on an individual accepted connection — e.g.
          Node&apos;s <code>server.timeout</code>. This closes a connection that&apos;s open but not
          sending data fast enough.
        </p>
        <p>
          <strong>Outbound HTTP client layer:</strong> when your backend calls another service —{' '}
          <code>axios</code>, <code>requests</code>, <code>Faraday</code> — that client has its own
          timeout, usually much shorter than the socket-level one, and it&apos;s the one that
          actually surfaces as a 5xx to your users.
        </p>
        <p>
          <strong>DB / connection pool layer:</strong> <code>statement_timeout</code> in Postgres,
          or a pool checkout timeout (waiting for a free connection) — a completely separate clock
          from all three above, and the one most likely to cascade: a slow query holds a pool
          connection, which starves other requests, which then trip the HTTP client timeout above
          them.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Where each timeout lives"
        columns={['Layer', 'Example setting', 'What it actually protects against']}
        rows={[
          [
            'OS / TCP (kernel)',
            'TCP_USER_TIMEOUT, TCP_KEEPALIVE_TIME',
            'A peer that vanished without a FIN or RST (dead NAT mapping, unplugged cable)',
          ],
          [
            'App socket (your server)',
            "Node's server.timeout / server.headersTimeout",
            'A client that opened a connection but is trickling bytes or never finishing headers (slow-loris)',
          ],
          [
            'Outbound HTTP client',
            'axios timeout, requests timeout=, Faraday.options.timeout',
            'A downstream service that accepted the connection but never responds — this is the one users actually feel',
          ],
          [
            'DB / connection pool',
            'statement_timeout, pool checkout timeout',
            'A slow query or an exhausted pool starving every other request on the same process',
          ],
        ]}
      />

      <ConceptBlock title="Keep-alive across three frameworks — and the 502 it causes">
        <p>
          Keep-alive lets a client reuse one TCP connection for many requests, avoiding a fresh
          handshake each time — this is the same idea from the TCP and HTTP lessons, just applied at
          the framework&apos;s knob for it:
        </p>
        <p>
          <strong>Node.js:</strong> <code>server.keepAliveTimeout</code> (default 5s) controls how
          long Node holds an idle keep-alive socket open waiting for the next request.{' '}
          <code>headersTimeout</code> must be set slightly higher, or Node can reject the next
          request&apos;s headers as they arrive.
        </p>
        <p>
          <strong>Django:</strong> <code>CONN_MAX_AGE</code> controls database connection
          keep-alive, not HTTP keep-alive — that&apos;s normally the job of the WSGI server
          (Gunicorn) or the reverse proxy in front of it. Conflating the two is a common source of
          confusion when a Django deploy &quot;doesn&apos;t seem to respect keep-alive&quot;: check
          Gunicorn&apos;s config, not Django&apos;s.
        </p>
        <p>
          <strong>Rails:</strong> Puma has its own connection-level keep-alive handling, largely
          invisible to app code; the connection pool setting you actually configure in Rails (
          <code>pool:</code> in <code>database.yml</code>) is again about the database, not HTTP.
        </p>
        <p>
          <strong>The classic bug:</strong> an AWS ALB has an idle timeout of 60s. Your Node app has
          the default <code>keepAliveTimeout</code> of 5s. Node closes idle keep-alive connections
          after 5 seconds — but the ALB doesn&apos;t know that and may have already forwarded a new
          request onto that socket in the gap between Node closing it and the ALB noticing. Result:
          intermittent <code>502 Bad Gateway</code>, worse under low traffic (more idle gaps) and
          hard to reproduce locally. The fix is mechanical once you know where to look: set the
          app&apos;s keep-alive timeout <em>higher</em> than the load balancer&apos;s idle timeout,
          never lower.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Where TLS actually terminates">
        <p>
          The TLS lesson covered the handshake itself; in production the more consequential question
          is <em>where</em> that handshake happens relative to your app.
        </p>
        <p>
          <strong>Terminate at the load balancer / reverse proxy:</strong> the LB holds the
          certificate, decrypts, and forwards plain HTTP to your app over a private network. This is
          the default on every managed platform (ALB, Cloudflare, Nginx in front of Gunicorn). Your
          app code never sees TLS at all — it sees plain HTTP, plus a header telling it the original
          request was HTTPS.
        </p>
        <p>
          <strong>The trust boundary this creates:</strong> your app has to trust the{' '}
          <code>X-Forwarded-Proto: https</code> header from the proxy to know the original request
          was encrypted (for building correct redirect URLs, secure cookies, HSTS logic). If your
          app is ever reachable directly, bypassing the proxy, an attacker can forge that header and
          make your app think an unencrypted request was secure. This is exactly the same trust
          problem as <code>X-Forwarded-For</code> from the proxies lesson — solved the same way:
          only trust the header if you control the network path guaranteeing the proxy is the only
          way in.
        </p>
        <p>
          <strong>Terminate in the app itself:</strong> less common, used when you need end-to-end
          encryption inside a private network (e.g. compliance requirements, or a service mesh with
          mutual TLS). Your app process holds the certificate and does the handshake directly — more
          CPU cost per connection, and certificate rotation now touches every app instance instead
          of one LB.
        </p>
      </ConceptBlock>

      <ConceptBlock title="DNS caching mismatches — three clocks that don't agree">
        <p>
          The DNS lesson covered TTLs as a protocol concept; in practice, three separate caches each
          decide independently when to re-resolve a name, and they rarely agree:
        </p>
        <p>
          <strong>The app&apos;s DNS library:</strong> Node&apos;s <code>dns</code> module and many
          HTTP clients cache resolved addresses for the lifetime of a process (or an
          implementation-specific window), sometimes ignoring the DNS record&apos;s actual TTL
          entirely.
        </p>
        <p>
          <strong>The OS resolver:</strong> <code>systemd-resolved</code> or <code>nscd</code>{' '}
          maintain their own cache, generally respecting the record&apos;s TTL — but that&apos;s a
          different cache than the app&apos;s.
        </p>
        <p>
          <strong>Container / Kubernetes DNS:</strong> CoreDNS or the platform&apos;s internal DNS
          often applies its own minimum TTL floor (commonly 5-30s) regardless of what the upstream
          record says.
        </p>
        <p>
          <strong>Why this matters:</strong> when you fail over a service to a new IP (DNS record
          updated), a long-lived process that cached the old address at the app layer keeps calling
          the dead IP until it restarts — no OS-level or container-level TTL expiry helps, because
          the app never asked again. This is why some outage runbooks include &quot;restart the app
          pods&quot; as a failover step: it&apos;s not superstition, it&apos;s clearing a cache
          layer that has no TTL of its own.
        </p>
      </ConceptBlock>

      <Predict
        question="Checkout calls a payments API with axios and no timeout option. Payments accepts the TCP connection but never answers. The app sits behind an ALB with a 60-second idle timeout. What does the user see?"
        options={[
          'A 500 from the app after a few seconds, when axios gives up',
          'A 504 from the ALB after about 60 seconds, while the app is still waiting',
          'The request hangs forever, because nothing has a timeout',
          'A 502 within milliseconds, because the ALB detects the dead upstream',
        ]}
        answer={1}
        explanation="axios has no timeout by default, so the clock that should fire at the app never exists. The next clock out is the load balancer's idle timeout, which ends the request with a 504, while the app keeps holding the socket and the work. In the scene, pick 'No client timeout', send it, and watch which ring turns red. Then compare it with 'Stale DNS', where a client timeout is set."
      >
        <ProductionRequest3D />
      </Predict>

      <CompareTable
        caption="Framework-level networking knobs"
        columns={['Concern', 'Node.js', 'Django / Rails']}
        rows={[
          [
            'HTTP keep-alive',
            'server.keepAliveTimeout, server.headersTimeout',
            'Owned by the app server in front (Gunicorn/Puma), not the framework itself',
          ],
          [
            'DB connection keep-alive',
            'Connection pool option on the DB driver/ORM (e.g. Prisma pool settings)',
            "Django's CONN_MAX_AGE; Rails' database.yml pool: setting",
          ],
          [
            'Outbound request timeout',
            'axios/fetch timeout option — must be set explicitly, no safe default',
            'requests timeout= (Python), Faraday.options.timeout (Ruby) — also opt-in',
          ],
          [
            'TLS trust header',
            'req.headers["x-forwarded-proto"], only trust behind a controlled proxy',
            'request.is_secure() honors SECURE_PROXY_SSL_HEADER once configured in Django',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'A hung request can be killed by four independent timeouts (OS/TCP, app socket, outbound HTTP client, DB pool) — debugging starts with figuring out which one fired.',
          'Keep-alive timeout must be set higher on your app than on any load balancer in front of it, or you get intermittent 502s as the LB reuses a connection your app already closed.',
          "Django's CONN_MAX_AGE and Rails' database.yml pool: setting control DB connection keep-alive, not HTTP keep-alive — that's a separate, proxy-owned concern.",
          'TLS almost always terminates at the load balancer/proxy in production; your app trusts X-Forwarded-Proto for that fact, which is only safe if the proxy is the only path in.',
          "DNS has three independent caches (app library, OS resolver, container DNS) that don't share a clock — a long-lived process can keep calling a dead IP long after DNS itself updated.",
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Users intermittently see 502 errors from your ALB, only during low-traffic periods, and only for a fraction of a second between requests. Your Node app uses default settings. What is the most likely cause?',
            options: [
              'The database connection pool is exhausted',
              "Node's default keepAliveTimeout (5s) is shorter than the ALB's idle timeout (60s), so Node closes idle connections the ALB still considers alive",
              'DNS is returning a stale IP for the backend',
            ],
            answer: 1,
            explanation:
              "This is the classic keep-alive mismatch: the ALB expects a connection to survive up to 60s of idleness, but Node's default 5s keepAliveTimeout closes it first. The ALB occasionally forwards a new request into that just-closed socket. Fix: set the app's keep-alive timeout above the LB's idle timeout.",
          },
          {
            question:
              'A Django app deploy seems to ignore CONN_MAX_AGE and HTTP keep-alive still behaves unexpectedly. Where should you actually look?',
            options: [
              "Django's settings.py has a bug",
              'CONN_MAX_AGE only controls database connection lifetime, not HTTP keep-alive — check the WSGI server (Gunicorn) or reverse proxy config instead',
              'The client browser is not sending the Connection header',
            ],
            answer: 1,
            explanation:
              "CONN_MAX_AGE is a database setting, unrelated to HTTP-level keep-alive. HTTP keep-alive in a Django deployment is owned by whatever's in front of Django — Gunicorn or the reverse proxy — not the Django framework itself.",
          },
          {
            question:
              'Your app reads X-Forwarded-Proto to decide whether to set the Secure flag on cookies. A security review flags this as risky. Why?',
            options: [
              'The header is deprecated in HTTP/2',
              'If the app is ever reachable directly (bypassing the proxy), an attacker can forge X-Forwarded-Proto: https on a plain HTTP request, tricking the app into treating it as encrypted',
              'X-Forwarded-Proto only works with IPv6',
            ],
            answer: 1,
            explanation:
              'X-Forwarded-Proto is only trustworthy if the proxy is the sole path into the app — otherwise a client can set that header directly and spoof "this request was HTTPS" on a request that never was. Same trust-boundary problem as X-Forwarded-For.',
          },
          {
            question:
              'You update a DNS record to fail over to a new server IP. Most clients pick up the change within a minute, but one long-running Node process keeps sending traffic to the dead IP for hours. Why?',
            options: [
              'The DNS record TTL was set too high',
              "The app-layer DNS cache in that process resolved the name once and never asked again — it isn't bound by the OS resolver's or container DNS's TTL",
              'Node does not support DNS failover',
            ],
            answer: 1,
            explanation:
              "The app's own DNS cache (in the process, in the HTTP client, or in Node's dns module) is a separate cache from the OS resolver and container DNS, and doesn't necessarily honor the record's TTL. A long-lived process can hold a stale resolution indefinitely until it restarts.",
          },
          {
            question:
              'A request is slow. You want to find which timeout is actually responsible. Which is the correct order to reason through the four independent timeout layers?',
            options: [
              'DB pool → outbound HTTP client → app socket → OS/TCP — work from the request going out to the raw connection',
              "There's only one timeout that matters: the HTTP client's",
              'They all fire simultaneously so order doesn’t matter',
            ],
            answer: 0,
            explanation:
              'The four layers are independent and can each fail differently: a DB pool exhaustion cascades upward into a client timeout, which is different from an app-socket timeout on a slow-loris client, which is different again from a dead TCP peer the OS eventually notices. Reasoning from the innermost layer (DB/pool) outward to the raw TCP connection is the fastest way to localize which one actually fired.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
