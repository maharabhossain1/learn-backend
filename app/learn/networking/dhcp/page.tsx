import { ShieldAlert, Unplug } from 'lucide-react';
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
import { DhcpLan3D } from '@/components/features/learn/three/dhcp';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'DHCP',
  description:
    'How a machine with no address gets one: the DORA broadcast handshake, lease renewal and rebinding, relays across subnets, APIPA, cloud equivalents, and rogue-DHCP attacks with snooping as the defence.',
};

export default function DhcpPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 22"
        title="DHCP"
        intro="Every lesson so far assumed a machine already has an IP address, a subnet mask, a default gateway and a DNS server. Nobody typed those in. Within a second of joining Wi-Fi, your laptop asked a server it has never heard of, from an address it doesn't have yet, and got all four. That bootstrap protocol is DHCP. It is also one of the easiest ways to take over a network you are plugged into."
      />

      <ConceptBlock title="The bootstrap problem">
        <p>
          To send a single useful packet, a host needs four facts: its own{' '}
          <strong>IP address and mask</strong> (from the IP lesson), the{' '}
          <strong>default gateway</strong> to reach anything off-subnet, and a{' '}
          <strong>DNS server</strong> to turn names into addresses. Hard-coding them works for ten
          servers in a rack. It doesn&apos;t work for 3,000 laptops, phones and printers that come
          and go every day. <strong>DHCP</strong> (Dynamic Host Configuration Protocol, RFC 2131)
          hands out all four, plus a <strong>lease time</strong> that says how long the client may
          keep the address.
        </p>
        <p>
          DHCP runs over UDP: servers listen on port <code>67</code>, clients on <code>68</code>.
          Here is the catch. The client wants to send a packet to a server, but it has no source
          address to send <em>from</em> and no idea what the server&apos;s address is.
        </p>
      </ConceptBlock>

      <Predict
        question="Your laptop has just joined a network. It has no IP address and has never been on this network before. How does its very first DHCP message reach the DHCP server?"
        options={[
          'It sends it to the default gateway, which forwards it to the server',
          'It sends from 0.0.0.0 to 255.255.255.255, and every device on the local segment receives a copy',
          'It looks up the DHCP server with a DNS query first',
          'It sends to a well-known DHCP server IP that every router reserves',
        ]}
        answer={1}
        explanation="With no address, no gateway and no DNS, the only thing the client can do is shout: a broadcast from 0.0.0.0:68 to 255.255.255.255:67. Every host on the layer-2 segment (the VLAN) receives it, and anything running a DHCP server answers. Two big consequences follow. Broadcasts stop at routers, so the server must be on the same segment or something must relay. And the client trusts whoever answers — including someone who shouldn't."
      />

      <ConceptBlock title="DORA: four messages, two of them broadcast">
        <p>
          The handshake is four messages, remembered as <strong>DORA</strong>: Discover, Offer,
          Request, Acknowledge. The Offer is only a proposal. The lease is not committed until the
          ACK, which is why there are four steps and not two: with several servers on a segment, the
          client has to tell all of them which offer it took.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="DORA: a laptop joins the office Wi-Fi"
        leftActor="Laptop (no IP)"
        rightActor="DHCP server 192.168.1.1"
        autoPlayMs={2100}
        steps={[
          {
            from: 'left',
            label: 'DISCOVER  0.0.0.0:68 → 255.255.255.255:67',
            detail:
              'A broadcast carrying the client’s MAC address (chaddr), a random transaction ID (xid), and a Parameter Request List (option 55): “I’d like a subnet mask, router, DNS servers, domain name.” Every host on the segment receives it.',
          },
          {
            from: 'right',
            label: 'OFFER  yiaddr=192.168.1.50, lease 86400 s',
            detail:
              'The server picks a free address from its pool and proposes it in the yiaddr (“your IP address”) field, with options: mask, router, DNS, lease time and its own server identifier (option 54). Many servers briefly reserve the address while they wait. It is sent to the client’s MAC, or as a broadcast if the client set the broadcast flag.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'REQUEST  server-id=192.168.1.1, want .50',
            detail:
              'Still broadcast, because the client still has no address. It names the chosen server (option 54) and the requested address (option 50). Any other server that sent an offer sees it wasn’t picked and frees its reservation.',
          },
          {
            from: 'right',
            label: 'ACK  lease committed',
            detail:
              'The server writes the lease to its database and confirms. Now the client configures the interface. Most clients first ARP for the address to make sure no one else is already using it; if someone answers, the client sends DECLINE and starts over.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'NAK  (instead of ACK)',
            detail:
              'If the request makes no sense — typically a laptop that wakes up on a different network still asking for its old 10.0.4.17 — the server answers NAK, and the client drops back to DISCOVER. That short “no internet” pause after opening your laptop in a new place is often this.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="What it looks like on the wire">
        <p>
          You can watch DORA with tcpdump while forcing a renewal (exact commands are in the lab at
          the end). Here is a trimmed capture — notice the source <code>0.0.0.0</code>, and that the
          answer carries every setting the laptop is about to use:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ sudo tcpdump -ni en0 -v 'udp port 67 or udp port 68'
IP 0.0.0.0.68 > 255.255.255.255.67: BOOTP/DHCP, Request from a4:83:e7:12:34:56
    DHCP-Message (53): Discover
    Parameter-Request (55): Subnet-Mask, Default-Gateway, Domain-Name-Server, Domain-Name
IP 192.168.1.1.67 > 192.168.1.50.68: BOOTP/DHCP, Reply
    Your-IP 192.168.1.50
    DHCP-Message (53): Offer
    Server-ID (54): 192.168.1.1
    Lease-Time (51): 86400
    Subnet-Mask (1): 255.255.255.0
    Default-Gateway (3): 192.168.1.1
    Domain-Name-Server (6): 192.168.1.1
IP 0.0.0.0.68 > 255.255.255.255.67: BOOTP/DHCP, Request from a4:83:e7:12:34:56
    DHCP-Message (53): Request
    Requested-IP (50): 192.168.1.50
    Server-ID (54): 192.168.1.1
IP 192.168.1.1.67 > 192.168.1.50.68: BOOTP/DHCP, Reply
    DHCP-Message (53): ACK`}
        />
        <p>
          tcpdump labels it <code>BOOTP/DHCP</code> for a reason: DHCP is an extension of BOOTP
          from 1985, and still uses its fixed 236-byte header. The parts that matter to you are a
          handful of fields and the options that follow them:
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="DHCP message (BOOTP header, first 28 bytes)"
        totalBytes="236 B fixed + options"
        note="After these fields come chaddr (16 B, the client MAC), sname (64 B), file (128 B), the magic cookie 99.130.83.99, then the options — where all the interesting settings live."
        rows={[
          [
            {
              name: 'op',
              bits: 8,
              description: '1 = request (client → server), 2 = reply (server → client).',
            },
            { name: 'htype', bits: 8, description: 'Hardware type. 1 = Ethernet.' },
            { name: 'hlen', bits: 8, description: 'Hardware address length. 6 for a MAC.' },
            {
              name: 'hops',
              bits: 8,
              description: 'Incremented by each relay agent the message passes through.',
            },
          ],
          [
            {
              name: 'xid',
              bits: 32,
              description:
                'Transaction ID, chosen at random by the client. It is how the client matches an OFFER to its own DISCOVER on a segment where everybody hears everything.',
              tone: 'accent',
            },
          ],
          [
            { name: 'secs', bits: 16, description: 'Seconds since the client started trying.' },
            {
              name: 'flags',
              bits: 16,
              description:
                'Only the top bit is used: the broadcast flag. Set it and the server must broadcast its replies, for clients that cannot receive unicast before they have an address.',
            },
          ],
          [
            {
              name: 'ciaddr',
              bits: 32,
              description:
                'Client IP address — filled in only when the client already has one (renewing).',
            },
          ],
          [
            {
              name: 'yiaddr',
              bits: 32,
              description: '“Your” IP address: the address the server is offering or confirming.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'siaddr',
              bits: 32,
              description: 'Next server to use in network boot (PXE), e.g. a TFTP server.',
            },
          ],
          [
            {
              name: 'giaddr',
              bits: 32,
              description:
                'Gateway (relay agent) IP. 0 on a local segment. A relay writes its own interface address here, and the server uses it to choose which subnet’s pool to allocate from.',
              tone: 'highlight',
            },
          ],
        ]}
      />

      <ConceptBlock title="A shared segment means everyone hears — and anyone can answer">
        <p>
          Two of the four DORA messages are broadcasts, and the client accepts the first OFFER it
          receives. There is no authentication in DHCP: the client can&apos;t tell a real server
          from any other machine on the segment running <code>dnsmasq</code>. Whoever answers first
          decides your gateway and your DNS server. Make your prediction, then play with it.
        </p>
      </ConceptBlock>

      <Predict
        question="Someone plugs a home Wi-Fi router into a meeting-room network port. Its built-in DHCP server is on. Over the next hour, some laptops in the office lose internet access, but not all of them. Why only some?"
        options={[
          'Only laptops on Wi-Fi are affected; wired ones ignore DHCP',
          'Laptops that renewed or joined during that hour took whichever OFFER arrived first, and some got the home router’s — with its own subnet, gateway and DNS',
          'The home router overloads the switch and drops random packets',
          'DHCP servers split clients evenly between them by design',
        ]}
        answer={1}
        explanation="Laptops with an existing lease keep working: they renew by unicast to the server that gave them the lease. Only clients that send a broadcast DISCOVER — new arrivals, reboots, expired leases — are up for grabs, and each takes the first OFFER it hears. Those that took the home router's lease now have the wrong subnet and a gateway that goes nowhere. In the scene, turn on the rogue server and run DORA. Then turn on DHCP snooping and run it again."
      >
        <DhcpLan3D />
      </Predict>

      <ConceptBlock title="Rogue DHCP, starvation, and snooping">
        <p>
          The accident above becomes an attack when the rogue server is malicious. If it hands out
          itself as the <strong>gateway</strong> and <strong>DNS server</strong>, every packet and
          every name lookup from its victims goes through the attacker&apos;s machine. That is a
          man-in-the-middle position gained by answering one broadcast. TLS still protects the
          content of HTTPS traffic, but DNS answers, plain HTTP, internal services without TLS, and
          the ability to drop or redirect traffic are all exposed.
        </p>
        <p>
          <strong>DHCP starvation</strong> often comes first. Tools send thousands of DISCOVERs,
          each from a random fake MAC, until the real server has reserved every address in its
          pool. Real clients then get no offer from the real server — so the attacker&apos;s rogue
          server is the only one left answering. Starvation alone is also a cheap denial of service.
        </p>
        <p>
          <strong>DHCP snooping</strong> is the switch-level defence. You mark the port(s) towards
          the real DHCP server or uplink as <strong>trusted</strong>; every other port is{' '}
          <strong>untrusted</strong>. Server messages (OFFER, ACK, NAK) arriving on an untrusted
          port are dropped. DHCP traffic on untrusted ports can be rate-limited (a few packets per
          second is plenty for a real client), and port security limits how many MAC addresses one
          port may use — together those blunt starvation. Snooping also builds a{' '}
          <strong>binding table</strong> (MAC ↔ IP ↔ port ↔ VLAN) from the ACKs it sees, which
          other features use: <em>Dynamic ARP Inspection</em> drops ARP replies that don&apos;t
          match it (stopping ARP spoofing), and <em>IP Source Guard</em> drops traffic from IPs not
          leased on that port.
        </p>
        <Callout variant="pitfall" icon={ShieldAlert} title="Where you'll meet this as a backend engineer">
          <p>
            You probably won&apos;t configure switches. But you will be asked why the office guest
            Wi-Fi suddenly hands out <code>192.168.0.x</code>, or why one developer&apos;s VM
            &quot;bridged mode&quot; network broke the lab subnet. A machine running a DHCP server
            on a bridged interface (a test <code>dnsmasq</code>, a misconfigured hypervisor, a
            Raspberry Pi image) is a rogue server too. To list every DHCP server answering on your
            segment, run <code>sudo nmap --script broadcast-dhcp-discover</code>. More than one
            answer is a problem.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="The lease lifecycle: T1, T2, expiry">
        <p>
          A lease is a loan with a deadline, and the client manages it on two timers set relative
          to the lease length. With the defaults from RFC 2131:
        </p>
        <p>
          <strong>T1 = 50% of the lease: RENEWING.</strong> The client sends a REQUEST by{' '}
          <em>unicast</em> straight to the server that gave it the lease (it has an address now, so
          no broadcast needed). Normally the server ACKs and the timers restart. The address never
          changes, and nothing you run notices.
        </p>
        <p>
          <strong>T2 = 87.5% of the lease: REBINDING.</strong> If that server never answered, the
          client starts <em>broadcasting</em> its REQUEST to any server that can extend the lease —
          useful when there is a failover pair of DHCP servers.
        </p>
        <p>
          <strong>100%: expiry.</strong> Nobody answered. The client must stop using the address,
          and every open TCP connection on it dies. It goes back to DISCOVER. A client that shuts
          down cleanly may send RELEASE to give the address back early. Many don&apos;t, so the
          lease simply runs out on the server side.
        </p>
        <p>
          A reconnecting client also skips Discover/Offer when it can: on reboot it broadcasts a
          REQUEST for its previous address (INIT-REBOOT) and gets an ACK or a NAK.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Lease timers for three common lease lengths"
        columns={['Lease', 'T1 renew (unicast) / T2 rebind (broadcast)', 'Survives a DHCP outage of…']}
        rows={[
          [
            '1 hour (busy guest Wi-Fi)',
            'Renew at 30 min, rebind at 52.5 min',
            'Clients start dropping within an hour of the outage',
          ],
          [
            '24 hours (office default)',
            'Renew at 12 h, rebind at 21 h',
            'A 3-hour outage is invisible to clients that already hold a lease',
          ],
          [
            '8 days (Windows Server default)',
            'Renew at 4 days, rebind at 7 days',
            'Days — but addresses from departed devices stay reserved, so a small pool fills up',
          ],
        ]}
      />

      <ConceptBlock title="Picking a lease time is a trade-off">
        <p>
          <strong>Short leases</strong> recycle addresses quickly — essential for a café with 300
          phones a day on a /24 (254 usable addresses) — but every client depends on the DHCP
          server being up, all the time. <strong>Long leases</strong> survive outages but tie up
          addresses for devices that left days ago. A real incident pattern: a DHCP server VM is
          down over a weekend, and on Monday morning nothing seems wrong. Then, during the day,
          laptops fall off the network one by one as their leases expire. The outage started on
          Saturday; the symptoms arrive when the lease timers say so.
        </p>
        <p>
          Servers you need to reach at a known address should not depend on luck. Either give them
          a static address outside the pool, or a <strong>reservation</strong> (the server always
          hands the same IP to that MAC). Most office printer &quot;moved&quot; tickets are a
          printer without a reservation.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Across subnets: DHCP relay and option 82">
        <p>
          Broadcasts stop at routers, so a DHCP server only hears clients on its own segment.
          Running one server per VLAN doesn&apos;t scale, so routers act as a{' '}
          <strong>DHCP relay agent</strong> (Cisco calls it <code>ip helper-address</code>). The
          router&apos;s interface on the client&apos;s VLAN picks up the broadcast DISCOVER,
          writes its own interface address into <code>giaddr</code>, increments <code>hops</code>,
          and forwards the message by <strong>unicast</strong> to the central server. The server
          reads <code>giaddr</code> to know which subnet the client lives on, allocates from that
          subnet&apos;s pool, and sends its reply back to the relay, which delivers it on the
          client&apos;s segment.
        </p>
        <p>
          The relay can also add <strong>option 82</strong> (Relay Agent Information): a{' '}
          <em>circuit-id</em> (which switch port / VLAN the request came in on) and a{' '}
          <em>remote-id</em> (which relay). ISPs use it to tie a lease to a physical line; campus
          networks use it to give different ports different policies. Snooping switches insert it
          too. The server must echo it back, and the relay strips it before delivering the reply.
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`client VLAN 30 (10.30.0.0/24)      router                 central DHCP 10.0.0.5
DISCOVER 0.0.0.0 → 255.255.255.255 ──▶ relay on 10.30.0.1
                                        giaddr = 10.30.0.1, hops = 1
                                        + option 82 (circuit-id "Gi1/0/14 vlan30")
                                        unicast 10.30.0.1:67 → 10.0.0.5:67 ──▶ pool for 10.30.0.0/24
                                   ◀── OFFER yiaddr 10.30.0.87 back to the relay
OFFER delivered on VLAN 30 ◀────────`}
        />
      </ConceptBlock>

      <CompareTable
        caption="DHCP options worth recognising"
        columns={['Option', 'Carries', 'Why you care']}
        rows={[
          ['1 · 3 · 6', 'Subnet mask · router · DNS servers', 'The bootstrap trio. Wrong values here explain most “DHCP worked but nothing does” tickets'],
          ['15 / 119', 'Domain name / search list', 'Why `ping db` resolves to db.corp.internal on office machines and not elsewhere'],
          ['51 · 58 · 59', 'Lease time · T1 · T2', 'The server can override the 50% / 87.5% defaults'],
          ['53 · 54', 'Message type · server identifier', 'How a REQUEST says which server’s offer was chosen'],
          ['82', 'Relay agent info (circuit-id, remote-id)', 'Per-port policy and audit trails; added by relays and snooping switches'],
          ['121', 'Classless static routes', 'Pushes extra routes — VPNs use it, and so does the “TunnelVision” attack that leaks VPN traffic'],
          ['66 / 67', 'Boot server / boot file name', 'PXE network boot: how bare-metal servers install an OS with no disk image'],
        ]}
      />

      <ConceptBlock title="When the server is down: 169.254.x.x">
        <p>
          A client that gets no answer keeps retrying DISCOVER with growing, randomised gaps. Most
          operating systems eventually give up and self-assign an IPv4 link-local address from{' '}
          <code>169.254.0.0/16</code> (RFC 3927; Windows calls it APIPA). The client picks a random
          address, ARP-probes it to make sure no one else has it, and uses it — with{' '}
          <strong>no gateway and no DNS</strong>. Two machines on the same cable can still talk to
          each other that way; nothing can reach the internet.
        </p>
        <Callout variant="watch-out" icon={Unplug} title="Read 169.254 as “DHCP failed”">
          <p>
            If <code>ip addr</code> or <code>ipconfig</code> shows <code>169.254.x.x</code>, stop
            debugging DNS, proxies or the app: the machine never got a lease. Check the cable or
            Wi-Fi association, the VLAN on the switch port, the relay (<code>ip helper-address</code>)
            and whether the server is up and has free addresses. Don&apos;t confuse this with{' '}
            <code>169.254.169.254</code> in the cloud — that&apos;s the instance metadata service,
            reached through the same link-local range on purpose because every VM has it without
            any routing.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="DHCP in the cloud and in containers">
        <p>
          <strong>AWS, GCP and Azure VMs still run a DHCP client</strong> at boot — but the
          answering &quot;server&quot; is the cloud&apos;s own virtual network. In a VPC the private
          IP belongs to the network interface (ENI) and is fixed for its lifetime; DHCP is just how
          the guest OS learns it. You can&apos;t run your own DHCP server for a VPC. What you can
          change in AWS is the <strong>DHCP option set</strong>: domain name and DNS servers (by
          default <code>AmazonProvidedDNS</code>, the resolver at the VPC base address + 2, e.g.{' '}
          <code>10.0.0.2</code>). That is also why AWS reserves five addresses in every subnet:
          network, +1 router, +2 DNS, +3 reserved, and the last one.
        </p>
        <p>
          <strong>Docker and Kubernetes don&apos;t use DHCP at all.</strong> Docker&apos;s IPAM
          writes an address from the bridge subnet straight into the container&apos;s network
          namespace (<code>docker network inspect bridge</code> shows the pool). Kubernetes
          delegates to the CNI plugin&apos;s IPAM: <code>host-local</code> hands out addresses from
          the node&apos;s pod CIDR, and the AWS VPC CNI takes secondary IPs from the ENI. The ideas
          are the same — a pool, an allocation, a release when the pod dies — with an API call
          instead of a broadcast. When pods fail with <code>failed to assign an IP address</code>,
          you are looking at pool exhaustion: the cloud version of an empty DHCP pool.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'DHCP gives a host its IP and mask, default gateway, DNS servers and a lease time. UDP: server port 67, client port 68.',
          'DORA = Discover, Offer, Request, ACK. Discover and Request are broadcasts from 0.0.0.0 because the client has no address yet; the lease is only committed at the ACK.',
          'The client takes the first OFFER it receives and there is no authentication — any machine on the segment can answer and become your gateway and DNS.',
          'Rogue DHCP gives an attacker a man-in-the-middle position; starvation (DISCOVERs from fake MACs) empties the real pool first. DHCP snooping (trusted ports, rate limits, binding table) plus port security is the defence.',
          'Lease timers: renew by unicast at T1 = 50%, rebind by broadcast at T2 = 87.5%, give up at 100%. A DHCP outage shows up when leases expire, not when the server dies.',
          'Broadcasts stop at routers. A relay agent (ip helper-address) fills giaddr so a central server picks the right subnet pool; option 82 adds which port/VLAN the client is on.',
          '169.254.x.x means DHCP failed (link-local self-assignment, no gateway, no DNS). 169.254.169.254 is the cloud metadata service — same range, different job.',
          'Cloud VMs still run DHCP, but against the VPC; you only control the option set. Docker and Kubernetes assign addresses with IPAM instead of DHCP, and can run out the same way.',
        ]}
      />

      <PracticeLab
        title="DHCP on your own machine"
        intro="Everything here is read-only or renews your own lease — expect a second or two of lost connectivity during a renewal. Use your own network only; don't run discovery scans on networks you don't administer."
        exercises={[
          {
            prompt:
              'Read your current lease: your address, the server that issued it, the gateway, DNS servers and lease length. Then work out when your machine will try to renew (T1) and rebind (T2).',
            language: 'bash',
            hint: 'On macOS the interface is usually en0. On Linux with NetworkManager, nmcli shows the DHCP4 options; with systemd-networkd, networkctl status shows the lease.',
            solution:
              '# macOS\nipconfig getpacket en0\n#   yiaddr = 192.168.1.50\n#   server_identifier (ip): 192.168.1.1\n#   lease_time (uint32): 0x15180      <- 86400 s = 24 h\n#   router (ip_mult): {192.168.1.1}\n#   domain_name_server (ip_mult): {192.168.1.1}\n\n# Linux (NetworkManager)\nnmcli -f DHCP4 device show wlan0\n\n# Linux (systemd-networkd)\nnetworkctl status wlan0',
            explanation:
              'With a 24 h lease, T1 is at 12 h (unicast REQUEST to 192.168.1.1) and T2 at 21 h (broadcast REQUEST to any server). If lease_time is short — 1 h or less — your network depends on its DHCP server being up all the time. Note that the server identifier is often your router: small networks run DHCP, DNS forwarding and NAT on one box.',
          },
          {
            prompt:
              'Watch DORA happen. Start a capture on DHCP ports, then make your machine get a lease again. Identify which messages have source 0.0.0.0 and destination 255.255.255.255, and find the xid that ties them together.',
            language: 'bash',
            setup: "sudo tcpdump -ni en0 -v 'udp port 67 or udp port 68'",
            hint: 'macOS: sudo ipconfig set en0 DHCP forces a new lease. Linux: sudo nmcli device reapply wlan0 or sudo dhclient -r wlan0 && sudo dhclient wlan0, depending on the distro.',
            solution:
              "# terminal 1\nsudo tcpdump -ni en0 -v 'udp port 67 or udp port 68'\n\n# terminal 2 (macOS)\nsudo ipconfig set en0 DHCP\n# terminal 2 (Linux, NetworkManager)\nsudo nmcli device reapply wlan0",
            explanation:
              'If you already held a valid lease you may see only REQUEST + ACK: the client skipped Discover/Offer and asked for its previous address (INIT-REBOOT). Disconnect from Wi-Fi first to force a full DORA. Every message in one exchange carries the same xid — that is how the client picks its own OFFER out of a segment where everyone hears everything.',
          },
          {
            prompt:
              'Check your own network for rogue DHCP servers: send one DISCOVER and list every server that answers. Then see how Docker hands out container addresses without DHCP.',
            language: 'bash',
            hint: 'nmap ships an NSE script that sends a DISCOVER and prints each OFFER. It needs root because it crafts raw packets.',
            solution:
              "sudo nmap --script broadcast-dhcp-discover\n# | broadcast-dhcp-discover:\n# |   Response 1 of 1:\n# |     Interface: en0\n# |     IP Offered: 192.168.1.53\n# |     Server Identifier: 192.168.1.1\n# |     Router: 192.168.1.1\n# |     Domain Name Server: 192.168.1.1\n\ndocker network inspect bridge --format '{{json .IPAM.Config}}'\n# [{\"Subnet\":\"172.17.0.0/16\",\"Gateway\":\"172.17.0.1\"}]",
            explanation:
              '“Response 1 of 1” is the healthy answer. Two responses with different Server Identifiers mean a second DHCP server is live on your segment — a rogue, or a forgotten one. The Docker output shows the pool Docker allocates from directly; no DISCOVER is ever sent inside a container.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A new VLAN for the warehouse is created. Devices on it get 169.254.x.x addresses. The central DHCP server is up and has a pool configured for the warehouse subnet. What is the most likely missing piece?',
            options: [
              'The warehouse devices need DNS configured first',
              'The router interface for the new VLAN has no DHCP relay (ip helper-address), so the broadcast DISCOVERs never leave the VLAN',
              'The DHCP server needs a static route to 169.254.0.0/16',
              'The lease time is too short',
            ],
            answer: 1,
            explanation:
              'DISCOVER is a broadcast and routers don’t forward broadcasts. Without a relay on the VLAN’s gateway interface, the server never hears the clients, they get no OFFER, and they fall back to link-local addresses. The pool existing on the server doesn’t help if no request arrives with a giaddr pointing to it.',
          },
          {
            question:
              'Your office DHCP server VM crashed on Friday at 18:00 and nobody noticed. Leases are 24 h. When do people start losing network access?',
            options: [
              'Immediately at 18:00',
              'Roughly from Friday 18:00 onwards for new arrivals, but laptops that held a lease keep working until it expires — so for many people, Saturday',
              'Only when someone reboots the core switch',
              'Never — clients keep their address forever once assigned',
            ],
            answer: 1,
            explanation:
              'A held lease stays valid. Clients fail to renew at T1 and T2 and keep using the address until 100% of the lease. Anyone arriving new (or rebooting) after 18:00 gets nothing. DHCP outages are delayed by up to one lease length — which is why they are often blamed on whatever changed on Monday.',
          },
          {
            question:
              'After someone plugged an unknown device into the conference room, several laptops show a gateway of 10.0.0.1 instead of 192.168.1.1 and can’t reach internal services. Which control would have stopped this at the switch?',
            options: [
              'A longer lease time on the real server',
              'DHCP snooping, with only the uplink to the real server trusted, so OFFER/ACK messages from the conference-room port are dropped',
              'A firewall rule on the real DHCP server',
              'Enabling TLS on all internal services',
            ],
            answer: 1,
            explanation:
              'The rogue’s OFFERs never pass the real server, so nothing on it can help. The switch is the only place that sees both. Snooping drops server-type messages from untrusted ports. TLS would protect content but not stop clients from getting the wrong gateway and DNS.',
          },
          {
            question:
              'An attacker on a café network first runs a tool that sends thousands of DHCP DISCOVERs from random MAC addresses, then starts their own DHCP server. Why do the two steps go together?',
            options: [
              'The DISCOVER flood speeds up the attacker’s own server',
              'Draining the real server’s pool means new clients get no OFFER from it, so the rogue server’s OFFER is the only one they receive',
              'The flood resets every existing lease on the network',
              'Without the flood, clients would detect the rogue server through its xid',
            ],
            answer: 1,
            explanation:
              'Starvation removes the competition. Racing the real server works sometimes; when the real server has nothing left to offer, the rogue wins every time. Existing leases are not affected until they come up for renewal — which is why the attacker gets new arrivals first.',
          },
          {
            question:
              'A laptop shows IP 192.168.1.50 with gateway 192.168.1.1, but browsing fails and ping 8.8.8.8 works. ipconfig getpacket shows domain_name_server = 192.168.1.250, a host that no longer exists. What happened?',
            options: [
              'DHCP failed and the laptop self-assigned an address',
              'DHCP worked, but option 6 on the server still points at a decommissioned DNS server',
              'The lease expired',
              'The laptop’s default route is missing',
            ],
            answer: 1,
            explanation:
              'An address in the right subnet, a working gateway and ping-by-IP succeeding all show the lease and routing are fine. Names fail because the DNS server handed out in option 6 is dead. “DHCP works, nothing else does” is usually a wrong option value on the server, not a DHCP failure.',
          },
          {
            question:
              'Your EKS cluster starts leaving new pods in ContainerCreating with “failed to assign an IP address to container”. Nodes have spare CPU and memory. Which DHCP idea is this?',
            options: [
              'A rogue DHCP server in the VPC',
              'Pool exhaustion: the CNI’s IPAM has run out of addresses (subnet or per-node ENI limits), just like an empty DHCP pool',
              'Lease expiry on the nodes',
              'DHCP relay misconfiguration between subnets',
            ],
            answer: 1,
            explanation:
              'Pods don’t use DHCP, but the AWS VPC CNI allocates them real VPC IPs from the subnet via the node’s ENIs. Small subnets or ENI/IP-per-instance limits run out before CPU does. The fix is the same shape as for DHCP: a bigger pool (larger subnets, prefix delegation) or fewer addresses held per node.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
