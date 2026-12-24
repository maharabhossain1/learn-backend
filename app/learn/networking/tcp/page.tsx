import type { Metadata } from 'next';

import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { TcpReliability3D } from '@/components/features/learn/three/tcp';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'TCP',
  description: 'The 3-way handshake, reliability, and teardown — every packet animated.',
};

export default function TcpPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 03"
        title="TCP — Transmission Control Protocol"
        intro="IP just throws packets at an address and hopes. TCP builds something remarkable on top: a reliable, ordered byte stream between two processes. Every HTTP request, every database query, every SSH session rides on it."
      />

      <ConceptBlock title="The problem TCP solves">
        <p>
          IP packets can be <strong>lost</strong>, <strong>duplicated</strong>, or arrive{' '}
          <strong>out of order</strong> — the network makes zero promises. TCP fixes all three with
          two simple tools: every byte gets a <strong>sequence number</strong>, and the receiver
          confirms receipt with <strong>acknowledgments (ACKs)</strong>. Missing ACK? Retransmit.
          Out of order? Reassemble by sequence number. Duplicate? Discard.
        </p>
        <p>
          A TCP connection is identified by the 4-tuple{' '}
          <code>(src IP, src port, dst IP, dst port)</code> — that&apos;s how one server on port
          8000 holds thousands of simultaneous connections apart.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The 3-way handshake">
        <p>
          Before any data flows, both sides must agree on starting sequence numbers and confirm the
          other can hear them. That takes exactly three packets — watch each one:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="TCP 3-way handshake"
        leftActor="Client"
        rightActor="Server :8000"
        steps={[
          {
            from: 'left',
            label: 'SYN seq=x',
            detail:
              'Client: "I want to connect. My byte numbering starts at x." The server\'s kernel puts this half-open connection in the SYN queue.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'SYN-ACK seq=y ack=x+1',
            detail:
              'Server: "Heard you (ack=x+1 means I got byte x, send x+1 next). I want to talk too — my numbering starts at y."',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'ACK ack=y+1',
            detail:
              'Client: "Heard you too." Connection is now ESTABLISHED on both sides. Total cost: one full round trip before the first byte of real data.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'DATA "GET /users"',
            detail:
              'Now the application data flows. Each segment carries sequence numbers, and the server ACKs as it receives — reliability from here on is automatic.',
          },
        ]}
      />

      <ConceptBlock title="Sequence numbers count bytes, not packets">
        <p>
          This trips everyone up, so let&apos;s do the actual math. Suppose the client&apos;s
          starting sequence number is <code>seq=1000</code> and it sends 500 bytes of data. Those
          bytes are numbered 1000–1499. The server replies <code>ack=1500</code> — meaning{' '}
          <strong>&quot;I have everything up to byte 1499; send 1500 next.&quot;</strong> The ACK
          number is always <em>the next byte expected</em>, not the last byte received.
        </p>
        <p>
          Send 500 more bytes (1500–1999) and the ACK comes back <code>ack=2000</code>. Now the
          power move: if that middle segment is lost, the server keeps answering{' '}
          <code>ack=1500</code> no matter what arrives after — and three duplicate ACKs in a row
          tell the sender to retransmit from byte 1500 immediately, without waiting for a timeout
          (&quot;fast retransmit&quot;). Byte-level numbering is also why the handshake ACKs were{' '}
          <code>x+1</code> and <code>y+1</code>: a SYN consumes one sequence number, as if it were
          one byte.
        </p>
      </ConceptBlock>

      <Predict
        question="The sender has 1000, 1500, 2000 and 2500 in flight (500 bytes each). The segment starting at 1500 is lost; the other three arrive. What does the receiver do?"
        options={[
          'Sends ACK 3000 — it acknowledges the highest byte it has received',
          'Answers every one of them with ACK 1500 and hands the app only bytes 1000–1499; 2000–2999 wait in the kernel buffer',
          'Hands 1000–1499 and 2000–2999 to the app now, and asks for 1500 later',
          'Discards 2000 and 2500, since they arrived out of order, and waits for a timeout',
        ]}
        answer={1}
        explanation="ACKs are cumulative and name the next byte expected, so every segment after the hole re-sends ACK 1500. The receiver keeps 2000–2999 (it does not throw them away) but cannot release them to the app until 1500 arrives — that is head-of-line blocking. In the scene, watch the amber slots pile up behind the red hole, and count the duplicate ACKs until the sender fast-retransmits."
      >
        <TcpReliability3D />
      </Predict>

      <ConceptBlock title="Anatomy of the TCP header">
        <p>
          All of this machinery — ports, sequence numbers, ACKs, flags, windows — is carried in 20
          bytes prepended to every segment. This is the &quot;TCP is 20 bytes vs UDP&apos;s 8&quot;
          comparison made concrete. Click the fields; sequence and acknowledgment numbers each get a
          full 32-bit row, which tells you how central they are:
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="TCP header"
        totalBytes="20 bytes (without options)"
        rows={[
          [
            {
              name: 'Source Port',
              bits: 16,
              description:
                'Sending process. 16 bits → ports 0–65535. Clients usually get a random "ephemeral" port (32768–60999 on Linux).',
              tone: 'highlight',
            },
            {
              name: 'Destination Port',
              bits: 16,
              description:
                'Receiving process — 443 for HTTPS, 5432 for Postgres, 8000 for your dev server. IP finds the machine; the port finds the program.',
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'Sequence Number',
              bits: 32,
              description:
                'Position of this segment’s first byte in the sender’s stream. 32 bits wraps at 4 GiB, so long transfers wrap around — handled with timestamps.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Acknowledgment Number',
              bits: 32,
              description:
                'The next byte this side expects to receive. Cumulative: ack=2000 confirms everything before byte 2000.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Offset',
              bits: 4,
              description:
                'Header length in 32-bit words — how far into the segment the data starts.',
            },
            {
              name: 'Rsvd',
              bits: 4,
              description: 'Reserved bits, always zero.',
            },
            {
              name: 'Flags',
              bits: 8,
              description:
                'The control bits: SYN (open), ACK (acknowledge), FIN (close), RST (abort — what "connection refused" actually is), PSH, URG, plus ECN bits. The handshake is literally these bits toggling.',
              tone: 'accent',
            },
            {
              name: 'Window Size',
              bits: 16,
              description:
                'Flow control: how many more bytes the receiver can buffer. 16 bits caps it at 64 KiB — too small for modern links, so a "window scale" option multiplies it.',
            },
          ],
          [
            {
              name: 'Checksum',
              bits: 16,
              description:
                'Error detection over header + data. Corrupted segments are dropped (then retransmitted).',
            },
            {
              name: 'Urgent Pointer',
              bits: 16,
              description: 'Legacy field for "urgent" data. Effectively unused today.',
            },
          ],
        ]}
        note="This 20-byte header rides inside an IP packet (20 bytes) — 40 bytes of overhead before your JSON even starts. That's why tiny API responses are mostly headers."
      />

      <ConceptBlock title="Flow control & congestion control">
        <p>
          Two throttles run constantly. <strong>Flow control</strong>: the receiver advertises a{' '}
          <strong>window</strong> — &quot;I can buffer this many bytes&quot; — so a fast sender
          can&apos;t drown a slow receiver. <strong>Congestion control</strong>: the sender probes
          the network itself, starting slow and ramping up (<em>slow start</em>), then backing off
          hard when packets drop. A dropped packet is read as &quot;the network is full.&quot; This
          is why a single download speeds up over the first seconds — you&apos;re watching slow
          start climb.
        </p>
        <p>
          This machinery is also TCP&apos;s cost: one handshake RTT before data, and{' '}
          <strong>head-of-line blocking</strong> — if segment #5 is lost, segments #6–#100 sit in
          the kernel buffer, delivered to your app only after #5 is retransmitted. Remember this for
          the UDP lesson.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Closing a connection">
        <p>Teardown takes four packets, because each direction closes independently:</p>
      </ConceptBlock>

      <SequencePlayer
        title="TCP connection teardown"
        leftActor="Client"
        rightActor="Server"
        steps={[
          {
            from: 'left',
            label: 'FIN',
            detail: 'Client: "I\'m done sending." The client can still receive.',
          },
          {
            from: 'right',
            label: 'ACK',
            detail: 'Server acknowledges. The server might still have data to flush.',
          },
          {
            from: 'right',
            label: 'FIN',
            detail: 'Server: "I\'m done too."',
          },
          {
            from: 'left',
            label: 'ACK',
            detail:
              'Client ACKs and enters TIME_WAIT for ~60s to catch stray packets. Thousands of TIME_WAIT sockets on a busy server is normal — and a classic interview topic.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="Where you'll feel TCP as a backend engineer">
        <p>
          Connection pools exist because handshakes cost an RTT — reusing a warm TCP (and TLS)
          connection is why <code>keep-alive</code> and database pools matter.{' '}
          <code>SO_REUSEADDR</code>, listen backlogs, and SYN flood protection are all handshake
          mechanics. Netflix tunes TCP congestion control on its CDN servers to squeeze throughput;
          slow API responses across continents are often just TCP round trips stacking up.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'TCP turns unreliable IP packets into a reliable, ordered byte stream using sequence numbers + ACKs.',
          'The 3-way handshake (SYN → SYN-ACK → ACK) costs one round trip before any data moves.',
          'Sequence numbers count bytes: ack=N means "I have everything before byte N, send N next." Duplicate ACKs trigger fast retransmit.',
          'A connection = the 4-tuple (src IP, src port, dst IP, dst port). Ports are 16 bits (0–65535).',
          'The header is 20 bytes; seq and ack numbers each take a full 32-bit row. Flags (SYN/ACK/FIN/RST) are single bits.',
          'Flow control protects the receiver; congestion control protects the network.',
          'Lost packets cause head-of-line blocking — the price of guaranteed ordering.',
          'Teardown is FIN/ACK in both directions; TIME_WAIT afterwards is normal, not a leak.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A client sends a segment with seq=4000 carrying 1000 bytes of data. What ACK number does the server reply with?',
            options: ['ack=4999', 'ack=5000', 'ack=4000'],
            answer: 1,
            explanation:
              'Bytes 4000–4999 were received; the ACK names the NEXT byte expected: 5000. ACKs are cumulative and always point one past the last byte received.',
          },
          {
            question:
              'Your API client gets "connection refused" instantly. What actually happened at the TCP level?',
            options: [
              'The SYN timed out with no response',
              'The server replied to the SYN with an RST flag',
              'The TLS certificate was rejected',
            ],
            answer: 1,
            explanation:
              'Instant refusal = the machine is reachable but nothing listens on that port, so the kernel answers RST. A timeout instead suggests a firewall silently dropping packets — different diagnosis, different fix.',
          },
          {
            question:
              'The server receives segments for bytes 1500–1999 and 2000–2499, but 1000–1499 was lost. What does it do?',
            options: [
              'Delivers the received bytes to the app and skips the gap',
              'Buffers them and keeps ACKing 1000 until the gap is filled',
              'Resets the connection',
            ],
            answer: 1,
            explanation:
              'TCP guarantees in-order delivery, so later bytes wait in the kernel buffer. The repeated ack=1000 (duplicate ACKs) triggers fast retransmit. This waiting is head-of-line blocking.',
          },
          {
            question: 'Why do database connection pools exist, from a TCP perspective?',
            options: [
              'To limit how many queries run at once',
              'To reuse established connections and skip the handshake RTT (plus TLS) per query',
              'Because databases only allow one connection per client IP',
            ],
            answer: 1,
            explanation:
              'Every fresh connection costs a TCP handshake round trip (plus TLS on top). Pools keep warm connections open so queries skip that setup cost entirely.',
          },
          {
            question:
              'A busy server shows 8,000 sockets in TIME_WAIT. What is the correct reaction?',
            options: [
              'Restart the server — it is leaking connections',
              'Nothing — closed connections normally linger ~60s to catch stray packets',
              'Block the client IPs creating them',
            ],
            answer: 1,
            explanation:
              'TIME_WAIT is by design: the side that closes first waits so delayed packets from the old connection cannot corrupt a new one reusing the same 4-tuple. High counts on busy servers are normal.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
