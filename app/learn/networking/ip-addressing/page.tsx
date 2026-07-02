import type { Metadata } from 'next';

import { BinaryIp } from '@/components/features/learn/binary-ip';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { OctetMath } from '@/components/features/learn/octet-math';
import { Quiz } from '@/components/features/learn/quiz';
import { SubnetLab } from '@/components/features/learn/subnet-lab';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'IP & Addressing',
  description:
    'Bits, bytes, binary math, subnet masks and routing — every calculation shown, every rule derived.',
};

export default function IpAddressingPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 02"
        title="IP & Addressing"
        intro="Everything in IP addressing — masks, /24s, why octets stop at 255, why your VPC subnet holds 251 hosts — is one small piece of binary math applied over and over. This lesson derives all of it from bits up, so nothing is memorized."
      />

      <ConceptBlock title="Start at zero: bits and bytes">
        <p>
          A <strong>bit</strong> is the smallest unit of information: a single 0 or 1. A{' '}
          <strong>byte</strong> is 8 bits grouped together. With 8 bits you can form 2⁸ ={' '}
          <strong>256 distinct patterns</strong>, so one byte represents the numbers 0–255.
        </p>
        <p>
          How does a pattern of bits become a number? Exactly like decimal, but with powers of 2
          instead of powers of 10. In decimal, <code>197</code> means 1×100 + 9×10 + 7×1. In binary,{' '}
          <code>11000101</code> means 1×128 + 1×64 + 0×32 + 0×16 + 0×8 + 1×4 + 0×2 + 1×1 ={' '}
          <strong>197</strong>. Each position is worth double the one to its right. Try it — toggle
          bits and watch the sum:
        </p>
      </ConceptBlock>

      <OctetMath />

      <ConceptBlock title="An IPv4 address = 4 bytes = 32 bits">
        <p>
          An IPv4 address is one <strong>32-bit number</strong>. Humans can&apos;t read 32-bit-long
          binary, so we split it into its 4 bytes (called <strong>octets</strong> in networking,
          because &quot;byte&quot; wasn&apos;t standardized as 8 bits back then) and write each in
          decimal with dots between: <code>11000000.10101000.00000001.00001010</code> becomes{' '}
          <code>192.168.1.10</code>. That&apos;s all dotted-decimal notation is — a human-friendly
          costume over one 32-bit number.
        </p>
        <p>
          32 bits give 2³² ≈ <strong>4.29 billion addresses total</strong> — which sounded infinite
          in 1981 and ran out around 2011. That shortage is why NAT and IPv6 (128-bit addresses)
          exist; both get their own lessons.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The split: network bits vs host bits">
        <p>Here&apos;s the core idea of all IP addressing. The 32 bits are split into two parts:</p>
        <p>
          <strong>Network bits (the prefix)</strong> — the left part. Every machine on the same
          network shares these bits, exactly like every house on a street shares the street name.
          Routers only ever look at this part.
          <br />
          <strong>Host bits</strong> — the right part. These distinguish machines <em>within</em>{' '}
          the network, like house numbers on that street.
        </p>
        <p>
          <strong>CIDR notation</strong> (<code>/24</code>, <code>/16</code>…) simply states where
          the split is: <code>192.168.1.0/24</code> means &quot;the first <strong>24</strong> bits
          are the network part.&quot; That leaves 32 − 24 = 8 host bits → 2⁸ = 256 combinations on
          that network. <code>/16</code> leaves 16 host bits → 2¹⁶ = 65,536. Every halving of the
          network (adding 1 to the prefix) halves the hosts. Explore it:
        </p>
      </ConceptBlock>

      <BinaryIp />

      <ConceptBlock title="The subnet mask: /24 and 255.255.255.0 are the same thing">
        <p>
          Before CIDR notation, the split was written as a <strong>subnet mask</strong>: a 32-bit
          pattern with 1s over every network bit and 0s over every host bit. For /24 that&apos;s{' '}
          <code>11111111.11111111.11111111.00000000</code> — and if you convert each octet to
          decimal (all 8 bits on = 255, from the widget above), you get <code>255.255.255.0</code>.
          The famous mask is literally just &quot;24 ones&quot; in decimal costume:
        </p>
        <p>
          <code>/8</code> = <code>255.0.0.0</code> · <code>/16</code> = <code>255.255.0.0</code> ·{' '}
          <code>/24</code> = <code>255.255.255.0</code> · <code>/26</code> ={' '}
          <code>255.255.255.192</code> (because <code>11000000</code> = 128+64 = 192).
        </p>
        <p>
          Why &quot;mask&quot;? Because it&apos;s used with a bitwise <strong>AND</strong>: keep the
          bits where the mask has 1s, zero the rest. <code>IP AND mask = network address</code>.
          This one operation is how every device on the internet answers the question{' '}
          <em>&quot;is this destination on my own network, or do I need a router?&quot;</em>
        </p>
      </ConceptBlock>

      <ConceptBlock title="The lab: two machines, one question">
        <p>
          Host A wants to send a packet to Host B. It computes <code>myIP AND mask</code> and{' '}
          <code>destIP AND mask</code>. Same result → B is local: deliver directly over Ethernet
          (L2). Different → hand the packet to the <strong>default gateway</strong> (your router)
          and let it worry. Edit the addresses and drag the mask — try making A and B talk directly,
          then force them through the router. Set A to <code>192.168.1.10</code> and B to{' '}
          <code>192.168.2.20</code>, then widen the mask from /24 to /16 and watch the router drop
          out of the path:
        </p>
      </ConceptBlock>

      <SubnetLab />

      <ConceptBlock title="Why a /24 has 254 usable hosts, not 256">
        <p>
          Two addresses in every subnet are reserved. The <strong>all-zeros host</strong> (
          <code>192.168.1.0</code>) names the network itself — it appears in routing tables, never
          on a machine. The <strong>all-ones host</strong> (<code>192.168.1.255</code>) is the{' '}
          <strong>broadcast address</strong> — a packet sent there reaches every machine on the
          subnet (this is how DHCP finds you an address before you have one). So usable hosts ={' '}
          <code>2^(host bits) − 2</code>: a /24 gives 254, a /16 gives 65,534, a /30 gives just 2
          (classic for router-to-router links).
        </p>
        <p>
          Cloud twist: <strong>AWS reserves 5 addresses per subnet</strong>, not 2 — the first four
          (network, VPC router, DNS, future use) and the last (broadcast). A /24 subnet in a VPC
          really holds 251 instances. This exact question shows up in real capacity planning.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Subnetting: slicing a block into smaller ones">
        <p>
          Given <code>10.0.0.0/16</code> (65,536 addresses), you can split it into smaller subnets
          by <strong>borrowing host bits into the prefix</strong>. Extend /16 to /24 and the 8
          borrowed bits give you 2⁸ = <strong>256 subnets</strong> of 256 addresses each:{' '}
          <code>10.0.0.0/24</code>, <code>10.0.1.0/24</code>, … <code>10.0.255.0/24</code>. This is
          precisely what you do when designing a VPC — e.g. <code>10.0.1.0/24</code> public subnet,{' '}
          <code>10.0.2.0/24</code> private app subnet, <code>10.0.3.0/24</code> database subnet,
          with firewall rules between them.
        </p>
        <p>
          The two formulas that answer every subnetting question: number of subnets ={' '}
          <code>2^(borrowed bits)</code>; hosts per subnet ={' '}
          <code>2^(remaining host bits) − 2</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Private ranges — the addresses you see every day">
        <p>
          Three blocks are reserved for private networks and never routed on the public internet:{' '}
          <code>10.0.0.0/8</code> (16.7M addresses — corporate networks, cloud VPCs),{' '}
          <code>172.16.0.0/12</code> (Docker picks from here — that&apos;s why containers get{' '}
          <code>172.17.x.x</code>), and <code>192.168.0.0/16</code> (home routers).{' '}
          <code>127.0.0.0/8</code> is loopback — <code>localhost</code> traffic never leaves your
          machine, which is why <code>localhost:8000</code> works with Wi-Fi off. Because private
          addresses aren&apos;t globally unique, reaching the internet from one requires{' '}
          <strong>NAT</strong> — its own upcoming lesson.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Anatomy of the IP packet itself">
        <p>
          Every packet your backend sends is wrapped in this exact 20-byte header. The two fields
          you&apos;ve been studying — source and destination address — are the two full 32-bit rows.
          Click around; <strong>TTL</strong> and <strong>Protocol</strong> are the ones you&apos;ll
          meet in real debugging:
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="IPv4 header"
        totalBytes="20 bytes (without options)"
        rows={[
          [
            {
              name: 'Ver',
              bits: 4,
              description:
                'IP version — 4 for IPv4, 6 for IPv6. The very first thing a router reads.',
            },
            {
              name: 'IHL',
              bits: 4,
              description:
                'Internet Header Length — header size in 32-bit words. Minimum 5 (= 20 bytes, no options).',
            },
            {
              name: 'DSCP/ECN',
              bits: 8,
              description:
                'Quality-of-service hints: lets routers prioritize voice packets over bulk downloads, and signal congestion without dropping.',
            },
            {
              name: 'Total Length',
              bits: 16,
              description:
                'Whole packet size in bytes, header + data. 16 bits caps an IP packet at 65,535 bytes.',
            },
          ],
          [
            {
              name: 'Identification',
              bits: 16,
              description:
                'Shared ID across fragments of one original packet, so the receiver can reassemble them.',
            },
            {
              name: 'Flags',
              bits: 3,
              description:
                'Fragmentation control. The famous one is DF (Don’t Fragment) — used for path MTU discovery.',
            },
            {
              name: 'Fragment Offset',
              bits: 13,
              description: 'Where this fragment’s data sits inside the original packet.',
            },
          ],
          [
            {
              name: 'TTL',
              bits: 8,
              description:
                'Time To Live — every router decrements it by 1; at 0 the packet is discarded. Prevents packets looping forever. traceroute works by sending packets with TTL=1, 2, 3… and mapping who complains.',
              tone: 'accent',
            },
            {
              name: 'Protocol',
              bits: 8,
              description:
                'What’s inside the payload: 6 = TCP, 17 = UDP, 1 = ICMP (ping). This is how the receiving kernel knows which handler to call.',
              tone: 'accent',
            },
            {
              name: 'Header Checksum',
              bits: 16,
              description:
                'Error check over the header only (data is the transport layer’s problem). Recomputed at every hop because TTL changed.',
            },
          ],
          [
            {
              name: 'Source IP address',
              bits: 32,
              description:
                'The sender’s 32-bit address — the four octets you’ve been building all lesson. What NAT rewrites on the way out.',
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'Destination IP address',
              bits: 32,
              description:
                'Where the packet is going. The only field routers use to make forwarding decisions.',
              tone: 'highlight',
            },
          ],
        ]}
        note="After these 20 bytes comes the payload — a TCP segment or UDP datagram, headers and all. Encapsulation, exactly as in the OSI lesson."
      />

      <ConceptBlock title="Routing: how a packet actually finds the server">
        <p>
          Every router keeps a <strong>routing table</strong>: a list of CIDR prefixes and where to
          forward packets matching each. For every arriving packet it picks the{' '}
          <strong>longest matching prefix</strong> — the most specific route wins. If a router knows
          both <code>10.0.0.0/8 → interface A</code> and <code>10.0.1.0/24 → interface B</code>, a
          packet to <code>10.0.1.7</code> takes B.
        </p>
        <p>
          Your laptop runs the same algorithm (<code>ip route</code> on Linux,{' '}
          <code>netstat -rn</code> on macOS). Traffic to your own subnet matches the local route;
          everything else matches <code>0.0.0.0/0</code> — the <strong>default route</strong>, a /0
          prefix that matches every address on earth — and goes to your gateway. From there
          it&apos;s the same story ~10–15 times: each router does one longest-prefix lookup and
          hands the packet closer to the destination. Run <code>traceroute google.com</code> and
          you&apos;ll see every hop, courtesy of the TTL field above.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'A bit is a 0/1; a byte is 8 bits holding 0–255 (128+64+32+16+8+4+2+1 = 255). An IPv4 address is 4 bytes = 32 bits.',
          'Binary → decimal: each bit position is worth a power of 2; add up the positions that are on.',
          'CIDR /N = first N bits are the network; hosts per subnet = 2^(32−N) − 2 (network + broadcast reserved).',
          '/24 and 255.255.255.0 are the same fact: a mask is just N ones written in decimal octets.',
          'Same-subnet test = (IP AND mask) comparison — match: deliver directly; differ: send to default gateway.',
          'Subnetting borrows host bits: 2^borrowed subnets, each with 2^remaining − 2 hosts. This is how VPCs are designed.',
          'Routers forward by longest prefix match; 0.0.0.0/0 is the default route; TTL is why traceroute works.',
        ]}
      />

      <Quiz
        questions={[
          {
            question: 'What is binary 11000000 in decimal? (Do it with place values — no widget.)',
            options: ['128', '192', '224'],
            answer: 1,
            explanation:
              'The two leftmost bits are on: 128 + 64 = 192. This exact octet is why the mask for /26 is 255.255.255.192.',
          },
          {
            question: 'How many usable host addresses does a /26 subnet have?',
            options: ['64', '62', '126'],
            answer: 1,
            explanation:
              '32 − 26 = 6 host bits → 2⁶ = 64 combinations, minus the network and broadcast addresses = 62 usable.',
          },
          {
            question: 'What is the dotted-decimal subnet mask for /20?',
            options: ['255.255.240.0', '255.255.224.0', '255.240.0.0'],
            answer: 0,
            explanation:
              '/20 = 8 + 8 + 4 ones. The third octet is 11110000 = 128+64+32+16 = 240, so the mask is 255.255.240.0.',
          },
          {
            question:
              'Host A is 10.0.5.9/24 and Host B is 10.0.6.9/24. How does a packet from A reach B?',
            options: [
              'Directly — they share the 10.x.x.x network',
              'Via the default gateway — they are on different /24 networks',
              'It cannot be delivered at all',
            ],
            answer: 1,
            explanation:
              'With a /24 mask the first three octets must match. 10.0.5 ≠ 10.0.6, so A sends the packet to its gateway. (With a /16 mask they WOULD be local to each other.)',
          },
          {
            question: 'Which IPv4 header field makes traceroute possible?',
            options: ['Header Checksum', 'TTL', 'Fragment Offset'],
            answer: 1,
            explanation:
              'traceroute sends packets with TTL=1, 2, 3… Each router that decrements TTL to 0 sends back an ICMP error, revealing its address — mapping the path hop by hop.',
          },
          {
            question:
              'You need a VPC with 4 subnets of ~1000 hosts each. Which subnet size fits, cutting waste?',
            options: ['/22 per subnet', '/24 per subnet', '/16 per subnet'],
            answer: 0,
            explanation:
              'A /22 has 10 host bits → 1022 usable hosts — just right. A /24 caps at 254 (too small); a /16 gives 65,534 (massive waste).',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
