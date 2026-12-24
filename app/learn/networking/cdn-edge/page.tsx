import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { CdnEdge3D } from '@/components/features/learn/three/cdn-edge';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'CDN & Edge',
  description:
    'PoPs, anycast routing, cache invalidation, edge compute, and the latency math that drives CDN decisions.',
};

export default function CdnEdgePage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 16"
        title="CDN & Edge — Moving Bytes Closer to Users"
        intro="Your origin server might be in Virginia. Your user might be in Dhaka. Every request that crosses that distance pays a latency tax measured in hundreds of milliseconds. A CDN's entire job is to put a copy of your content — or your code — physically closer to the user, so most requests never make that trip."
      />

      <ConceptBlock title="Points of Presence (PoPs) — the CDN's edge locations">
        <p>
          A CDN is a network of data centers called <strong>Points of Presence (PoPs)</strong>,
          spread across hundreds of cities worldwide. Each PoP runs caching servers that store
          copies of your content — images, JS bundles, API responses, whole HTML pages.
        </p>
        <p>
          When a user requests <code>example.com/logo.png</code>, DNS or anycast routing sends the
          request to the <strong>nearest</strong> PoP, not to your origin server. If that PoP
          already has <code>logo.png</code> cached, it serves it directly — a round trip of a few
          milliseconds instead of the hundreds it would take to reach the origin. If it doesn&apos;t
          have it cached, the PoP fetches it from the origin once, caches it, and serves every
          subsequent request from that cache.
        </p>
        <p>
          Cloudflare, Fastly, Akamai, and CloudFront (AWS) all operate this way — hundreds of PoPs,
          one origin. Your origin server sees a tiny fraction of total traffic; the CDN absorbs the
          rest.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Anycast routing — one IP, many locations">
        <p>
          Normally, one IP address means one physical server. <strong>Anycast</strong> breaks that
          assumption: the same IP address is announced via BGP from dozens of PoPs simultaneously.
          Internet routers see multiple paths to that IP and — using standard BGP shortest-path
          routing — send each packet to whichever announcement is topologically closest.
        </p>
        <p>
          The result: a user in Singapore and a user in Frankfurt both connect to{' '}
          <code>1.1.1.1</code> (Cloudflare&apos;s DNS resolver), but they land on physically
          different servers, thousands of kilometers apart, without any client-side configuration.
          The network itself routes each user to their nearest PoP.
        </p>
        <p>
          This is different from a DNS-based approach (GeoDNS), where the DNS resolver returns a
          different IP based on the requester&apos;s location. Anycast works at the routing layer —
          same IP everywhere, routing decides the destination. It also gives free DDoS mitigation:
          an attack flood gets absorbed across every PoP announcing that IP, instead of overwhelming
          one origin.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="CDN request: cache miss then cache hit"
        leftActor="Client"
        rightActor="Edge PoP"
        steps={[
          {
            from: 'left',
            label: 'GET /product-page.html',
            detail:
              'First user in this region requests the page. Anycast/DNS routes them to the nearest PoP, which has never seen this URL before.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Cache MISS — forward to origin',
            detail:
              'The PoP has no cached copy. It opens a connection to the origin server (potentially hundreds of ms away) and requests the page on the client’s behalf.',
          },
          {
            from: 'right',
            label: 'Origin responds, PoP caches + serves',
            detail:
              'The PoP stores the response according to its Cache-Control headers and returns it to the client. Total latency = edge round trip + origin round trip.',
          },
          {
            from: 'left',
            label: 'GET /product-page.html (next user, same PoP)',
            detail: 'A different user, routed to the same PoP, requests the same URL.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Cache HIT — served from edge',
            detail:
              'The PoP already has this content. It serves it directly with no origin round trip at all. Latency drops to just the client-to-edge distance.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Cache keys, TTLs, and invalidation">
        <p>
          A CDN decides whether it has a cached copy by building a <strong>cache key</strong> —
          usually the request URL, sometimes including specific headers or query parameters. Two
          requests with the same cache key get the same cached response, even for different users,
          unless the response varies by cookie or auth header (in which case you must exclude those
          from caching or vary the key on them explicitly).
        </p>
        <p>
          How long a response stays cached is controlled by the origin&apos;s{' '}
          <code>Cache-Control</code> header:
        </p>
        <p>
          <code>Cache-Control: public, max-age=3600</code> — cache for one hour, then re-fetch from
          origin.
        </p>
        <p>
          <code>Cache-Control: no-store</code> — never cache; always hit origin. Used for
          personalized or sensitive responses.
        </p>
        <p>
          <code>stale-while-revalidate=60</code> — serve the stale cached copy immediately while
          fetching a fresh one in the background, so users never wait on a cache refresh.
        </p>
        <p>
          When you deploy a new version of a file at the same URL, the old cached copy across every
          PoP is now wrong. Two fixes: <strong>purge</strong> — explicitly tell the CDN to drop the
          cached copy everywhere (an API call that can take seconds to propagate globally), or{' '}
          <strong>cache-busting</strong> — change the URL itself (e.g. <code>app.a1b2c3.js</code>{' '}
          with a content hash in the filename), so the new deploy is simply a cache miss on a
          brand-new key. Cache-busting is instant and avoids purge-latency bugs; purging is for
          content whose URL can&apos;t change, like <code>/index.html</code>.
        </p>
      </ConceptBlock>

      <Predict
        question="A London user just fetched /logo.png through the Frankfurt PoP (a miss, so Frankfurt now has it cached). A minute later a user in Dhaka, routed to the Singapore PoP, requests the same URL. What happens?"
        options={[
          'Cache hit — the CDN cached it once, so every PoP now has it',
          'Cache miss at Singapore — that PoP has its own cache and must fetch from origin',
          'Singapore fetches it from Frankfurt instead of the origin, so it is a hit',
          'The request is routed to Frankfurt, where the copy lives',
        ]}
        answer={1}
        explanation="Each PoP caches independently: a miss in Frankfurt warms Frankfurt only. Anycast still sends the Dhaka user to the nearest PoP, and Singapore pays its own origin trip the first time. (Some CDNs add a mid-tier 'shield' cache to soften this, but the edge PoP itself still misses.) In the scene, send London then Dhaka and watch the long orange arc appear again — then send Jakarta, which shares the Singapore PoP and gets a hit."
      >
        <CdnEdge3D />
      </Predict>

      <ConceptBlock title="Edge compute — running code at the PoP, not just caching bytes">
        <p>
          Modern CDNs run more than static caches — they run your code at every PoP. Cloudflare
          Workers, Fastly Compute, and AWS Lambda@Edge let you execute JavaScript/Wasm at the edge,
          milliseconds from the user, before a request ever reaches your origin.
        </p>
        <p>Common edge-compute uses:</p>
        <p>
          <strong>A/B testing and redirects:</strong> rewrite the request or response based on
          cookies, headers, or geography — no origin round trip needed to decide.
        </p>
        <p>
          <strong>Auth checks:</strong> validate a JWT or API key at the edge and reject invalid
          requests immediately, so the origin never sees malicious or unauthenticated traffic.
        </p>
        <p>
          <strong>Personalization at cache speed:</strong> serve a cached HTML shell but inject
          user-specific fragments at the edge, combining the speed of caching with per-user content.
        </p>
        <p>
          <strong>Full API logic:</strong> some apps run their entire backend as edge functions,
          eliminating a distinct origin server for simple use cases — every PoP becomes the backend.
        </p>
        <p>
          The tradeoff is expressiveness: edge runtimes typically have tighter CPU and memory limits
          than a normal server, and not every database driver or library runs in them. Edge compute
          is for logic that&apos;s fast and mostly stateless — not for long-running or heavy-compute
          work.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The latency math that justifies all of this">
        <p>
          Light in fiber travels at roughly two-thirds the speed of light in a vacuum — about
          200,000 km/s. A round trip from Dhaka to a us-east-1 origin in Virginia (~13,000 km
          one-way) has a physical floor around 130ms just for the light to travel, before any
          processing time. TCP and TLS handshakes each add their own round trips on top of that
          before a single byte of content is exchanged.
        </p>
        <p>
          A PoP in Dhaka or Singapore cuts that one-way distance to a few hundred kilometers — a
          physical floor closer to 2-5ms. That&apos;s not an optimization, it&apos;s a different
          order of magnitude. No amount of server-side optimization at the origin can beat the speed
          of light over a shorter cable. This is why CDNs exist: some latency can only be solved by
          moving the server, not by making the server faster.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Single reverse proxy vs CDN"
        columns={['Property', 'Single reverse proxy (origin region)', 'CDN (many PoPs)']}
        rows={[
          [
            'Geographic distance to user',
            'Fixed — wherever the proxy lives',
            'Nearest PoP — dozens to hundreds of locations',
          ],
          [
            'DDoS resilience',
            'Proxy absorbs some, origin still one target behind it',
            'Attack traffic spread across every PoP announcing the anycast IP',
          ],
          [
            'Caching',
            'Optional, single cache location',
            'Cached at every PoP, closest to each user',
          ],
          [
            'Code execution location',
            'Origin only (proxy is usually just routing/TLS)',
            'Can run at the edge, before origin is even contacted',
          ],
          [
            'Best fit',
            'Single-region production apps',
            'Global user base, static assets, high read traffic',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'A CDN is a network of PoPs (edge locations) that cache content close to users, so most requests never reach the origin.',
          'Anycast announces the same IP from many PoPs via BGP — routing itself sends each user to their topologically nearest location, with no client configuration.',
          'Cache keys are usually the URL; Cache-Control headers (max-age, no-store, stale-while-revalidate) decide how long a response stays cached.',
          'Purging invalidates a cached URL globally but takes time to propagate; cache-busting (hashed filenames) makes new deploys an instant cache miss with no invalidation needed.',
          'Edge compute (Workers, Lambda@Edge) runs your code at the PoP itself — for auth checks, redirects, and personalization — before the origin is ever contacted.',
          'The core justification for CDNs is physics: light in fiber has a fixed speed, so the only way to cut cross-continent latency is to move the server closer to the user.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Users in Tokyo and users in São Paulo both connect to the same CDN IP address and land on two different physical servers, thousands of kilometers apart, with zero client-side configuration. What mechanism makes this possible?',
            options: [
              'GeoDNS — the DNS resolver returns a different IP per region',
              'Anycast — the same IP is announced from multiple PoPs via BGP, and routing sends each packet to the topologically nearest one',
              'The CDN load-balances at the application layer after accepting the connection',
            ],
            answer: 1,
            explanation:
              'Anycast means the identical IP is advertised from many locations simultaneously. Internet routers, using normal BGP shortest-path selection, deliver each client to whichever announcement is closest in network terms — no DNS trickery or app-layer logic required.',
          },
          {
            question:
              'You deploy a new version of app.js at the same URL your CDN has cached with max-age=86400. A user reports still seeing the old version an hour later. What is the most reliable fix for future deploys?',
            options: [
              'Lower max-age to 60 seconds so it refreshes faster',
              'Rename the file to include a content hash (e.g. app.a1b2c3.js) so each deploy is a new cache key — a guaranteed miss, not a stale hit',
              'Ask users to hard-refresh their browser',
            ],
            answer: 1,
            explanation:
              'Cache-busting via a hashed filename sidesteps invalidation entirely: the new deploy has a new URL, which every PoP treats as a fresh cache miss immediately. Purging the old URL works too, but propagation isn’t instant everywhere; lowering max-age just trades staleness for more origin load.',
          },
          {
            question:
              'Your API adds a JWT validation check that currently runs on the origin server. Every unauthenticated request still pays a full round trip to origin just to get rejected. What does moving this check to edge compute (e.g. Cloudflare Workers) achieve?',
            options: [
              'Nothing — edge compute can only serve static cached files, not run logic',
              'Invalid requests get rejected at the nearest PoP, before ever reaching the origin, cutting load and latency for rejected traffic',
              'It makes the JWT itself expire faster',
            ],
            answer: 1,
            explanation:
              'Edge compute runs your code at the PoP closest to the client. A JWT check there rejects bad requests in milliseconds without a origin round trip at all — the origin only ever sees traffic that already passed validation.',
          },
          {
            question:
              'Why can’t a faster origin server alone fix the ~130ms floor of a Dhaka-to-Virginia round trip?',
            options: [
              'Because TLS handshakes are computationally expensive regardless of server speed',
              'Because that latency is bounded by the physical speed of light in fiber over that distance — server processing speed doesn’t change the distance the signal travels',
              'Because Virginia’s network infrastructure is outdated',
            ],
            answer: 1,
            explanation:
              'The floor is set by physics: light in fiber travels at a fixed speed, and Dhaka to Virginia is a fixed distance. No amount of server-side optimization removes that transit time — the only fix is shortening the distance, which is exactly what a nearby PoP does.',
          },
          {
            question:
              'A response contains per-user account data and must never be shared between users. How should it be cached at the CDN?',
            options: [
              'Cache-Control: public, max-age=3600 with the user ID in the cache key',
              'Cache-Control: no-store, so the CDN always forwards the request to origin and never stores the response',
              'Cache it normally — CDNs automatically detect personalized content',
            ],
            answer: 1,
            explanation:
              'no-store tells the CDN (and browsers) never to persist the response at all. Using a per-user cache key is fragile — any misconfiguration (missing Vary header, wrong key) risks serving one user’s private data to another. For genuinely sensitive per-user responses, no-store is the safe default.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
