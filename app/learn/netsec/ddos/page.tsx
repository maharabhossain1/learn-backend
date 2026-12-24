import { Gauge, Scale, Siren } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { DdosFlood3D } from '@/components/features/learn/three/ddos';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Network Security 06 — DDoS: Floods, Amplification & Mitigation',
  description:
    'Volumetric, protocol and application-layer DDoS: SYN floods and SYN cookies, reflection and amplification, HTTP floods and slowloris, and the mitigation layers a backend engineer owns.',
};

export default function DdosPage() {
  return (
    <article>
      <LessonHeader
        section="Network Security · 06"
        title="DDoS: Floods, Amplification & Mitigation"
        intro="Most attacks try to get in. A denial-of-service attack only tries to use up something your service needs: bandwidth, connection slots, CPU, database connections, or your cloud budget. The attacker wins on cost — a cheap request that is expensive for you to handle. The defence is knowing which resource each attack targets, and which layer of your stack can protect it."
      />

      <Callout variant="watch-out" icon={Scale} title="Only flood what you own">
        <p>
          Same rule as{' '}
          <Link href="/learn/netsec/threat-modeling" className="text-primary underline">
            lesson 01
          </Link>
          : load tests and labs in this lesson run only against systems you own or are authorised
          to test, at rates your hosting provider allows. Running a DoS against someone else, or
          paying a &ldquo;stresser&rdquo; service to do it, is a crime in most countries.
        </p>
      </Callout>

      <ConceptBlock title="Three classes, three different resources">
        <p>
          &ldquo;DDoS&rdquo; is one word for three quite different problems. The{' '}
          <strong>distributed</strong> part — thousands of hijacked devices (a botnet) or abused
          third-party servers — mainly makes blocking by source IP useless. What matters for
          defence is <strong>which resource runs out first</strong>:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The three classes of DDoS"
        columns={['Class', 'Exhausts', 'Examples · measured in']}
        rows={[
          [
            'Volumetric',
            'The pipe: your uplink, your provider’s port, the router in front of you',
            'UDP floods, DNS / NTP / memcached amplification · Gbps',
          ],
          [
            'Protocol / state exhaustion',
            'Connection-tracking tables: SYN backlog, firewall and load-balancer state',
            'SYN floods, ACK floods, fragment floods · packets per second',
          ],
          [
            'Application layer (L7)',
            'Workers, CPU, DB connections, money — whatever one request costs you',
            'HTTP floods on expensive endpoints, cache busting, slowloris · requests per second',
          ],
        ]}
      />

      <Predict
        question="Your API suddenly rejects new connections. Graphs: uplink at 30%, CPU at 10%, existing keep-alive connections still work fine. A capture shows a huge number of TCP SYNs from random source IPs that never complete the handshake. What has run out?"
        options={[
          'Bandwidth — the uplink is the bottleneck',
          'The kernel’s queue of half-open connections waiting for the client’s ACK',
          'Application worker threads',
          'File descriptors for open sockets',
        ]}
        answer={1}
        explanation="Each SYN makes the kernel store a half-open connection (SYN-RECV) and retry its SYN-ACK for a while. Spoofed sources never answer, so entries pile up until the SYN backlog is full and real users' SYNs are dropped. The link and CPU are almost idle, which is what makes this class confusing on dashboards. Keep-alive connections already got past the handshake, so they still work."
      />

      <ConceptBlock title="SYN floods and how SYN cookies defuse them">
        <p>
          Recall the three-way handshake from the TCP lesson. When a SYN arrives, the server
          allocates a small record for the half-open connection and waits. A SYN flood sends SYNs
          with spoofed source addresses: the SYN-ACKs go to hosts that never asked, nobody ACKs, and
          every slot stays taken until it times out. One cheap packet for the attacker, one held
          slot for you.
        </p>
        <p>
          <strong>SYN cookies</strong> remove the stored state. When the backlog is under pressure,
          the server stores nothing; instead it encodes what it would have stored — a coarse
          timestamp, the client&apos;s MSS, and a keyed hash of the connection&apos;s addresses
          and ports — <em>into the initial sequence number</em> of its SYN-ACK. A real client
          echoes that number + 1 in its ACK; the server recomputes the hash, and if it matches,
          builds the connection right then. Spoofed SYNs never come back, so they cost a SYN-ACK
          and nothing else.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="SYN cookies: state lives in the packet, not the server"
        leftActor="Client"
        rightActor="Server (backlog full)"
        autoPlayMs={1800}
        steps={[
          {
            from: 'left',
            label: 'SYN  seq=x',
            detail:
              'Arrives while the SYN backlog is full. Without cookies this SYN would be dropped and the user would wait for a retry.',
          },
          {
            from: 'right',
            label: 'SYN-ACK  seq=cookie, ack=x+1',
            detail:
              'cookie = time slot + MSS code + HMAC(secret, src ip, src port, dst ip, dst port, time). Nothing is stored on the server.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'ACK  ack=cookie+1',
            detail:
              'Only a client that really received the SYN-ACK can send this. Spoofed sources never do.',
          },
          {
            from: 'right',
            label: 'recompute HMAC → match → ESTABLISHED',
            detail:
              'The server checks the hash and time slot, recovers the MSS, and creates the connection only now. Cost of a spoofed SYN: one SYN-ACK.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Reflection and amplification">
        <p>
          UDP has no handshake, so the receiver cannot tell whether the source address is real. A{' '}
          <strong>reflection</strong> attack spoofs the <em>victim&apos;s</em> IP as the source of
          small requests to thousands of public servers — open DNS resolvers, NTP servers, exposed
          memcached — and they all send their answers to the victim. The victim never talks to the
          attacker, and the traffic comes from legitimate servers all over the internet.
        </p>
        <p>
          <strong>Amplification</strong> is what makes this devastating: pick a request whose answer
          is far bigger than the question. The bandwidth amplification factor is response bytes ÷
          request bytes. US-CERT alert TA14-017A measured:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Bandwidth amplification factors (US-CERT TA14-017A)"
        columns={['Protocol', 'Amplification factor', 'Abused feature']}
        rows={[
          ['DNS', '28 – 54×', 'Large answers (e.g. ANY, DNSSEC) from open resolvers'],
          ['NTP', '556.9×', 'monlist: returns the last 600 clients that talked to the server'],
          ['CharGEN', '358.8×', 'Legacy service that answers any packet with random characters'],
          ['SSDP', '30.8×', 'UPnP discovery on home routers exposed to the internet'],
          ['memcached', '10,000 – 51,000×', 'UDP get of a large stored value'],
        ]}
      />

      <ConceptBlock title="BCP 38 and your part in it">
        <p>
          Spoofing only works because many networks forward packets with source addresses that
          could not have come from inside them. <strong>BCP 38</strong> (RFC 2827, ingress
          filtering) says every network should drop outgoing packets whose source address
          isn&apos;t one of its own. If everyone did, reflection would be impossible. Not everyone
          does, so the internet still depends on the second line: don&apos;t run open reflectors.
          That is your part as a backend engineer — no DNS resolver open to the internet, memcached
          and Redis bound to private interfaces only, UDP services rate-limited. In 2018 exposed
          memcached servers were used to hit GitHub with about 1.35 Tbps.
        </p>
      </ConceptBlock>

      <Predict
        question="In the scene, start a DNS reflection attack. Your uplink meter shows FULL. You can switch on exactly one defence. Which one brings real users back?"
        options={[
          'SYN cookies',
          'A per-IP rate limit in your API gateway',
          'An anycast CDN / scrubbing service in front of your origin',
          'None of them — you must add more app servers',
        ]}
        answer={2}
        explanation="A full pipe can only be fixed upstream of the pipe. Anything on your server — SYN cookies, rate limiting, more instances behind the same uplink — sees the flood only after it has already filled the link. A scrubbing provider announces your prefix from many sites (anycast), so the flood is split across their huge capacity and the unsolicited DNS answers are dropped there. Now try the SYN flood and the HTTP flood: each one needs a different defence."
      >
        <DdosFlood3D />
      </Predict>

      <ConceptBlock title="Application-layer floods: valid requests, real cost">
        <p>
          L7 floods are the hardest for anyone but you to stop, because every request is valid:
          real IPs, complete TLS handshakes, plausible headers. A scrubbing center sees normal HTTPS.
          The attacker simply chooses the requests that cost you the most:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Expensive endpoints</strong> — search with wildcards, login (bcrypt is slow on
            purpose), report exports, deep GraphQL queries, anything that misses the cache and hits
            the database.
          </li>
          <li>
            <strong>Cache busting</strong> — <code>/search?q=shoes&amp;_=8f3a91</code>: a random
            query string makes every request a cache miss, so the CDN forwards all of them to your
            origin.
          </li>
          <li>
            <strong>Slowloris</strong> — open many connections and send headers a byte at a time,
            never finishing. Servers with one thread per connection run out of threads with almost
            no traffic at all. Event-loop servers (nginx) plus header/body timeouts defuse it.
          </li>
        </ul>
        <CodeBlock
          code={`# nginx in front of your app
limit_req_zone  $binary_remote_addr zone=per_ip:10m rate=10r/s;
limit_conn_zone $binary_remote_addr zone=conns:10m;

server {
  client_header_timeout 10s;   # slowloris: finish your headers or go away
  client_body_timeout   10s;
  limit_conn conns 20;         # max open connections per IP

  location /search {
    limit_req zone=per_ip burst=20 nodelay;   # token-bucket-style limit, 429 above it
    limit_req_status 429;
    proxy_pass http://app;
  }
}`}
          language="plaintext"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="Rate limiting: the token bucket">
        <p>
          Almost every rate limiter is a <strong>token bucket</strong>: each key (an IP, a user, an
          API key) has a bucket of size <em>burst</em> that refills at <em>rate</em> tokens per
          second; each request takes a token, and no token means 429. It allows short bursts and
          caps the long-run rate. The interesting decision is the <strong>key</strong>:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Per IP</strong> works before login and is cheap, but one corporate NAT or mobile
            carrier (CGNAT) can put thousands of users behind one IP, and a large botnet stays under
            any per-IP limit. Group IPv6 by /64, since one host often controls a whole /64.
          </li>
          <li>
            <strong>Per user / API key</strong> is fair and precise, but only after
            authentication — so the login endpoint itself still needs per-IP and per-account limits.
          </li>
          <li>
            <strong>Per route</strong> — a much lower limit on <code>/export</code> than on{' '}
            <code>/health</code> — reflects what each request actually costs you.
          </li>
        </ul>
        <CodeBlock
          code={`import time

class TokenBucket:
    def __init__(self, rate: float, burst: int):
        self.rate, self.burst = rate, burst
        self.tokens, self.updated = float(burst), time.monotonic()

    def allow(self) -> bool:
        now = time.monotonic()
        # refill for the time since the last call, capped at burst
        self.tokens = min(self.burst, self.tokens + (now - self.updated) * self.rate)
        self.updated = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False          # caller returns 429 + Retry-After`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="The rest of the defence in depth">
        <p>
          <strong>Anycast + scrubbing / CDN</strong> absorbs volumetric and protocol floods with
          capacity you could never buy yourself, and terminates TLS so L7 rules can run at the edge.
          It only helps if attackers cannot reach your origin directly: allow inbound traffic only
          from the provider&apos;s ranges, and never leak the origin IP in DNS history or email
          headers.
        </p>
        <p>
          <strong>Caching</strong> turns expensive requests into cheap ones. Normalise the cache
          key — drop unknown query parameters, sort the rest — so cache-busting strings stop
          working.
        </p>
        <p>
          <strong>Autoscaling</strong> buys time, not safety. Every new instance shares the same
          database, and the bill grows with the flood (&ldquo;denial of wallet&rdquo;, especially
          with serverless). Set maximum replica counts and budget alerts.
        </p>
        <p>
          <strong>Load shedding and circuit breakers</strong> fail fast instead of failing slowly:
          reject with <code>503</code> + <code>Retry-After</code> when queues pass a limit, give
          priority to logged-in or paying traffic, and trip a breaker around the database so a
          flood on <code>/search</code> doesn&apos;t take <code>/checkout</code> down too.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Who controls what during a DDoS"
        columns={['Layer', 'Provider / ISP controls', 'You (backend engineer) control']}
        rows={[
          [
            'Volumetric (L3)',
            'Upstream capacity, anycast, scrubbing, blackholing your prefix',
            'Buying the service; locking the origin to its IP ranges; not running open reflectors',
          ],
          [
            'Protocol (L4)',
            'SYN proxying at the edge, stateless filtering',
            'SYN cookies on, sensible backlog and timeouts, LB connection limits',
          ],
          [
            'Application (L7)',
            'WAF rules, bot scoring, challenge pages, edge rate limits',
            'Cost of each endpoint, caching and cache keys, rate-limit keys, timeouts, shedding, autoscaling caps',
          ],
        ]}
      />

      <Callout variant="pattern" icon={Siren} title="Incident checklist: when the graphs go vertical">
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            <strong>Confirm it is an attack</strong> — not a deploy, a marketing email, or a retry
            storm from your own clients. Check recent changes first.
          </li>
          <li>
            <strong>Classify it</strong>: which meter is full — bandwidth, packets/conn-state, or
            app/DB? That decides who can help.
          </li>
          <li>
            <strong>Call the provider early</strong> for volumetric floods; enable &ldquo;under
            attack&rdquo; mode or stricter WAF rules.
          </li>
          <li>
            <strong>Find the signature</strong> in access logs: route, user agent, query pattern,
            ASN or country — then block or challenge it at the edge, not in the app.
          </li>
          <li>
            <strong>Protect the core</strong>: tighten rate limits on the hot route, shed
            non-critical features, serve stale cache.
          </li>
          <li>
            <strong>Communicate</strong> on the status page; watch for a second attack hiding a
            break-in attempt.
          </li>
          <li>
            <strong>Afterwards</strong>: write it up, keep the rules that worked as presets, and
            load-test the endpoint that fell over.
          </li>
        </ol>
      </Callout>

      <Callout variant="concept" icon={Gauge} title="Know your numbers before the attack">
        <p>
          You cannot tell &ldquo;abnormal&rdquo; without a baseline. Know your normal requests per
          second per route, p99 latency, and the requests per second at which each critical endpoint
          starts to degrade. That last number, from a load test on your own staging environment, is
          what you set rate limits and autoscaling caps from.
        </p>
      </Callout>

      <PracticeLab
        title="Measure and defend your own service"
        intro="Run these on your own laptop, VM or staging environment only — never against a host you don't own."
        exercises={[
          {
            prompt:
              'On a Linux machine you own, check whether SYN cookies are enabled, how big the SYN backlog is, and whether the kernel has ever overflowed it.',
            hint: 'sysctl reads kernel settings. `ss` shows sockets by state. `nstat` / `netstat -s` count SYN drops and cookies sent.',
            solution: `sysctl net.ipv4.tcp_syncookies net.ipv4.tcp_max_syn_backlog net.core.somaxconn
# tcp_syncookies = 1 → cookies are sent only when the backlog overflows (the default)

ss -n state syn-recv | wc -l          # half-open connections right now
ss -lnt                                # Recv-Q/Send-Q on LISTEN = accept queue use / size

nstat -az | grep -iE "SyncookiesSent|ListenOverflows|ListenDrops"`,
            explanation:
              'A non-zero SyncookiesSent means the backlog filled up at some point — real attack or real traffic spike. ListenOverflows means the accept queue (completed connections your app has not accepted yet) overflowed: that is an app too slow to accept(), not a SYN flood. Telling those two apart is the point.',
            language: 'bash',
          },
          {
            prompt:
              'Extend the TokenBucket above into a per-key limiter for a web app, and write a test proving that a burst of 25 requests with burst=20, rate=10/s lets exactly 20 through.',
            hint: 'Keep a dict of key → bucket. Inject a fake clock so the test does not depend on real time.',
            solution: `class Limiter:
    def __init__(self, rate, burst, clock=time.monotonic):
        self.rate, self.burst, self.clock = rate, burst, clock
        self.buckets: dict[str, tuple[float, float]] = {}   # key → (tokens, updated)

    def allow(self, key: str) -> bool:
        now = self.clock()
        tokens, updated = self.buckets.get(key, (self.burst, now))
        tokens = min(self.burst, tokens + (now - updated) * self.rate)
        ok = tokens >= 1
        self.buckets[key] = (tokens - 1 if ok else tokens, now)
        return ok

def test_burst_then_refill():
    t = [0.0]
    lim = Limiter(rate=10, burst=20, clock=lambda: t[0])
    assert sum(lim.allow("1.2.3.4") for _ in range(25)) == 20
    t[0] += 0.5                       # half a second refills 5 tokens
    assert sum(lim.allow("1.2.3.4") for _ in range(10)) == 5
    assert lim.allow("5.6.7.8")       # other keys are unaffected`,
            explanation:
              'In production this state lives in Redis (one atomic Lua script or INCR + EXPIRE per window) so every app instance shares it, and stale keys must expire or the dict grows without bound — a memory-exhaustion DoS of its own.',
            language: 'python',
          },
          {
            prompt:
              'Find your most expensive endpoint. Load-test a cached GET on your own staging server twice: once with the same URL, once with a random query string on every request. Compare p99 latency and origin CPU.',
            hint: 'hey or oha generate load. A cache-busting run can be scripted with a loop of curl calls adding $RANDOM, or with a load tool that supports URL templates.',
            solution: `# Same URL every time (should be served from cache)
hey -z 30s -c 20 https://staging.your-app.example/products?category=shoes

# Cache-busting: a new query string per request
for i in $(seq 1 2000); do
  echo "https://staging.your-app.example/products?category=shoes&_=$RANDOM$i"
done > urls.txt
xargs -P 20 -n 1 curl -s -o /dev/null -w "%{time_total}\\n" < urls.txt | sort -n | tail -20`,
            explanation:
              'If the second run is much slower and origin CPU jumps, an attacker can bypass your cache for free. Fix: normalise the cache key (ignore unknown params) at the CDN or reverse proxy, then rerun. Note the requests per second where p99 doubles — that is your real capacity number.',
            language: 'bash',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'DDoS attacks exhaust a resource: bandwidth (volumetric), connection state (protocol) or per-request cost (application). Classify first — each needs a different defence.',
          'SYN floods fill the half-open backlog; SYN cookies store that state in the SYN-ACK sequence number, so spoofed SYNs cost almost nothing.',
          'Reflection spoofs the victim’s IP so third-party servers flood it; amplification picks requests with huge answers (DNS 28–54×, NTP ~557×, memcached up to 51,000×). BCP 38 and closing open reflectors are the cure.',
          'A full pipe can only be fixed upstream: anycast, scrubbing and CDNs — with the origin locked to the provider’s IP ranges.',
          'L7 floods are yours to handle: cheap endpoints, normalised cache keys, token-bucket limits keyed sensibly, timeouts, load shedding and capped autoscaling.',
          'Have an incident checklist and baseline numbers ready before the attack, not during it.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'During an attack, your uplink is at 100% with UDP packets from port 53 of thousands of different DNS servers. Your app servers are at 5% CPU. What is the attack, and where is the fix?',
            options: [
              'An HTTP flood; add a per-IP rate limit in the app',
              'DNS reflection/amplification; it must be absorbed upstream — scrubbing/CDN or the ISP — because your pipe is already full',
              'A SYN flood; enable SYN cookies',
              'A DNS outage at your registrar; switch DNS providers',
            ],
            answer: 1,
            explanation:
              'Answers you never asked for, from many legitimate resolvers, filling the link: classic reflection. Nothing you do behind a saturated link helps. Blocking UDP source port 53 at your own firewall also fails for the same reason — the packets have already used the bandwidth by the time they reach it.',
          },
          {
            question:
              'After enabling SYN cookies, a SYN flood no longer hurts your server. Why can’t the attacker defeat cookies by sending the final ACK too?',
            options: [
              'They can, easily — SYN cookies only slow them down',
              'With spoofed source IPs they never receive the SYN-ACK, so they cannot know the cookie value to ACK; and if they use real IPs to complete handshakes, it becomes an L7/connection flood traceable to those IPs',
              'The ACK must be encrypted with TLS',
              'SYN cookies block all IPs that sent more than one SYN',
            ],
            answer: 1,
            explanation:
              'The cookie is a keyed hash the attacker cannot predict, and the SYN-ACK goes to the spoofed address. Completing handshakes requires real, reachable IPs — which removes spoofing, exposes the sources, and moves the fight to connection limits and rate limiting.',
          },
          {
            question:
              'Your CDN shows a 99% cache hit rate normally. During an incident the origin melts while the CDN reports an 8% hit rate. Logs show GET /products?category=shoes&_=<random>. Best fix?',
            options: [
              'Add more origin servers',
              'Normalise the cache key at the CDN so unknown query parameters are ignored, and add a rate limit on the route',
              'Turn off the CDN so traffic is spread more evenly',
              'Block all GET requests with query strings',
            ],
            answer: 1,
            explanation:
              'Cache busting turns your CDN into a pass-through. Ignoring parameters your app doesn’t use restores the hit rate for free; a route-level limit catches what is left. Scaling the origin fights the attack on its own terms, and blocking all query strings breaks the site.',
          },
          {
            question:
              'You add a per-IP limit of 5 requests/minute on /login. The next morning, a whole university reports it cannot log in, and the brute-force attempts continue from 20,000 different IPs at 1 request/minute each. What went wrong?',
            options: [
              'The limit is too high',
              'The key is wrong in both directions: NAT puts many real users behind one IP, and a large botnet stays under any per-IP limit. Add per-account limits and bot signals alongside a looser per-IP limit',
              'Rate limiting cannot work on login endpoints',
              'The university is the attacker',
            ],
            answer: 1,
            explanation:
              'Per-IP limits punish shared IPs (campus NAT, CGNAT, corporate proxies) and barely touch distributed attackers. Per-account limits (with care not to let attackers lock out victims), credential-stuffing detection and challenges are needed on top.',
          },
          {
            question:
              'Your serverless API autoscaled perfectly through an 8-hour HTTP flood with no downtime. What is the most likely remaining problem?',
            options: [
              'None — autoscaling solved it',
              'A huge bill, and probably an overloaded shared database — autoscaling buys time, it does not filter attack traffic',
              'Cold starts made the site slow',
              'The CDN cache was poisoned',
            ],
            answer: 1,
            explanation:
              '"Denial of wallet": you paid for every attack request. And the instances share downstream resources (DB connections, third-party API quotas) that don’t scale with them. Cap maximum concurrency, set budget alerts, and filter at the edge.',
          },
          {
            question:
              'Your app sits behind a scrubbing CDN. During an attack the CDN dashboard is quiet, but your origin is flooded. What most likely happened?',
            options: [
              'The CDN is broken',
              'The attackers found your origin IP and are hitting it directly; the origin should accept traffic only from the CDN’s IP ranges',
              'The attack is too small for the CDN to notice',
              'TLS is terminated at the origin',
            ],
            answer: 1,
            explanation:
              'A protective edge only works if it is the only way in. Origin IPs leak through old DNS records, mail headers, or subdomains not behind the CDN. Firewall the origin to the provider’s published ranges (or use an authenticated tunnel) and rotate the IP if it leaked.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
