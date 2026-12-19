import type { Metadata } from 'next';

import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { OsiStack } from '@/components/features/learn/osi-stack';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { OsiEncapsulation3D } from '@/components/features/learn/three/osi';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'The OSI Model',
  description: 'Interactive 7-layer OSI model with live encapsulation animation.',
};

export default function OsiModelPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 01"
        title="The OSI Model"
        intro="Every request your backend ever receives travels through the same 7 conceptual layers. Learn them once, properly, and every networking topic after this — IP, TCP, TLS — snaps into place as 'oh, that's just layer N.'"
      />

      <ConceptBlock title="Why a layered model at all?">
        <p>
          Networking is too big to reason about as one blob. The OSI model splits it into layers
          where <strong>each layer only talks to the layer directly above and below it</strong>.
          Your HTTP code doesn&apos;t care if the bytes travel over fiber or Wi-Fi; the Wi-Fi chip
          doesn&apos;t care if it&apos;s carrying JSON or a video call. That separation is why the
          whole internet composes.
        </p>
        <p>
          When data is sent, each layer <strong>wraps</strong> the data from the layer above with
          its own header — like nesting envelopes. That process is called{' '}
          <strong>encapsulation</strong>. The receiver unwraps in reverse. Click through the layers
          below, then hit <code>Send data</code> to watch encapsulation happen.
        </p>
      </ConceptBlock>

      <OsiStack />

      <Predict
        question="As your request travels down the sender's stack from L7 to L1, what happens to its size?"
        options={[
          'It shrinks — lower layers compress it',
          'It grows — every layer adds its own header around it',
          'It stays the same — layers only read it',
          'It gets split, so each piece is smaller',
        ]}
        answer={1}
        explanation="Each layer wraps what it got from above in its own header (TLS record, TCP header, IP header, Ethernet frame), so the bytes on the wire are always bigger than what your code wrote. Splitting does happen at L4 for big payloads, but every piece still gains headers. Send the packet below and count the shells."
      >
        <OsiEncapsulation3D />
      </Predict>

      <ConceptBlock title="The layers that actually matter to you">
        <p>
          In practice, backend engineers live on <strong>L7 (Application)</strong>,{' '}
          <strong>L4 (Transport)</strong>, and <strong>L3 (Network)</strong>. You&apos;ll hear this
          constantly in real infrastructure: an &quot;L4 load balancer&quot; forwards TCP
          connections without reading HTTP; an &quot;L7 load balancer&quot; (like Nginx) parses the
          request and can route by path. AWS security groups filter at L3/L4 — IPs and ports.
        </p>
        <p>
          The real internet actually runs on the simpler <strong>TCP/IP model</strong> (4 layers:
          Application, Transport, Internet, Link), which merges OSI&apos;s top three into one. OSI
          survives as vocabulary — when someone says &quot;that&apos;s a layer 7 problem,&quot; you
          now know exactly what they mean.
        </p>
      </ConceptBlock>

      <ConceptBlock title="A request, layer by layer">
        <p>
          When a browser calls <code>GET https://api.example.com/users</code>: the app builds an
          HTTP request (L7), TLS encrypts it (L6), TCP splits it into segments with port 443 (L4),
          IP wraps each segment with source/destination addresses (L3), Ethernet frames it with MAC
          addresses for the next hop (L2), and the wire carries the bits (L1). Every router along
          the path unwraps only up to L3, reads the IP address, re-wraps L2, and forwards. Only the
          destination server unwraps all the way back up to your application code.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Each layer only talks to its neighbors — that isolation is why the internet composes.',
          'Encapsulation: sending wraps headers on the way down; receiving unwraps on the way up.',
          'Routers only look at L3 (IP). Switches only look at L2 (MAC). Your code lives at L7.',
          'L4 vs L7 load balancer, L3/L4 firewall rules — the OSI numbers are everyday infra vocabulary.',
          'The real stack is TCP/IP (4 layers); OSI is the shared mental map everyone speaks in.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A load balancer routes requests to different services based on the URL path (/api vs /images). At which layer is it operating?',
            options: ['Layer 3 — Network', 'Layer 4 — Transport', 'Layer 7 — Application'],
            answer: 2,
            explanation:
              'Reading the URL path means parsing the HTTP request — that is application-layer data. An L4 balancer would only see IPs and ports; an L7 balancer understands HTTP.',
          },
          {
            question:
              'Your packet passes through 12 routers on its way to a server. Which header does each router read to decide where to forward it?',
            options: ['The Ethernet (L2) header', 'The IP (L3) header', 'The TCP (L4) header'],
            answer: 1,
            explanation:
              'Routers unwrap up to L3, read the destination IP, and forward. The L2 frame is rebuilt at every hop; TCP is only interpreted by the two endpoints.',
          },
          {
            question:
              'When your HTTP request is fully encapsulated and hits the wire, which header is outermost?',
            options: [
              'HTTP — it was created first',
              'IP — routing comes first',
              'Ethernet — the last layer to wrap',
            ],
            answer: 2,
            explanation:
              'Each layer wraps outside the previous one. HTTP is created first, so it ends up innermost, next to the payload; Ethernet wraps last and sits outermost on the wire.',
          },
          {
            question: 'What is the PDU (protocol data unit) at the Transport layer called?',
            options: ['Packet', 'Segment', 'Frame'],
            answer: 1,
            explanation:
              'Transport = segment, Network = packet, Data Link = frame, Physical = bits. Naming them precisely is everyday vocabulary in networking discussions.',
          },
          {
            question:
              'AWS security groups filter traffic by IP address and port. At which layers do they operate?',
            options: ['L2 and L3', 'L3 and L4', 'L6 and L7'],
            answer: 1,
            explanation:
              'IP addresses are L3; ports are L4. Security groups never inspect HTTP content — that would require an L7 tool like a WAF.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
