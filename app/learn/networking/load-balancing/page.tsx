import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { LoadBalancer3D } from '@/components/features/learn/three/load-balancing';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Load Balancing',
  description:
    'L4 vs L7, balancing algorithms, health checks and connection draining — how one hostname becomes many servers.',
};

export default function LoadBalancingPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 09"
        title="Load Balancing"
        intro="One server has a ceiling: CPU, memory, one process crash away from downtime. Past that ceiling you run many identical servers — but api.example.com is a single name pointing somewhere. The load balancer is that somewhere: one address in front, a changing fleet behind, and the machinery that makes the fleet look like one reliable machine."
      />

      <ConceptBlock title="What a load balancer buys you">
        <p>
          Three things, and the order matters. <strong>Scale</strong>: spread traffic across N
          servers, add more when the graphs climb. <strong>Availability</strong>: when one backend
          dies, traffic flows around it — users never notice. <strong>Zero-downtime deploys</strong>
          : take servers out of rotation, upgrade, put them back. All three depend on the fact from
          the HTTP lesson: your app servers are <strong>stateless</strong>, so any request can go to
          any backend. Session data lives in a shared store (Postgres, Redis), never in one
          server&apos;s memory.
        </p>
      </ConceptBlock>

      <ConceptBlock title="L4 vs L7: what the balancer is allowed to see">
        <p>
          The OSI layers earn their keep here. An <strong>L4 balancer</strong> operates at transport
          level: it sees IPs and ports, picks a backend per <em>connection</em>, and forwards bytes
          — it doesn&apos;t know or care that they&apos;re HTTP. Blazing fast, but blind. An{' '}
          <strong>L7 balancer</strong> terminates the connection (usually TLS too), parses the HTTP
          request, and routes per <em>request</em> — it can send <code>/api/*</code> to the Django
          pool and <code>/static/*</code> to a CDN origin, read cookies and headers, retry a failed
          request on another backend, and put two requests from the same keep-alive connection on
          different servers. The price is more work per request and the balancer becoming your TLS
          terminator (that&apos;s where <code>X-Forwarded-For</code> and{' '}
          <code>X-Forwarded-Proto</code> are born — the backend only ever sees the balancer&apos;s
          IP otherwise).
        </p>
      </ConceptBlock>

      <CompareTable
        caption="L4 vs L7 load balancing"
        columns={['', 'L4 (transport)', 'L7 (application)']}
        rows={[
          ['Sees', 'IPs, ports, TCP/UDP', 'Full HTTP: path, headers, cookies, method'],
          ['Balancing unit', 'Connection', 'Individual request'],
          ['Routing rules', 'None — port/IP only', 'Path-based, host-based, header-based'],
          ['TLS', 'Passes through (backend decrypts)', 'Usually terminates it'],
          ['Cost per request', 'Minimal — near wire speed', 'Parse + route + re-encode'],
          [
            'Examples',
            'AWS NLB, HAProxy (tcp mode), IPVS',
            'Nginx, AWS ALB, HAProxy (http mode), Envoy, Traefik',
          ],
        ]}
      />

      <ConceptBlock title="Picking a backend: the algorithms">
        <p>
          <strong>Round robin</strong> — 1, 2, 3, 1, 2, 3 — is the default and fine when requests
          are cheap and uniform. <strong>Weighted round robin</strong> skews toward bigger machines.{' '}
          <strong>Least connections</strong> sends each new request to the backend with the fewest
          in-flight requests — better when request costs vary wildly (a 3-second report and a 5ms
          health ping shouldn&apos;t count the same). <strong>IP hash / consistent hashing</strong>{' '}
          maps the same client (or cache key) to the same backend every time — this is how you get
          stickiness without stored state, and how cache fleets avoid re-warming everything when one
          node joins or leaves. The honest summary: round robin until you have evidence of uneven
          load, then least connections; hashing when locality itself is the point.
        </p>
      </ConceptBlock>

      <Predict
        question="Four backends behind round robin. A burst of 16 requests arrives where every 4th one is a 5-second report and the rest take a few milliseconds. What do the backends look like a second later?"
        options={[
          'Evenly loaded — round robin gives each backend 4 requests, so the work is balanced',
          'Server A is grinding all 4 reports at once while B, C and D sit idle',
          'The balancer notices A is slow and moves reports to the idle servers',
          'Each backend ends up with exactly one report',
        ]}
        answer={1}
        explanation="Round robin balances request COUNT, not request COST: positions 1, 5, 9, 13 all map to A, so A gets every report. Send the burst below and watch tower A grow amber, then switch to least connections and send again — new requests now steer around the busy server."
      >
        <LoadBalancer3D />
      </Predict>

      <Predict
        question="Server C crashes. The balancer probes /healthz every second and ejects a backend after 3 failed probes in a row. Are any users affected?"
        options={[
          'No — the balancer reroutes instantly, so nobody notices',
          'Yes — for about 3 seconds C stays in rotation and every request sent to it fails',
          'Yes — the whole pool goes down until C is restarted',
          'No — requests to C just wait in a queue until it comes back',
        ]}
        answer={1}
        explanation="Detection is not instant: until the failure threshold is crossed, C is still in rotation and keeps receiving its share of new requests, which fail (an L7 balancer can retry them elsewhere; an L4 one cannot). In the scene above, press Kill C during a burst and watch the failed counter climb until C turns 'out of rotation'."
      />

      <ConceptBlock title="Health checks: how the fleet self-heals">
        <p>
          A balancer that keeps sending traffic to a dead server has negative value, so it
          continuously probes. <strong>Active checks</strong>: request <code>GET /healthz</code> on
          every backend every few seconds — fail N times in a row and you&apos;re out of rotation;
          pass M times and you&apos;re back. <strong>Passive checks</strong>: watch real traffic and
          eject backends that produce errors or timeouts. Design your health endpoint with care: it
          should verify the app can actually serve (process up, ideally a cheap DB ping) but must
          stay cheap — and beware the trap where a <em>shared</em> dependency going down makes{' '}
          <em>every</em> backend report unhealthy, so the balancer removes the entire fleet and a
          partial outage becomes total. Deep checks belong in monitoring; shallow checks in the
          balancer.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Failover + zero-downtime deploy, as the balancer sees it"
        leftActor="Load balancer"
        rightActor="Backend pool (A · B · C)"
        autoPlayMs={1900}
        steps={[
          {
            from: 'left',
            label: 'GET /healthz → A, B, C',
            detail:
              'Every few seconds the balancer probes each backend. All three answer 200 — all in rotation, requests distributed round-robin.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'B: timeout ×3',
            detail:
              'Backend B stops answering (OOM-killed, crashed, network fault). After three consecutive failures it crosses the unhealthy threshold.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'B out of rotation',
            detail:
              "New requests now split between A and C only. Users see nothing — maybe a few of B's in-flight requests failed at the moment of death; an L7 balancer can even retry those on A or C.",
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Deploy: drain A',
            detail:
              'Now a deploy begins. Instead of killing A mid-request, the balancer stops sending it NEW requests and lets in-flight ones finish — connection draining. This is why graceful shutdown (finishing requests on SIGTERM) matters in your app.',
          },
          {
            from: 'right',
            label: 'A restarts with new code',
            detail:
              "A upgrades and comes back up. The balancer won't trust it yet — it must first pass the health check.",
          },
          {
            from: 'right',
            label: 'A: 200 ×3 → back in rotation',
            detail:
              'Three consecutive passes and A rejoins the pool. Repeat for each backend in turn: a rolling deploy with zero dropped requests, entirely orchestrated by health checks and draining.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Sticky sessions — and why to avoid needing them">
        <p>
          If a server keeps login state in local memory, every request from that user <em>must</em>{' '}
          return to that server. Balancers support this — a cookie or IP hash pins the user — but
          stickiness quietly re-introduces every problem the balancer solved: kill one server and
          its users are logged out; hot users pile onto one backend; deploys get complicated. The
          grown-up fix is to make servers stateless — sessions in Redis or the database, or in
          signed tokens (JWT) — so stickiness becomes unnecessary. Treat sticky sessions as a
          migration crutch, not an architecture.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Real topologies: it's balancers all the way down">
        <p>
          Production requests usually cross several balancing layers. <strong>DNS</strong> returns
          multiple IPs or GeoDNS answers (crude balancing across regions/entry points). The{' '}
          <strong>CDN / edge</strong> picks a nearby POP via anycast. A cloud{' '}
          <strong>L7 balancer</strong> (ALB, or your Nginx) terminates TLS and routes by path to a
          service. Inside <strong>Kubernetes</strong>, a Service spreads traffic across pod replicas
          one more time. Every hop applies the same concepts you just learned — algorithm, health
          check, drain. And remember the plumbing consequence from the TLS lesson: after the L7 hop
          your app sees the balancer&apos;s IP and plain HTTP, so client identity and scheme arrive
          in <code>X-Forwarded-For</code> / <code>X-Forwarded-Proto</code> — headers you must
          configure your framework to trust (Django&apos;s <code>SECURE_PROXY_SSL_HEADER</code>),
          and only from the balancer.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'A load balancer turns one address into a fleet: scale, failover and zero-downtime deploys — all premised on stateless app servers.',
          "L4 balances connections it can't read (fast, blind); L7 terminates HTTP and routes per request by path/host/header, retries failures, and terminates TLS.",
          'Round robin by default; least-connections when request costs vary; consistent hashing when the same key must land on the same backend.',
          'Health checks pull dead backends out and let upgraded ones back in; connection draining + graceful shutdown make rolling deploys drop zero requests.',
          "Behind an L7 balancer your app sees the LB's IP and plain HTTP — real client info arrives via X-Forwarded-* headers you must explicitly trust.",
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Your API has cheap endpoints (~5ms) and a report endpoint (~4s). Under round robin, one backend at a time gets stuck grinding reports while others idle. Which change addresses this directly?',
            options: [
              'Switch to least-connections so new requests avoid backends already busy with slow requests',
              'Switch to IP hash so report users stay on one backend',
              'Double the health-check frequency',
            ],
            answer: 0,
            explanation:
              'Least-connections uses in-flight request count as a live proxy for load, so a backend chewing a 4-second report naturally receives less new work. Round robin is blind to request cost.',
          },
          {
            question:
              'After moving Django behind an ALB, request.META["REMOTE_ADDR"] is always 10.0.3.21 and rate-limiting-by-IP throttles everyone at once. What happened?',
            options: [
              'The ALB is malfunctioning and rewriting client IPs',
              "The app sees the balancer's IP because the LB opens its own connection to the backend — the real client IP is in X-Forwarded-For",
              'All your users genuinely share one IP',
            ],
            answer: 1,
            explanation:
              'An L7 balancer terminates the client connection and originates a new one, so at TCP level the peer is the LB. It forwards the original client IP in X-Forwarded-For — which you must read (and trust only from the LB, since clients can forge the header too).',
          },
          {
            question:
              'During each deploy, users get a burst of failed requests as servers restart. Which pair of mechanisms eliminates this?',
            options: [
              'Sticky sessions + weighted round robin',
              'Connection draining at the balancer + graceful shutdown (finish in-flight requests on SIGTERM) in the app',
              'A faster health-check interval + more backends',
            ],
            answer: 1,
            explanation:
              'Draining stops new requests to a backend while letting in-flight ones complete; graceful shutdown makes the app cooperate instead of dying mid-request. Together they make rolling deploys invisible.',
          },
          {
            question:
              "Your /healthz endpoint checks the database with a query. The database has a 2-minute outage. Every backend fails its check, the balancer ejects all of them, and even endpoints that don't need the DB go down. What's the design lesson?",
            options: [
              'Health checks should run every 60 seconds instead of every 5',
              'A shared dependency in the health check couples the whole fleet — balancer checks should be shallow, with deep dependency checks left to monitoring',
              'The database should have been included in the load balancer pool',
            ],
            answer: 1,
            explanation:
              'When every backend\'s check fails for the same external reason, ejection makes nothing better and turns a partial outage into a total one. Keep LB checks about "can this process serve" and alert on dependencies separately.',
          },
          {
            question:
              'You need /api/* to reach your Django pool and /ws/* (WebSockets) to reach a separate realtime service, on one hostname. What is the minimum requirement of your balancer?',
            options: [
              'It must be an L7 balancer — path-based routing requires parsing the HTTP request',
              'It must be an L4 balancer — WebSockets are raw TCP',
              'Two hostnames are unavoidable; one hostname can only reach one pool',
            ],
            answer: 0,
            explanation:
              'Routing by path means reading the request line, which only exists at layer 7. An L4 balancer sees opaque bytes on port 443 and can only split by IP/port. (L7 proxies handle the WebSocket upgrade fine.)',
          },
          {
            question:
              "A team stores login sessions in each server's memory and enables sticky sessions to make it work. Which failure mode have they signed up for?",
            options: [
              'Sessions become slower because cookies grow larger',
              'When a backend dies or deploys, every user pinned to it is logged out — and load skews toward whichever backends the heaviest users are stuck to',
              'Sticky sessions disable TLS termination',
            ],
            answer: 1,
            explanation:
              'Stickiness re-couples users to specific machines, undoing the interchangeability that made the fleet resilient. Store sessions in Redis/DB or signed tokens, and stickiness becomes unnecessary.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
