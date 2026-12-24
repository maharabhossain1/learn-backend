import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { HttpMultiplexing3D } from '@/components/features/learn/three/http';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'HTTP/1.1 → HTTP/3',
  description:
    'The protocol backends speak: request anatomy, methods, status codes, and why HTTP/2 and HTTP/3 exist.',
};

export default function HttpPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 08"
        title="HTTP — from 1.1 to 3"
        intro="Everything below this layer existed to carry one thing: HTTP. It's the protocol your Django views, your REST APIs and your browsers all speak. It's also deceptively simple — plain text requests and responses — with thirty years of performance engineering bolted on top."
      />

      <ConceptBlock title="A request is just text">
        <p>
          An HTTP/1.1 exchange is human-readable. The request: <strong>a request line</strong> (
          <code>GET /users/42 HTTP/1.1</code>), <strong>headers</strong> (one{' '}
          <code>Name: value</code> per line — <code>Host</code> is mandatory, and it&apos;s how one
          IP serves many sites), a blank line, then an optional <strong>body</strong>. The response
          mirrors it: <strong>a status line</strong> (<code>HTTP/1.1 200 OK</code>), headers (
          <code>Content-Type</code>, <code>Content-Length</code>, <code>Set-Cookie</code>…), blank
          line, body. You can speak it by hand: <code>curl -v</code> shows you every line, and
          that&apos;s always the first debugging move when &quot;the API is broken.&quot;
        </p>
        <p>
          Crucially, HTTP is <strong>stateless</strong>: the protocol carries no memory between
          requests. Every appearance of state — logins, sessions, carts — is rebuilt per request
          from something the client sends, usually a <code>Cookie</code> or an{' '}
          <code>Authorization</code> header. That statelessness is exactly what lets you run twenty
          identical app servers behind a load balancer.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Methods: safety and idempotency are contracts">
        <p>
          Methods aren&apos;t just naming convention — they carry machine-readable promises.{' '}
          <strong>Safe</strong> methods (<code>GET</code>, <code>HEAD</code>) must not change state,
          which is what permits caching and prefetching. <strong>Idempotent</strong> methods (
          <code>GET</code>, <code>PUT</code>, <code>DELETE</code>) can be retried blindly: doing
          them twice equals doing them once. <code>POST</code> is neither — which is why proxies,
          retry libraries and browsers refuse to auto-retry it, and why a payment endpoint built on
          POST needs an explicit <strong>idempotency key</strong> if clients might retry.{' '}
          <code>PUT</code> replaces a whole resource; <code>PATCH</code> modifies part of it. Break
          these contracts — a <code>GET /users/42/delete</code> endpoint — and one day a crawler or
          a prefetcher will walk your links and empty your database.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Status codes: the first digit is the API">
        <p>
          <strong>2xx</strong> success (<code>200</code> OK, <code>201</code> created,{' '}
          <code>204</code> no content). <strong>3xx</strong> redirection — know the difference
          between <code>301</code> (permanent, cached aggressively by browsers, hard to undo) and{' '}
          <code>302/307</code> (temporary), and that <code>304 Not Modified</code> is a cache
          revalidation hit, not an error. <strong>4xx</strong>: the client is wrong —{' '}
          <code>400</code> malformed, <code>401</code> unauthenticated, <code>403</code>{' '}
          authenticated but forbidden, <code>404</code> not found, <code>422</code> validation
          failed, <code>429</code> rate-limited. <strong>5xx</strong>: the server is wrong —{' '}
          <code>500</code> unhandled exception, <code>502</code> the proxy got garbage from
          upstream, <code>503</code> overloaded or deploying, <code>504</code> upstream timed out.
        </p>
        <p>
          The 4xx/5xx split drives real machinery: monitoring alerts page on 5xx rates, and clients
          may retry 5xx but should never blindly retry 4xx. A <code>502</code> from Nginx with
          nothing in your Django logs tells you the request died <em>before</em> reaching the app —
          the proxy couldn&apos;t talk to a healthy upstream. That one insight decodes half of all
          production incidents.
        </p>
      </ConceptBlock>

      <ConceptBlock title="HTTP/1.1's problem: head-of-line blocking">
        <p>
          HTTP/1.1 added <strong>keep-alive</strong> (reuse one TCP connection for many requests) —
          but on that connection, requests are strictly sequential: send one, wait for the full
          response, send the next. One slow response blocks everything queued behind it —{' '}
          <strong>head-of-line (HOL) blocking</strong>. Browsers worked around it by opening ~6
          parallel connections per host; engineers worked around it with domain sharding and sprite
          sheets. Those are hacks around a protocol limitation:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTP/1.1 vs HTTP/2 on one connection"
        leftActor="Browser"
        rightActor="Server"
        autoPlayMs={1800}
        steps={[
          {
            from: 'left',
            label: 'HTTP/1.1: GET /slow-report',
            detail: 'First request goes out on the (already established) connection.',
          },
          {
            from: 'left',
            label: 'GET /app.css … must wait',
            detail:
              'The CSS request is queued. HTTP/1.1 cannot interleave responses on one connection — the slow report ahead of it blocks the line. This is head-of-line blocking at the HTTP layer.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: '200 /slow-report (3s later)',
            detail: 'Only now, after the slow response fully finishes, can the next one start.',
          },
          {
            from: 'right',
            label: '200 /app.css — finally',
            detail: 'A 5ms response that took 3 seconds to arrive. Now the HTTP/2 way:',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'HTTP/2: streams 1 + 3 together',
            detail:
              'HTTP/2 is binary and multiplexed: each request/response is a numbered stream, chopped into frames that interleave freely on one connection. Both requests go out immediately.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'css frames arrive mid-report',
            detail:
              'The tiny CSS response completes while the slow report is still streaming its frames. No queueing, one TCP connection, headers compressed with HPACK. This is why HTTP/2 killed domain sharding.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="HTTP/2: multiplexing — with one leak left">
        <p>
          HTTP/2 (2015) keeps HTTP&apos;s semantics — same methods, status codes, headers — and
          replaces the wire format: binary <strong>frames</strong>, multiplexed{' '}
          <strong>streams</strong>, <strong>HPACK header compression</strong> (repeating{' '}
          <code>cookie:</code> headers cost almost nothing after the first time). But it still runs
          on <strong>one TCP connection</strong>, and TCP guarantees strict byte order. Lose one
          packet and TCP holds back <em>every</em> stream&apos;s bytes until the retransmit arrives
          — the HOL blocking moved down a layer. On clean networks nobody notices; on lossy mobile
          links, HTTP/2 can actually be slower than six parallel HTTP/1.1 connections.
        </p>
      </ConceptBlock>

      <ConceptBlock title="HTTP/3: replace TCP itself">
        <p>
          If TCP is the problem, stop using it. HTTP/3 runs on <strong>QUIC</strong>, a transport
          built on <strong>UDP</strong> that reimplements reliability per-stream in userspace: a
          lost packet stalls only the stream it belonged to. QUIC also{' '}
          <strong>integrates TLS 1.3 into its handshake</strong> — transport and crypto set up in
          one round trip (0-RTT on resumption), versus TCP&apos;s handshake <em>plus</em>{' '}
          TLS&apos;s. And connections are identified by a <strong>connection ID</strong>, not the
          IP/port 4-tuple — walk out of Wi-Fi coverage onto 5G and the connection migrates instead
          of dying. Why UDP? Because middleboxes drop unknown protocols — UDP is the universally
          NAT-traversable substrate QUIC needed to be deployable.
        </p>
      </ConceptBlock>

      <Predict
        question="A page loads /report, /app.css and /app.js over one HTTP/2 connection on a lossy mobile link. One TCP packet carrying part of /report is lost; the packets right after it carried /app.css frames and arrived fine. When can the browser use /app.css?"
        options={[
          'Immediately — HTTP/2 streams are independent, so /app.css never waits for /report',
          'Only after the lost /report packet is retransmitted and arrives — TCP won’t hand over any bytes past the gap',
          'Only after all of /report has finished downloading, exactly like HTTP/1.1',
          'Never — the whole HTTP/2 connection is reset and every request is retried',
        ]}
        answer={1}
        explanation="HTTP/2 streams are independent only at the HTTP layer. Underneath, TCP delivers one ordered byte stream, so bytes after a gap wait in the kernel buffer even if they belong to another stream. In the scene, pick HTTP/2, turn on Drop a packet and watch the cyan and pink frames pile up in the red “held” area — then repeat with HTTP/3."
      >
        <HttpMultiplexing3D />
      </Predict>

      <CompareTable
        caption="HTTP versions compared"
        columns={['', 'HTTP/1.1 (1997)', 'HTTP/2 (2015) · HTTP/3 (2022)']}
        rows={[
          ['Format', 'Plain text', 'Binary frames (both)'],
          ['Transport', 'TCP', 'H2: TCP · H3: QUIC over UDP'],
          [
            'Concurrency',
            'One request at a time per connection (~6 conns as workaround)',
            'Many multiplexed streams on one connection',
          ],
          [
            'HOL blocking',
            'At the HTTP layer — slow response blocks the queue',
            'H2: gone at HTTP layer, remains at TCP · H3: gone entirely',
          ],
          ['Setup cost', 'TCP + TLS = 2 RTTs', 'H2: same 2 RTTs · H3: 1 RTT (0-RTT resumption)'],
          ['Headers', 'Repeated verbatim every request', 'Compressed (HPACK / QPACK)'],
        ]}
      />

      <ConceptBlock title="What this means in your stack">
        <p>
          The semantics you code against never changed — <code>request.method</code>, status codes
          and headers look identical in Django whether the client arrived over HTTP/1.1, 2 or 3. The
          version is a <strong>deployment concern</strong>: typically the browser speaks HTTP/2 or 3
          to your load balancer / Nginx / CDN, which speaks plain HTTP/1.1 to your app server over
          the fast internal network. You enable H2/H3 at the edge (a config line and an{' '}
          <code>Alt-Svc</code> header), not in your application. Version negotiation itself happens
          inside the TLS handshake, via the <strong>ALPN</strong> extension — one more reason HTTP/2
          in practice requires HTTPS.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'HTTP is stateless text: request line + headers + body. All state rides in headers (cookies, auth tokens) — which is what makes horizontal scaling possible.',
          'Method semantics are contracts: safe GETs get cached and prefetched; idempotent PUT/DELETE can be retried; POST retries need idempotency keys.',
          '4xx means the client is wrong, 5xx means you are. A 502/504 at the proxy with silent app logs means the request never reached your code.',
          'HTTP/2 multiplexes streams over one TCP connection (killing HTTP-layer HOL blocking); HTTP/3 moves to QUIC over UDP (killing TCP-layer HOL blocking, 1-RTT setup, connection migration).',
          'H2/H3 terminate at your edge (CDN, LB, Nginx); your app usually still speaks HTTP/1.1 behind it. Semantics are unchanged across all versions.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              "A mobile client retries a POST /payments request after a timeout — but the first request actually succeeded, and the customer is charged twice. What's the protocol-level root cause?",
            options: [
              'POST is neither safe nor idempotent, so a blind retry is a second, independent operation',
              'HTTP/1.1 lacks encryption, letting the request duplicate in transit',
              'The Content-Length header was missing, so the server processed the body twice',
            ],
            answer: 0,
            explanation:
              'GET/PUT/DELETE can be retried because repeating them is defined to be harmless. POST carries no such promise — the standard fix is an Idempotency-Key header the server deduplicates on.',
          },
          {
            question:
              'Users report errors; Nginx logs show 502 responses, but your Django application log has nothing for those requests. Where did they fail?',
            options: [
              'Inside a Django view that crashed before logging',
              'Between Nginx and the app — the upstream was down or unreachable, so requests never reached Django',
              'In the browser, before the request was sent',
            ],
            answer: 1,
            explanation:
              '502 Bad Gateway is the proxy saying "I couldn\'t get a valid response from upstream." Empty app logs confirm the request died at that hop — check whether gunicorn/uwsgi is running and the socket/port matches.',
          },
          {
            question:
              'On HTTP/1.1 with keep-alive, a page needs one 3-second API response and ten 10ms assets from the same host on one connection. Why do browsers open ~6 parallel connections instead?',
            options: [
              'TCP connections expire after one second of use',
              'Each HTTP/1.1 connection serves strictly one response at a time, so the slow response would block all ten assets — head-of-line blocking',
              'Keep-alive only permits two requests per connection',
            ],
            answer: 1,
            explanation:
              "HTTP/1.1 cannot interleave responses on a connection. Parallel connections were the workaround; HTTP/2's multiplexed streams made it unnecessary.",
          },
          {
            question:
              'HTTP/2 multiplexes perfectly, yet on a lossy mobile link it can be slower than HTTP/1.1 with six connections. Why?',
            options: [
              'HPACK compression is too CPU-heavy for phones',
              "All streams share one TCP connection, and TCP's in-order guarantee stalls every stream when a single packet is lost",
              'Mobile carriers throttle binary protocols',
            ],
            answer: 1,
            explanation:
              "That's TCP-layer head-of-line blocking: one lost packet holds back all bytes behind it, across all streams. With six separate HTTP/1.1 connections, a loss only stalls one of them. HTTP/3/QUIC fixes this with independent per-stream delivery.",
          },
          {
            question: 'Why is HTTP/3 built on UDP rather than as a brand-new transport protocol?',
            options: [
              'UDP is faster than any possible new protocol',
              'A new IP protocol number would be dropped by NATs, firewalls and middleboxes everywhere — UDP already passes through them',
              'Operating systems forbid new transport protocols for security reasons',
            ],
            answer: 1,
            explanation:
              'Deployability. Middleboxes only reliably forward TCP and UDP, so QUIC implements reliability, ordering and TLS in userspace on top of UDP datagrams — an entire transport smuggled through existing plumbing.',
          },
          {
            question:
              'Your Django code checks request.headers and status codes. The CDN in front just enabled HTTP/3. What must change in your application?',
            options: [
              'Nothing — HTTP semantics are identical across versions; the CDN terminates H3 and forwards HTTP/1.1 to your origin',
              'All views must be rewritten to handle binary frames',
              'Cookies must be replaced with QUIC connection IDs',
            ],
            answer: 0,
            explanation:
              'Versions change the wire format, never the semantics. Methods, headers, status codes and bodies are the same objects in your framework regardless of what the browser spoke to the edge.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
