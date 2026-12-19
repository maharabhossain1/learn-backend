import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { HttpsSetupRace3D } from '@/components/features/learn/three/https-setup-costs';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'HTTPS Setup Costs',
  description:
    'TLS 1.2 vs 1.3, QUIC, TCP Fast Open, and 0-RTT — every way to establish HTTPS, animated side by side, with the round-trip cost of each.',
};

export default function HttpsSetupCostsPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 06"
        title="HTTPS Setup Costs"
        intro="You've now seen TCP's handshake, TLS's handshake, and QUIC's transport. This lesson lines up every way a browser actually opens an HTTPS connection — six variants, same client and server — so you can see exactly which round trip each optimization removes, and what it costs you in return."
      />

      <ConceptBlock title="The one number that matters: RTTs before the first byte of response">
        <p>
          Every variant below answers the same question:{' '}
          <strong>
            how many network round trips happen before the client can send its request and start
            receiving a response?
          </strong>{' '}
          On a 160ms RTT link (say, Singapore to Frankfurt), each extra round trip is another 160ms
          a user stares at a blank tab. That&apos;s the entire economic argument for QUIC, TFO, and
          0-RTT — they don&apos;t make the network faster, they remove handshake steps that were
          sitting in the critical path.
        </p>
      </ConceptBlock>

      <ConceptBlock title="1. HTTPS over TCP with TLS 1.2 — the expensive baseline">
        <p>
          TLS 1.2 (2008) negotiates the cipher in one round trip and only <em>then</em> exchanges
          keys in a second — two full TLS round trips stacked on top of the TCP handshake.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTPS · TCP + TLS 1.2 (fresh connection) — 3 RTT"
        leftActor="Client"
        rightActor="Server :443"
        autoPlayMs={1500}
        steps={[
          {
            from: 'left',
            label: 'TCP SYN',
            detail:
              'RTT 1 of 3 begins: opening the transport connection before any TLS byte can move.',
          },
          {
            from: 'right',
            label: 'TCP SYN-ACK',
            detail: 'Server acknowledges. RTT 1 completes on the client’s next packet.',
          },
          {
            from: 'left',
            label: 'TCP ACK',
            tone: 'default',
            detail: 'TCP connection established. Zero application bytes have moved yet.',
          },
          {
            from: 'left',
            label: 'ClientHello (TLS 1.2)',
            detail:
              'RTT 2: client lists supported ciphers, but does NOT send a key share yet — TLS 1.2 negotiates first, exchanges keys second.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'ServerHello + Certificate + ServerHelloDone',
            detail:
              'Server picks a cipher and sends its certificate — but still no shared secret exists.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'ClientKeyExchange + ChangeCipherSpec + Finished',
            detail:
              'RTT 3: only now does the client send its key material. This is the extra round trip TLS 1.3 later eliminated.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'ChangeCipherSpec + Finished',
            detail:
              'Handshake complete after 2 RTTs of TLS on top of 1 RTT of TCP — 3 RTTs total before any HTTP request can go out.',
          },
          {
            from: 'left',
            label: 'DATA GET /users (encrypted)',
            detail:
              'First application byte finally leaves the client. On a 160ms link, that’s ~480ms of pure setup.',
          },
        ]}
      />

      <ConceptBlock title="2. HTTPS over TCP with TLS 1.3 — one round trip saved">
        <p>
          TLS 1.3 (2018) collapses cipher negotiation and key exchange into a single flight by
          having the client guess a key-exchange group and send its public key share optimistically
          in the very first message. One TLS round trip disappears entirely.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTPS · TCP + TLS 1.3 (fresh connection) — 2 RTT"
        leftActor="Client"
        rightActor="Server :443"
        autoPlayMs={1500}
        steps={[
          {
            from: 'left',
            label: 'TCP SYN',
            detail:
              'RTT 1 of 2: transport still has to open first — TLS 1.3 runs on top of TCP, not instead of it.',
          },
          {
            from: 'right',
            label: 'TCP SYN-ACK',
            detail: 'Standard three-way handshake in progress.',
          },
          {
            from: 'left',
            label: 'TCP ACK',
            detail:
              'Transport ready. This RTT is identical to the TLS 1.2 case — TLS 1.3 can’t touch it.',
          },
          {
            from: 'left',
            label: 'ClientHello + key share',
            detail: 'RTT 2: cipher list AND public key share sent together — the one-flight trick.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'ServerHello + key share + Certificate + Finished (encrypted)',
            detail:
              'Both sides can now derive the shared secret from this single exchange. Everything from here is encrypted.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Finished + DATA GET /users',
            detail:
              'Client verifies the cert chain, sends Finished, and can attach its request in the same flight. 2 RTTs total — 1 saved versus TLS 1.2.',
          },
        ]}
      />

      <ConceptBlock title="3. HTTPS over QUIC (HTTP/3) — transport and crypto merge">
        <p>
          QUIC doesn&apos;t run TLS <em>on top of</em> a transport handshake — it fuses the two. The
          very first UDP packet carries both the transport setup and the TLS 1.3 ClientHello, so
          there is no separate TCP round trip to pay for.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTPS · QUIC / HTTP/3 (fresh connection) — 1 RTT"
        leftActor="Client"
        rightActor="Server :443 (UDP)"
        autoPlayMs={1500}
        steps={[
          {
            from: 'left',
            label: 'Initial packet: QUIC transport params + TLS 1.3 ClientHello',
            detail:
              'One UDP datagram does the job of TCP SYN and TLS ClientHello combined — there is no separate transport handshake to wait on.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Initial + Handshake: transport params + ServerHello + Certificate + Finished',
            detail:
              'Server replies with everything needed to finish crypto and transport setup in a single flight.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Handshake Finished + DATA GET /users',
            detail:
              'Connection and encryption both confirmed after exactly 1 RTT — half the cost of TCP + TLS 1.3, a third the cost of TCP + TLS 1.2.',
          },
        ]}
      />

      <ConceptBlock title="4. HTTPS over TCP Fast Open with TLS 1.3 — hiding the TCP RTT">
        <p>
          TCP Fast Open (TFO) lets a <em>returning</em> client skip the TCP round trip: on a prior
          connection the server handed out a cryptographic cookie, and this time the client rides
          that cookie — plus its TLS ClientHello — inside the initial SYN packet itself.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTPS · TCP Fast Open + TLS 1.3 (returning client, has TFO cookie) — ~1 RTT"
        leftActor="Client"
        rightActor="Server :443"
        autoPlayMs={1500}
        steps={[
          {
            from: 'left',
            label: 'SYN + TFO cookie + ClientHello + key share',
            detail:
              'The SYN packet is no longer empty — it carries the previously issued Fast Open cookie plus the entire TLS 1.3 ClientHello, proving this client connected before.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'SYN-ACK + ServerHello + key share + Certificate + Finished',
            detail:
              'Server validates the cookie, accepts the data in the SYN, and answers TCP and TLS in one combined flight.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'ACK + Finished + DATA GET /users',
            detail:
              'TCP and TLS both complete inside a single round trip — TFO hid the transport handshake behind the TLS one instead of paying for it separately.',
          },
        ]}
      />

      <ConceptBlock title="5. HTTPS over TCP with TLS 1.3 and 0-RTT — data before the handshake finishes">
        <p>
          If the client already holds a <strong>session ticket</strong> from a previous TLS 1.3
          connection (no TFO needed), it can attach encrypted application data to its very first TLS
          flight — before the handshake is even confirmed. The TCP handshake still has to happen
          first, but the TLS round trip effectively disappears.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTPS · TCP + TLS 1.3 + 0-RTT (returning client, has session ticket) — 1 RTT"
        leftActor="Client"
        rightActor="Server :443"
        autoPlayMs={1500}
        steps={[
          {
            from: 'left',
            label: 'TCP SYN',
            detail:
              'TCP still needs its own handshake — 0-RTT only removes the TLS round trip, not the transport one.',
          },
          {
            from: 'right',
            label: 'TCP SYN-ACK',
            detail: 'Ordinary transport setup, unaffected by 0-RTT.',
          },
          {
            from: 'left',
            label: 'TCP ACK + ClientHello + session ticket + early data GET /users',
            detail:
              'The client presents last time’s session ticket and — in the same packet — its actual HTTP request, encrypted under a key derived from the old session. Zero extra RTT for TLS.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'ServerHello + Finished + HTTP response',
            detail:
              'Server accepts the resumed session and can respond to the early request immediately.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="The catch with any 0-RTT: replay">
        <p>
          Early data arrives before the handshake is cryptographically confirmed as fresh, so an
          attacker who <em>recorded</em> that first packet can resend it later and the server has no
          built-in way to tell it apart from the original. That&apos;s harmless for{' '}
          <code>GET /users</code> — replaying a read does nothing — but catastrophic for{' '}
          <code>POST /transfer</code>. This is why servers only accept idempotent requests as 0-RTT
          early data, a rare case where HTTP method semantics reach down into the transport layer.
        </p>
      </ConceptBlock>

      <ConceptBlock title="6. HTTPS over QUIC with 0-RTT — the cheapest of all">
        <p>
          Combine QUIC&apos;s merged handshake with a resumed session ticket, and the client can
          send its request in the very first UDP packet it ever emits for this connection — no
          transport round trip, no crypto round trip, just the request going straight out.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="HTTPS · QUIC + 0-RTT (returning client, has session ticket) — ~0 RTT setup"
        leftActor="Client"
        rightActor="Server :443 (UDP)"
        autoPlayMs={1500}
        steps={[
          {
            from: 'left',
            label:
              'Initial packet: QUIC params + ClientHello + session ticket + early data GET /users',
            detail:
              'Transport setup, crypto resumption, and the actual HTTP request all leave in the client’s first-ever packet for this connection.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Handshake confirm + HTTP response',
            detail:
              'Server validates the resumed session and answers the early request. Total cost: essentially the network’s one-way trip out, plus the response — no dedicated setup round trip at all.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="Lining them all up">
        <p>
          Same replay caveat applies to QUIC 0-RTT as TLS 0-RTT — it&apos;s the same underlying TLS
          1.3 mechanism, just carried over a different transport. Here&apos;s the full ladder,
          cheapest at the bottom:
        </p>
      </ConceptBlock>

      <Predict
        question="Your API’s users are ~160 ms RTT away and almost all are first-time visitors. You switch from TCP + TLS 1.3 to HTTP/3 (QUIC). How long until a new visitor receives the first byte of a response?"
        options={[
          'Unchanged at ~480 ms — QUIC only speeds up returning visitors',
          '~480 ms → ~320 ms: one round trip removed',
          '~480 ms → ~160 ms: QUIC needs no handshake at all',
          'A few ms faster — QUIC mainly uses quicker encryption',
        ]}
        answer={1}
        explanation="TCP + TLS 1.3 needs a TCP round trip, a TLS round trip, then the request round trip: 3 × 160 ms. QUIC folds transport and TLS setup into one flight, so it is 2 × 160 ms — with no prior visit needed. Only the 0-RTT variants need a returning client. In the scene, compare the “TCP + TLS 1.3” and “QUIC (HTTP/3)” lanes, then turn on “returning visitor” and watch the bottom lanes shrink."
      >
        <HttpsSetupRace3D />
      </Predict>

      <CompareTable
        caption="Cost comparison of HTTPS connection establishment strategies"
        columns={['Variant', 'RTTs before first response byte', 'Trade-off']}
        rows={[
          ['TCP + TLS 1.2', '3 RTT', 'Baseline. No known replay risk, but slowest by far.'],
          [
            'TCP + TLS 1.3',
            '2 RTT',
            'One RTT saved by merging TLS negotiation and key exchange. No client history required.',
          ],
          [
            'QUIC (HTTP/3), fresh',
            '1 RTT',
            'Transport + crypto handshake merged. Needs UDP to reach the server — some middleboxes/firewalls block or throttle it.',
          ],
          [
            'TCP Fast Open + TLS 1.3',
            '~1 RTT',
            'Hides the TCP RTT behind the TLS one. Requires a prior visit and a valid TFO cookie; some networks strip TFO options.',
          ],
          [
            'TCP + TLS 1.3 + 0-RTT',
            '1 RTT (TCP still required)',
            'Requires a prior session ticket. Early data is replayable — GET-only in practice.',
          ],
          [
            'QUIC + 0-RTT',
            '~0 RTT setup',
            'Cheapest possible — but inherits both the UDP-deployability caveat and the replay caveat at once.',
          ],
        ]}
      />

      <ConceptBlock title="Where this decision actually gets made">
        <p>
          As a backend engineer you rarely pick TLS 1.2 vs 1.3 yourself — that&apos;s negotiated
          automatically, and TLS 1.2 support mostly exists for legacy clients. What you <em>do</em>{' '}
          control: enabling HTTP/3 (QUIC) at your load balancer or CDN (Nginx, Envoy, Cloudflare all
          support it), enabling TFO in the kernel (<code>net.ipv4.tcp_fastopen</code> on Linux), and
          configuring session ticket lifetime and 0-RTT limits on your TLS terminator. The general
          rule: the cheaper the setup, the more you’re trusting that the client has talked to you
          before — which is exactly why CDNs and API gateways, which see repeat traffic constantly,
          benefit the most from these optimizations, while a one-off webhook call from a service
          that’s never connected before gets no discount at all.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'The metric that matters is RTTs before the first response byte — every optimization here removes a round trip, not "makes the network faster."',
          'TLS 1.2 costs 3 RTT (1 TCP + 2 TLS); TLS 1.3 cuts that to 2 RTT by sending the key share in the first flight.',
          'QUIC fuses transport and crypto handshakes into 1 RTT for a fresh connection — the ceiling for a first-ever connection.',
          'TFO and TLS 0-RTT both require a returning client with prior state (a cookie or session ticket) — neither helps a first-time visitor.',
          '0-RTT of any kind is replayable: only accept idempotent requests (GET) as early data, never state-changing ones.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A user on a 160ms-RTT link makes a completely fresh HTTPS connection over plain TCP + TLS 1.3 (no prior visit). Roughly how long before their request can leave?',
            options: ['~160ms', '~320ms', '~480ms'],
            answer: 1,
            explanation:
              '2 RTTs total: 1 for the TCP handshake, 1 for the TLS 1.3 handshake. 2 × 160ms = ~320ms.',
          },
          {
            question: 'Why can QUIC reach a fresh connection in 1 RTT when TCP + TLS 1.3 needs 2?',
            options: [
              'QUIC uses a faster encryption algorithm',
              'QUIC merges the transport handshake and the TLS handshake into the same flight instead of running them back-to-back',
              'QUIC skips certificate validation',
            ],
            answer: 1,
            explanation:
              'QUIC’s first packet carries both transport setup and the TLS ClientHello together — there’s no separate "open the pipe" step before crypto can start.',
          },
          {
            question:
              'Both TCP Fast Open and TLS 0-RTT require what, that a fresh first-time visitor doesn’t have?',
            options: [
              'A faster network connection',
              'A cookie or session ticket issued during a prior connection to the same server',
              'HTTP/2 support in the browser',
            ],
            answer: 1,
            explanation:
              'Both are resumption tricks — they trade "prove trust from scratch" for "prove you’re the same client who visited before," which only works if that prior visit happened.',
          },
          {
            question:
              'Your payments API lets 0-RTT early data through for POST /charge. What’s the risk?',
            options: [
              'Slightly slower performance',
              'An attacker who recorded the original early-data packet can replay it, potentially triggering a duplicate charge',
              'The certificate will appear invalid',
            ],
            answer: 1,
            explanation:
              'Early data isn’t protected against replay the way the rest of the TLS session is. Servers should only accept idempotent methods like GET as 0-RTT data — state-changing requests need the full handshake first.',
          },
          {
            question:
              'Your API gateway sees the same set of client services reconnecting every few seconds. Which setup strategy gives the biggest win here?',
            options: [
              'TLS 1.2, since it’s the most compatible',
              'QUIC or TLS 0-RTT with session resumption — repeat connections can skip almost the entire handshake',
              'None — every connection pays the same handshake cost regardless of history',
            ],
            answer: 1,
            explanation:
              'Resumption-based strategies (0-RTT, TFO) are wasted on one-off connections but shine exactly here: frequent reconnects from known clients are the ideal case for session tickets and Fast Open cookies.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
