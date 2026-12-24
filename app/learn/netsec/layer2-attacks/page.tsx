import { Cloud, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { Layer2Attacks3D } from '@/components/features/learn/three/layer2-attacks';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Layer 2 Attacks: ARP, MAC & VLAN',
  description:
    'How ARP spoofing, MAC flooding and VLAN hopping abuse the trust built into a local network — and the switch features and TLS habits that stop them.',
};

export default function Layer2AttacksPage() {
  return (
    <article>
      <LessonHeader
        section="Network Security · 03"
        title="Layer 2 Attacks: ARP, MAC & VLAN"
        intro="Everything above Layer 2 assumes the local network delivers frames honestly. It doesn't have to. ARP has no passwords, switches learn whatever source address they're shown, and VLAN tags are just four bytes anyone can write. Anyone plugged into the same segment — café Wi-Fi, a hotel network, an office port, a compromised container on the same bridge — can quietly put themselves in the middle. This lesson takes each trick apart, then shows the switch features and the end-to-end habit that make it boring."
      />

      <ConceptBlock title="Two tables that run every LAN">
        <p>
          Your laptop knows the gateway by IP (<code>192.168.1.1</code>), but Ethernet and Wi-Fi
          deliver frames by <strong>MAC address</strong>. The bridge between the two is{' '}
          <strong>ARP</strong>, the Address Resolution Protocol: the laptop broadcasts &quot;who has
          192.168.1.1?&quot; to everyone on the segment, the owner answers &quot;192.168.1.1 is at
          aa:bb:cc:00:00:01&quot;, and the answer goes into the laptop&apos;s{' '}
          <strong>ARP cache</strong> for a few minutes so it doesn&apos;t have to ask again.
        </p>
        <p>
          The switch keeps its own table — the <strong>MAC address table</strong>, also called the{' '}
          <strong>CAM table</strong>. Every time a frame arrives it notes &quot;source MAC X lives
          on port N&quot;. When a frame for X arrives later, it goes out of port N only. If the
          destination isn&apos;t in the table yet, the switch <strong>floods</strong> the frame out
          of every port in the VLAN and lets the right host pick it up. Entries expire after a few
          minutes of silence (300 seconds is a common default).
        </p>
        <p>
          Notice what&apos;s missing from both tables: any proof. The ARP cache believes whoever
          answers. The switch believes whatever source MAC a frame carries. Every attack in this
          lesson is one of those two beliefs being abused.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Normal ARP, frame by frame"
        leftActor="Laptop 192.168.1.20"
        rightActor="Gateway 192.168.1.1"
        autoPlayMs={1900}
        steps={[
          {
            from: 'left',
            label: 'Broadcast: who has 192.168.1.1?',
            detail:
              'Sent to ff:ff:ff:ff:ff:ff. The switch learns "laptop MAC → port 1" from the source address and floods the broadcast out of every other port. Every host on the segment sees it.',
          },
          {
            from: 'right',
            label: 'Unicast: 192.168.1.1 is-at …:01',
            detail:
              'Only the gateway answers. The switch learns "gateway MAC → port 4" on the way through and delivers the reply to port 1 only.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Cache: 192.168.1.1 → …:01',
            detail:
              'The laptop stores the mapping and uses it for every frame to the internet. Note that nothing in the reply proved it came from the real gateway.',
          },
          {
            from: 'left',
            label: 'IP packet, dst MAC …:01',
            detail:
              'From now on each packet to 1.1.1.1 is wrapped in a frame addressed to the gateway’s MAC. The IP destination never changes — only the next hop’s MAC does.',
          },
        ]}
      />

      <ConceptBlock title="ARP spoofing: lying is free">
        <p>
          Since ARP replies aren&apos;t authenticated, an attacker on the same segment can send one
          that says <em>&quot;192.168.1.1 is at my MAC&quot;</em>. Nobody asked — and it
          doesn&apos;t matter. Most operating systems update an existing cache entry when an
          unsolicited reply arrives, because the protocol was designed to let hosts announce
          changes. The legitimate version of that is a <strong>gratuitous ARP</strong>: a host
          announcing its own IP-to-MAC mapping, used when an interface comes up, when a failover IP
          moves to a standby server (keepalived, VRRP), or to detect address conflicts. The attack
          is the same packet with a lie in it.
        </p>
        <p>
          From then on the victim addresses frames for the internet to the attacker. The attacker
          turns on IP forwarding and passes them on to the real gateway, so everything keeps
          working. Doing the same to the gateway (&quot;192.168.1.20 is at my MAC&quot;) captures
          the return path too. Both ends talk normally, and every frame goes through the attacker.
          That position — <strong>on-path</strong>, often called man-in-the-middle — is the
          starting point for most local-network attacks. Real attackers re-send the lie every few
          seconds so the genuine gateway&apos;s replies never win the cache back.
        </p>
      </ConceptBlock>

      <Predict
        question="The attacker sends the victim an ARP reply the victim never asked for: “192.168.1.1 is-at …:66”. The victim already has a correct entry for 192.168.1.1. What usually happens?"
        options={[
          'The victim ignores it — replies without a matching request are discarded',
          'The victim overwrites its existing entry, and its traffic to the internet now goes to the attacker’s MAC',
          'The switch notices the IP/MAC mismatch and drops it by default',
          'The victim sees two MACs for one IP and stops sending traffic until the conflict is resolved',
        ]}
        answer={1}
        explanation="ARP has no authentication and no request–reply matching worth relying on. Linux, for example, refuses to create new entries from unsolicited ARP by default but does update existing ones, and the victim always has an entry for its gateway. A plain switch never inspects ARP contents. In the scene, forge the reply and then send traffic: watch the cache flip and the path detour through port 3. Then turn on Dynamic ARP Inspection and try again."
      >
        <Layer2Attacks3D />
      </Predict>

      <ConceptBlock title="What an on-path attacker can and can’t do">
        <p>
          Once frames flow through them, an attacker can <strong>read</strong> anything sent in
          plaintext (HTTP, unencrypted database or Redis traffic, internal APIs on port 8080, SMTP
          without STARTTLS), <strong>change</strong> it in flight, <strong>answer DNS</strong>{' '}
          queries with their own addresses, <strong>downgrade</strong> a first visit from HTTP to
          HTTPS if the site doesn&apos;t use HSTS, or simply <strong>drop</strong> everything to
          knock the victim offline.
        </p>
        <p>
          What they can&apos;t do is break properly validated TLS. They see encrypted bytes, the
          server name (SNI) and the timing, but to read or change content they&apos;d need a
          certificate the victim&apos;s client trusts. If the victim clicks through a certificate
          warning, or a client library has verification turned off (<code>verify=False</code>,{' '}
          <code>InsecureSkipVerify</code>, <code>rejectUnauthorized: false</code>), TLS no longer
          protects anything. That&apos;s why &quot;encrypt everything, verify every
          certificate&quot; is the real answer to Layer 2 attacks. Switch features make the attack
          harder; TLS makes it pointless.
        </p>
      </ConceptBlock>

      <Predict
        question="A switch’s MAC table is completely full. A frame arrives for a destination MAC that isn’t in the table, and there’s no room to learn new addresses. What does the switch do with it?"
        options={[
          'Drops it, because it doesn’t know which port to use',
          'Holds it in a buffer until an entry ages out',
          'Floods it out of every port in the VLAN, just like any unknown destination',
          'Sends it back out of the port it came in on',
        ]}
        answer={2}
        explanation="Unknown unicast is always flooded — that's how a switch finds hosts it hasn't learned yet. Fill the table with junk and keep it full, and real hosts' entries age out and can't be re-learned. From then on their traffic is flooded to every port, including the attacker's. The switch has quietly turned into a hub."
      />

      <ConceptBlock title="MAC flooding: turning a switch into a hub">
        <p>
          A switch&apos;s CAM table has a fixed size — from a few thousand entries on cheap
          hardware to tens or hundreds of thousands on data-centre switches. A{' '}
          <strong>MAC flooding</strong> (CAM table overflow) attack sends frames with random source
          MACs as fast as the link allows. Each one becomes a new entry until the table is full.
          The legitimate entries age out, the switch can&apos;t re-learn them, and frames for those
          hosts become unknown unicast — flooded to every port. The attacker doesn&apos;t need to
          lie to anyone&apos;s ARP cache: the switch now sends them a copy of everyone&apos;s
          traffic.
        </p>
        <p>
          It&apos;s noisy and blunt. A sudden jump to a full table, or thousands of MACs appearing
          on a single access port, is easy to see if anyone is looking. That&apos;s why the main
          defence is a per-port limit, not something clever.
        </p>
      </ConceptBlock>

      <ConceptBlock title="VLAN hopping: escaping your segment">
        <p>
          VLANs split one physical switch into separate broadcast domains — guests on VLAN 10,
          staff on VLAN 20, servers on VLAN 30 — with a router or firewall between them. Two links
          carry traffic for many VLANs at once: <strong>trunks</strong>, where each frame carries
          an 802.1Q tag saying which VLAN it belongs to. One VLAN on a trunk, the{' '}
          <strong>native VLAN</strong>, is sent untagged. Two classic attacks get a host onto a VLAN
          it shouldn&apos;t reach:
        </p>
        <p>
          <strong>Switch spoofing.</strong> Some switch ports, out of the box, use DTP (Dynamic
          Trunking Protocol) to negotiate whether they should become trunks. An attacker&apos;s
          machine pretends to be a switch, asks for a trunk, and if the port agrees it receives
          tagged traffic for every VLAN allowed on that trunk — and can send into any of them. The
          fix is boring and complete: make every user-facing port a fixed access port and switch
          negotiation off.
        </p>
        <p>
          <strong>Double tagging.</strong> An attacker on an access port in the trunk&apos;s native
          VLAN sends a frame with <em>two</em> tags: an outer tag for the native VLAN and an inner
          tag for the target VLAN. The first switch removes the outer tag (native VLAN frames go out
          untagged) and sends the frame across the trunk. The next switch sees only the inner tag
          and delivers the frame into the target VLAN. It only works one way — replies have no
          route back — but one-way is enough for some attacks. It needs the attacker&apos;s port to
          be in the native VLAN, so the fix is to make the native VLAN an unused ID no host ever
          sits in (or tag the native VLAN too).
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="A double-tagged Ethernet frame"
        totalBytes="22-byte header"
        rows={[
          [
            {
              name: 'Destination MAC',
              bits: 32,
              description: 'Where the frame is going on the final VLAN (first 4 of 6 bytes).',
            },
          ],
          [
            {
              name: 'Dst MAC (cont.)',
              bits: 16,
              description: 'Last 2 bytes of the destination MAC.',
            },
            {
              name: 'Source MAC',
              bits: 16,
              description: 'The attacker’s MAC (first 2 of 6 bytes).',
            },
          ],
          [
            {
              name: 'Src MAC (cont.)',
              bits: 32,
              description: 'Last 4 bytes of the source MAC.',
            },
          ],
          [
            {
              name: 'TPID 0x8100',
              bits: 16,
              description: 'Marks an 802.1Q tag follows.',
              tone: 'accent',
            },
            {
              name: 'Outer tag: VLAN 1',
              bits: 16,
              description:
                'Matches the trunk’s native VLAN. The first switch removes this tag before sending the frame across the trunk, because native-VLAN frames travel untagged.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'TPID 0x8100 ',
              bits: 16,
              description: 'A second 802.1Q tag — a normal host has no reason to send this.',
              tone: 'highlight',
            },
            {
              name: 'Inner tag: VLAN 30',
              bits: 16,
              description:
                'The target VLAN. After the outer tag is removed, the second switch reads this as the real tag and delivers the frame into VLAN 30.',
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'EtherType 0x0800',
              bits: 16,
              description: 'IPv4 payload follows.',
            },
            {
              name: 'Payload…',
              bits: 16,
              description: 'The packet the attacker wants delivered inside VLAN 30.',
            },
          ],
        ]}
        note="Click a field. Two 802.1Q tags in a row from a host port is a strong signal on its own — legitimate end hosts don’t do this."
      />

      <CompareTable
        caption="Each attack, the belief it abuses, and the fix"
        columns={['Attack', 'What it abuses', 'Defence on the switch']}
        rows={[
          [
            'ARP spoofing / poisoning',
            'Hosts accept unauthenticated ARP replies and overwrite cache entries',
            'DHCP snooping + Dynamic ARP Inspection; static ARP entries for critical gateways',
          ],
          [
            'Rogue DHCP server',
            'Clients take the first DHCP offer — including a fake gateway and DNS server',
            'DHCP snooping: only trusted (uplink) ports may send DHCP offers',
          ],
          [
            'MAC flooding',
            'The switch learns any source MAC until its table is full',
            'Port security: cap MACs per port, shut down or restrict on violation',
          ],
          [
            'Switch spoofing (DTP)',
            'Ports that negotiate trunk mode with whoever asks',
            'switchport mode access + nonegotiate on all user ports; disable unused ports',
          ],
          [
            'Double tagging',
            'Native VLAN frames are untagged on trunks',
            'Native VLAN set to an unused ID with no hosts, or tag the native VLAN',
          ],
        ]}
      />

      <ConceptBlock title="The defences, and how they fit together">
        <p>
          <strong>DHCP snooping</strong> comes first because the others depend on it. The switch
          marks ports as trusted (uplinks toward the real DHCP server) or untrusted (everything
          else). DHCP offers arriving on untrusted ports are dropped, which kills rogue DHCP
          servers. As a side effect, the switch watches every real lease and builds a{' '}
          <strong>binding table</strong>: this MAC, on this port and VLAN, was given this IP.
        </p>
        <p>
          <strong>Dynamic ARP Inspection (DAI)</strong> uses that table. Every ARP packet on an
          untrusted port is checked: does the sender IP/MAC pair match a binding for this port? The
          attacker on port 3 was leased <code>192.168.1.66</code>, so an ARP reply from port 3
          claiming <code>192.168.1.1</code> is dropped and logged. DAI also rate-limits ARP on
          untrusted ports. Hosts with static IPs need explicit ARP ACLs, or they&apos;ll be
          blocked too.
        </p>
        <p>
          <strong>Port security</strong> limits how many MACs may appear on a port (often one, or
          two for a phone with a PC behind it) and picks a violation action: drop silently, drop and
          log, or shut the port down. That stops MAC flooding at the first fake address.{' '}
          <strong>802.1X</strong> goes further and makes a device authenticate before the port
          forwards anything at all.
        </p>
        <p>
          On IPv6 the same story plays out with Neighbor Discovery instead of ARP: forged neighbor
          advertisements and rogue router advertisements. The matching switch features are{' '}
          <strong>RA Guard</strong> and ND inspection.
        </p>
      </ConceptBlock>

      <CodeBlock
        filename="access-port hardening (Cisco IOS style)"
        language="plaintext"
        code={`! DHCP snooping builds the IP↔MAC↔port binding table
ip dhcp snooping
ip dhcp snooping vlan 20
interface GigabitEthernet1/0/48        ! uplink toward the real DHCP server
 ip dhcp snooping trust
 ip arp inspection trust

! Dynamic ARP Inspection checks ARP against that table
ip arp inspection vlan 20

! Every user-facing port: fixed access mode, no trunk negotiation, MAC limit
interface range GigabitEthernet1/0/1 - 40
 switchport mode access
 switchport access vlan 20
 switchport nonegotiate
 switchport port-security
 switchport port-security maximum 2
 switchport port-security violation restrict

! Trunks: native VLAN that no host lives in
interface GigabitEthernet1/0/48
 switchport trunk native vlan 999`}
      />

      <ConceptBlock title="Why a backend engineer should care">
        <p>
          You probably don&apos;t configure switches. But you write code that runs on shared
          networks, and Layer 2 is where &quot;it&apos;s on the internal network, so it&apos;s
          fine&quot; stops being true. A few places it bites:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Café, hotel and conference Wi-Fi.</strong> Anyone on the network can try ARP
            spoofing. A dev tool or admin panel you reach over plain HTTP is readable to them.
          </li>
          <li>
            <strong>Offices and colocation.</strong> An internal service on plain HTTP or a database
            without TLS is one compromised laptop away from being read on the wire.
          </li>
          <li>
            <strong>Containers.</strong> Containers on one Docker bridge or one Kubernetes node
            share a virtual L2 segment. Docker&apos;s default capabilities include{' '}
            <code>NET_RAW</code>, which is enough to forge ARP and DNS packets. Drop it (
            <code>--cap-drop NET_RAW</code>, or <code>drop: [&quot;NET_RAW&quot;]</code> in a pod
            securityContext) unless something genuinely needs it.
          </li>
        </ul>
      </ConceptBlock>

      <Callout variant="concept" icon={Cloud} title="Cloud VPCs mostly take this off the table">
        <p>
          AWS, Google Cloud and Azure don&apos;t give your VMs a real shared Ethernet segment. The
          hypervisor answers ARP itself and only delivers packets to the instance that actually owns
          an address, and broadcast isn&apos;t supported in a VPC. A compromised VM can&apos;t ARP
          spoof its neighbours. (AWS&apos;s &quot;source/destination check&quot; similarly stops an
          instance from sending as an IP it doesn&apos;t own unless you turn it off — which you do
          for a NAT instance or VPN box.) The threat moves up the stack: to the container bridge on
          a node, to SSRF, to stolen credentials.
        </p>
      </Callout>

      <Callout variant="pattern" icon={ShieldCheck} title="The end-to-end answer">
        <p>
          Treat every network as hostile, including your own. Use TLS for service-to-service
          traffic, database connections (<code>sslmode=verify-full</code>) and Redis, verify
          certificates, and send HSTS on every public site. Then a successful ARP spoof only gives
          the attacker ciphertext and a way to break connections — still bad, but no longer a data
          breach.
        </p>
      </Callout>

      <PracticeLab
        title="Layer 2 on your own machine"
        intro="Run these on your own laptop and your own Docker lab only. Forging ARP on a network you don't own or administer is an attack on everyone connected to it, even on public Wi-Fi."
        exercises={[
          {
            prompt:
              'Find your default gateway and the MAC address your machine currently believes it has. Write it down — this is the baseline you would compare against if you suspected poisoning.',
            hint: 'Look up the default route first, then look that IP up in the neighbour/ARP cache.',
            language: 'bash',
            solution:
              '# Linux\nip route show default          # → default via 192.168.1.1 dev wlan0\nip neigh show 192.168.1.1      # → 192.168.1.1 lladdr aa:bb:cc:00:00:01 REACHABLE\n\n# macOS\nroute -n get default | grep gateway\narp -n 192.168.1.1\n\n# Any OS: show every entry, look for two IPs sharing one MAC\narp -a',
            explanation:
              'The gateway’s MAC should match the router’s label or its admin page and stay the same over time. The classic sign of ARP poisoning is the gateway’s IP suddenly mapping to the MAC of another host on the LAN, so `arp -a` shows two IPs with the same MAC. Tools like arpwatch automate exactly this comparison.',
          },
          {
            prompt:
              'Watch ARP happen between two containers. Create a user-defined bridge network, start two Alpine containers on it, and capture ARP in one while the other pings it for the first time.',
            hint: 'Give the capturing container NET_ADMIN so tcpdump can open the interface, and clear the neighbour cache first so you see a fresh lookup.',
            language: 'bash',
            solution:
              'docker network create l2lab\ndocker run -d --name a --network l2lab --cap-add NET_ADMIN alpine sleep 3600\ndocker run -d --name b --network l2lab alpine sleep 3600\n\ndocker exec a apk add --no-cache tcpdump\ndocker exec -it a tcpdump -n -e -i eth0 arp     # leave running\n\n# second terminal\ndocker exec b ping -c 2 a\n\n# you should see:\n#  ... ff:ff:ff:ff:ff:ff ... Request who-has 172.18.0.2 tell 172.18.0.3\n#  ... Reply 172.18.0.2 is-at 02:42:ac:12:00:02\n\n# clean up\ndocker rm -f a b && docker network rm l2lab',
            explanation:
              'The request is a broadcast (ff:ff:ff:ff:ff:ff) and the reply is unicast — exactly the four frames from the sequence above, on a Linux bridge that behaves like a small switch. This is also why NET_RAW matters: any container on this bridge with raw sockets could send its own "is-at" replies.',
          },
          {
            prompt:
              'Write a tiny detector: read `tcpdump -l -n arp` output on stdin and alert whenever an IP that was already seen announces a different MAC. Test it in your container lab.',
            hint: 'Parse lines containing "is-at", keep a dict of ip → mac, and print a warning when the mac for a known ip changes.',
            language: 'python',
            solution:
              'import re\nimport sys\n\nseen: dict[str, str] = {}\npattern = re.compile(r"Reply (\\S+) is-at (\\S+)")\n\nfor line in sys.stdin:\n    m = pattern.search(line)\n    if not m:\n        continue\n    ip, mac = m.groups()\n    mac = mac.rstrip(",")\n    old = seen.get(ip)\n    if old and old != mac:\n        print(f"ALERT {ip} moved {old} -> {mac}", flush=True)\n    seen[ip] = mac\n\n# usage (inside container a):\n#   tcpdump -l -n arp | python3 arp_watch.py',
            explanation:
              'This is the core of arpwatch and of many IDS rules. Be aware of false positives: a failover IP that moves between servers (keepalived/VRRP) changes MAC on purpose and announces it with gratuitous ARP. Alert on unexpected changes — especially for the gateway IP — rather than on every change.',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'ARP maps IPs to MACs on the local segment and has no authentication. Hosts overwrite existing entries when an unsolicited reply arrives.',
          'ARP spoofing poisons the victim’s (and gateway’s) caches so frames go to the attacker, who forwards them on — a silent on-path position.',
          'Switches learn source MACs into a fixed-size CAM table and flood unknown destinations. MAC flooding fills the table so traffic is flooded to every port.',
          'VLAN hopping: switch spoofing negotiates a trunk via DTP; double tagging abuses the untagged native VLAN. Fix with access-mode ports, no negotiation, and an unused native VLAN.',
          'Switch defences: DHCP snooping builds an IP↔MAC↔port binding table, DAI drops ARP that contradicts it, port security caps MACs per port, 802.1X authenticates devices.',
          'Cloud VPCs answer ARP in the hypervisor, so classic ARP spoofing doesn’t work between VMs — but container bridges on one node still share an L2 segment. Drop NET_RAW.',
          'The end-to-end answer is TLS with real certificate verification on every hop, internal ones included. Then an on-path attacker gets ciphertext.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'At a conference, a developer opens their staging admin panel over http://. Someone else on the Wi-Fi runs ARP spoofing against them. What can that person see?',
            options: [
              'Nothing — Wi-Fi encryption (WPA2) protects traffic between the laptop and the access point',
              'The full HTTP requests and responses, including the session cookie, because they now forward the developer’s traffic',
              'Only the IP addresses, since ARP works below IP',
              'Only DNS queries, since those are the only unencrypted traffic',
            ],
            answer: 1,
            explanation:
              'WPA2 encrypts each client’s link to the access point, but anyone who has joined the network is inside it. After ARP spoofing, the developer’s frames are addressed to the attacker’s MAC, decrypted by the AP and delivered to the attacker. Plain HTTP is fully readable, including the cookie. HTTPS with HSTS would leave them only ciphertext.',
          },
          {
            question:
              'Your monitoring shows that 192.168.1.1 now maps to the same MAC as 192.168.1.66, a laptop on the LAN. What is the most likely explanation?',
            options: [
              'The router was replaced',
              'ARP poisoning: 192.168.1.66 is claiming to be the gateway',
              'A DHCP lease expired and the gateway got a new address',
              'The switch MAC table overflowed',
            ],
            answer: 1,
            explanation:
              'Two IPs sharing one MAC, where one is the gateway and the other is an ordinary host, is the textbook signature of ARP spoofing. A replaced router would show a new MAC that belongs to no other host. MAC flooding doesn’t change ARP caches at all — it changes how the switch forwards.',
          },
          {
            question:
              'A network admin enables Dynamic ARP Inspection on the office VLAN, and immediately the NAS with a static IP can’t talk to anyone. Why?',
            options: [
              'DAI blocks all ARP replies',
              'DAI validates ARP against the DHCP snooping binding table, and a static-IP host never got a lease so it has no binding',
              'The NAS is running a MAC flooding attack',
              'DAI only works with IPv6',
            ],
            answer: 1,
            explanation:
              'DAI trusts what DHCP snooping saw. A host configured with a static IP never appears in the binding table, so its ARP looks forged. The fix is an ARP ACL (or static binding) for that host, or a DHCP reservation instead of a static address.',
          },
          {
            question:
              'An attacker’s laptop sends tens of thousands of frames per second, each with a random source MAC. A few minutes later, they start receiving other people’s traffic without poisoning anyone. Which defence would have stopped this at the first frame?',
            options: [
              'Dynamic ARP Inspection',
              'Port security limiting the number of MACs on that access port',
              'Moving the attacker to a different VLAN',
              'HSTS on the company website',
            ],
            answer: 1,
            explanation:
              'This is MAC flooding — the CAM table filled up, real entries aged out, and the switch began flooding unknown unicast. DAI only inspects ARP. A different VLAN would just move the problem to that VLAN’s table. Port security caps MACs per port and shuts the port down or drops the extra ones. (HSTS would still protect web content, but not stop the flooding.)',
          },
          {
            question:
              'A pentest report says: “User port Gi1/0/12 formed a trunk with the tester’s laptop, which then reached the server VLAN.” What should change?',
            options: [
              'Configure user ports as fixed access ports with trunk negotiation (DTP) disabled',
              'Change the native VLAN on the user port',
              'Enable DHCP snooping',
              'Move the servers to IPv6',
            ],
            answer: 0,
            explanation:
              'This is switch spoofing: the port was willing to negotiate a trunk. `switchport mode access` plus `switchport nonegotiate` (and shutting unused ports) removes it completely. DHCP snooping and native VLAN changes deal with different attacks.',
          },
          {
            question:
              'A teammate says: “Our app servers are in an AWS VPC, so ARP spoofing is impossible, so we don’t need TLS between services.” What’s wrong with that?',
            options: [
              'Nothing — VPCs make internal traffic safe',
              'VPCs do block classic ARP spoofing between instances, but TLS also protects against other on-path positions: a compromised node, container bridge, proxy, sidecar or misrouted traffic',
              'AWS VPCs are vulnerable to ARP spoofing like any office LAN',
              'TLS is needed only for traffic leaving AWS',
            ],
            answer: 1,
            explanation:
              'The first half is right: the VPC network answers ARP and won’t deliver another instance’s traffic to you. But L2 is only one way to get on-path. Containers on the same node share a bridge, sidecars and proxies see traffic, and an attacker with a foothold can reach plaintext services directly. Encrypting and authenticating internal traffic (TLS/mTLS) is defence in depth that doesn’t depend on the network behaving.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
