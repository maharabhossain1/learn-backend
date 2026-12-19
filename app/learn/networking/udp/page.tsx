import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { UdpVsTcp3D } from '@/components/features/learn/three/udp';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'UDP',
  description: 'Fire-and-forget datagrams — and why Discord, games, and DNS choose them.',
};

export default function UdpPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 04"
        title="UDP — User Datagram Protocol"
        intro="UDP is what you get when you strip TCP of everything: no handshake, no ACKs, no ordering, no connection. Just 'here's a datagram, good luck.' That sounds worse — until latency matters more than completeness."
      />

      <ConceptBlock title="The whole protocol in one sentence">
        <p>
          UDP adds exactly four fields to an IP packet: <strong>source port</strong>,{' '}
          <strong>destination port</strong>, <strong>length</strong>, and a{' '}
          <strong>checksum</strong> — 8 bytes of header versus TCP&apos;s 20+. Each{' '}
          <strong>datagram</strong> is independent: no setup, no state, no delivery guarantee, no
          ordering. Compare the two side by side — same request, very different conversations:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="UDP — no handshake, just data"
        leftActor="Client"
        rightActor="DNS server :53"
        steps={[
          {
            from: 'left',
            label: 'DATAGRAM "A? example.com"',
            detail:
              'First packet IS the request. No handshake, no connection state — the server just receives a datagram on port 53.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'DATAGRAM "93.184.216.34"',
            detail:
              'One datagram back with the answer. Total cost: a single round trip. TCP would have needed three handshake packets first.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'DATAGRAM (lost) ✕',
            detail:
              'This one never arrived. UDP does nothing — no retransmit, no error. If the application cares, the application must handle it (DNS clients just re-send after a timeout).',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="The entire header — all 8 bytes of it">
        <p>
          Here is the complete UDP header. Compare it with TCP&apos;s from the last lesson: no
          sequence numbers, no ACK number, no flags, no window — because UDP does none of those
          jobs. Two 32-bit rows and done. This minimalism <em>is</em> the feature:
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="UDP header"
        totalBytes="8 bytes — always"
        rows={[
          [
            {
              name: 'Source Port',
              bits: 16,
              description:
                'Sending process. Optional in UDP — can be zero if no reply is expected. 16 bits, same 0–65535 range as TCP.',
              tone: 'highlight',
            },
            {
              name: 'Destination Port',
              bits: 16,
              description:
                'Receiving process — 53 for DNS, 443 for QUIC/HTTP-3. TCP port 53 and UDP port 53 are different namespaces; a program binds each separately.',
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'Length',
              bits: 16,
              description:
                'Header + data in bytes. Minimum 8 (empty datagram). 16 bits caps a datagram at 65,535 bytes — but in practice you keep them under ~1,472 bytes so they fit in one Ethernet frame and never fragment.',
            },
            {
              name: 'Checksum',
              bits: 16,
              description:
                'Error detection over header + data. A corrupted datagram is silently dropped — no retransmission, because there is no mechanism for one.',
            },
          ],
        ]}
        note="That's the whole protocol. RFC 768, which defines UDP, is 3 pages long. RFC 9293 (TCP) is 98."
      />

      <ConceptBlock title="TCP vs UDP — choose per job">
        <p>
          Neither is &quot;better.&quot; The question is:{' '}
          <strong>is stale data still useful?</strong> A file transfer with a missing chunk is
          corrupt — use TCP. A voice call re-playing 200ms-old audio after a retransmit is worse
          than a tiny glitch — use UDP and skip the lost frame.
        </p>
        <CompareTable
          caption="TCP versus UDP comparison"
          columns={['', 'TCP', 'UDP']}
          rows={[
            ['Connection', '3-way handshake, stateful', 'None — stateless datagrams'],
            [
              'Reliability',
              'Guaranteed delivery via ACKs + retransmit',
              'None — losses are silent',
            ],
            ['Ordering', 'Strict byte order (head-of-line blocking)', 'None — arrival order'],
            ['Speed', '≥1 RTT setup + congestion ramp-up', 'First packet is data'],
            ['Header size', '20–60 bytes', '8 bytes'],
            [
              'Use it for',
              'HTTP APIs, databases, file transfer, SSH',
              'DNS, VoIP, games, video, QUIC',
            ],
          ]}
        />
      </ConceptBlock>

      <ConceptBlock title="Case study: Discord voice">
        <p>
          Discord runs voice over UDP (with WebRTC). In a live call, a lost packet&apos;s audio
          frame is <em>already in the past</em> — retransmitting it would deliver audio you no
          longer want, and TCP&apos;s head-of-line blocking would freeze all newer audio behind the
          retransmit. Instead the client conceals the gap (interpolation) and moves on. Signaling
          and chat — where completeness matters — go over TCP/WebSocket. One app, both protocols,
          chosen per job.
        </p>
      </ConceptBlock>

      <Predict
        question="Mid-call, one 20 ms voice packet is lost. The audio is carried over TCP in one call and over UDP in another. What does each listener hear right after the loss?"
        options={[
          'Both hear a 20 ms gap, then normal audio',
          'TCP: silence until the retransmit arrives, then everything plays late. UDP: a 20 ms blip, then audio on time',
          'TCP: a 20 ms blip. UDP: silence while the packet is re-sent',
          'Neither notices — both protocols recover the packet within the 20 ms frame',
        ]}
        answer={1}
        explanation="TCP must deliver bytes in order, so every newer frame waits behind the missing one until the retransmit lands (about one RTT later), and the call stays that much behind. UDP never re-sends: the app conceals one 20 ms gap and keeps playing fresh audio. In the scene, press “Drop next packet” and compare the two “what the listener hears” strips and the mouth-to-ear delay."
      >
        <UdpVsTcp3D />
      </Predict>

      <ConceptBlock title="The plot twist: QUIC / HTTP/3">
        <p>
          The modern web is moving to <strong>QUIC</strong> — which runs over UDP. Google and
          Cloudflare rebuilt TCP&apos;s reliability, plus TLS, <em>in userspace on top of UDP</em>,
          gaining: 0–1 RTT connection setup (handshake merged with encryption), no head-of-line
          blocking across streams, and connection migration (switch Wi-Fi → 4G without
          reconnecting). HTTP/3 is HTTP over QUIC. Lesson: UDP isn&apos;t &quot;unreliable
          transport,&quot; it&apos;s <strong>a blank canvas for building your own transport</strong>
          .
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'UDP = IP + ports + checksum. 8-byte header, no connection, no guarantees.',
          'Decision rule: if late data is useless (voice, video, games), UDP beats TCP.',
          'Loss handling moves up to the application — DNS retries, voice conceals, QUIC rebuilds ACKs.',
          'Discord: voice on UDP, chat on TCP — protocols chosen per job within one product.',
          'QUIC/HTTP/3 builds reliability + TLS on top of UDP, fixing TCP handshake latency and head-of-line blocking.',
        ]}
      />

      <Quiz
        questions={[
          {
            question: 'How big is a UDP header, and what does that buy you?',
            options: [
              '8 bytes — just ports, length and checksum',
              '20 bytes — ports plus sequence numbers',
              '4 bytes — only a destination port',
            ],
            answer: 0,
            explanation:
              'Four 16-bit fields = 8 bytes total. No sequence numbers, no ACKs, no flags — which is exactly why there is no setup latency and no head-of-line blocking.',
          },
          {
            question:
              'You are building three features: live audio rooms, invoice PDF download, and chat history sync. Which belongs on UDP?',
            options: ['Invoice download', 'Live audio', 'Chat history sync'],
            answer: 1,
            explanation:
              'Late audio is worthless — skip lost frames and keep going. The PDF and chat history must arrive complete and ordered: TCP. Same reasoning Discord applies.',
          },
          {
            question: 'A UDP datagram is lost in transit. What does UDP itself do about it?',
            options: [
              'Retransmits after a timeout',
              'Sends an error back to the application',
              'Nothing — loss is silent, handling is the application’s job',
            ],
            answer: 2,
            explanation:
              'UDP has no retransmission and no failure signal. DNS clients re-send after a timeout; voice apps conceal the gap; QUIC implements its own ACKs — all above UDP.',
          },
          {
            question: 'HTTP/3 is faster to establish than HTTP/2 largely because…',
            options: [
              'It compresses headers better',
              'It runs on QUIC over UDP, merging transport + TLS setup into ~1 round trip',
              'It skips encryption for the first request',
            ],
            answer: 1,
            explanation:
              'TCP+TLS needs separate handshakes (2 RTTs fresh). QUIC merges connection setup and encryption into one round trip — and 0-RTT on resumption — because building on UDP freed it from TCP’s rules.',
          },
          {
            question:
              'Your service binds UDP port 5000. Can another process bind TCP port 5000 at the same time?',
            options: [
              'No — port 5000 is taken',
              'Yes — TCP and UDP ports are separate namespaces',
              'Only with root privileges',
            ],
            answer: 1,
            explanation:
              'The kernel routes by protocol first (the IP header’s Protocol field: 6=TCP, 17=UDP), then port. TCP:5000 and UDP:5000 are entirely independent sockets.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
