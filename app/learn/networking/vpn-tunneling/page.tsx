import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { SplitTunnelViz } from '@/components/features/learn/split-tunnel-viz';
import { VpnEncapsulation3D } from '@/components/features/learn/three/vpn-tunneling';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'VPN & Tunneling',
  description:
    'WireGuard internals, IPSec modes, split tunneling, and when a SOCKS proxy beats a VPN.',
};

export default function VpnTunnelingPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 15"
        title="VPN & Tunneling"
        intro="'VPN' gets used for three unrelated things: a corporate network extension, a consumer privacy tool, and a marketing term for a SOCKS proxy with a nicer app. Underneath all three is the same mechanism — encapsulation, one packet wrapped inside another, moving through an encrypted channel. Once you understand that mechanism at the packet level — what WireGuard actually sends, why IPSec has two modes and two protocols, why 'full tunnel' and 'split tunnel' aren't just checkboxes but a real security tradeoff — you can debug a broken VPN, choose the right tool for a job, and stop treating a VPN client as a black box that either works or doesn't."
      />

      <ConceptBlock title="What a VPN actually does — three separate jobs in one product">
        <p>
          A VPN product bundles three logically separate things, and conflating them is the source
          of most VPN confusion:
        </p>
        <p>
          <strong>1. Tunneling</strong> — encapsulating one packet inside another so it can cross a
          network it wasn&apos;t addressed for. Your laptop generates a packet destined for{' '}
          <code>10.20.0.14</code> (a private corporate IP). That packet cannot survive on the public
          internet — routers would drop it, nobody advertises a route to it. So the VPN client wraps
          it inside a new packet addressed to the VPN server&apos;s public IP. The inner packet
          rides inside the outer one until it reaches the VPN gateway, which unwraps it and delivers
          the original packet onto the private network. This is <strong>cryptokey routing</strong>{' '}
          or <strong>encapsulation</strong> — nothing about it requires encryption.
        </p>
        <p>
          <strong>2. Encryption</strong> — the outer packet&apos;s payload (which contains your
          entire original packet) is encrypted so that anyone observing the public internet segment
          sees only ciphertext between your IP and the VPN server&apos;s IP. This is what stops your
          ISP, coffee-shop Wi-Fi operator, or anyone on the path from reading your traffic.
          Tunneling and encryption are independent — GRE tunnels encapsulate without encrypting; a
          VPN adds encryption on top.
        </p>
        <p>
          <strong>3. Network membership</strong> — once your traffic reaches the VPN gateway and
          gets unwrapped, you now have an IP address that&apos;s routable inside that private
          network. You are, topologically, <em>inside the office LAN</em> — able to reach{' '}
          <code>10.20.0.0/16</code> hosts, subject to the office firewall rules, visible to whatever
          monitors internal traffic. This is the part consumer VPNs fake: a consumer VPN puts you on
          the VPN provider&apos;s exit network, not a corporate LAN, so &quot;network
          membership&quot; there just means &quot;your public IP is now theirs.&quot;
        </p>
        <p>
          Keep these three separate in your head. A corporate VPN needs all three. A privacy VPN
          mostly needs #1 and #2 with a trivial #3 (you join a pool of exit IPs). An SSH{' '}
          <code>-D</code> SOCKS proxy gives you #1 and #2 for one application&apos;s traffic, with
          no #3 at all — you never get an IP inside anything. That&apos;s why it&apos;s not &quot;a
          VPN&quot; even though it feels like one.
        </p>
      </ConceptBlock>

      <Predict
        question="You're on hotel Wi-Fi with no VPN running, and psql tries to connect to 10.20.0.14:5432 — your company's database. What happens to the packet?"
        options={[
          'It reaches the database — IP routing gets any packet to its destination eventually',
          'It leaves via the default route, and the first internet router drops it: nobody routes the private 10.0.0.0/8 range',
          'The hotel router forwards it to the nearest 10.x network it knows',
          'The OS refuses to send it because the address is private',
        ]}
        answer={1}
        explanation="Private ranges are only meaningful inside the network that owns them; on the public internet there is no route to 10.20.0.14. Getting there requires wrapping the packet in one addressed to something reachable — that is the whole idea of a tunnel. Try 'No VPN → corp Postgres' in the 3D scene below."
      />

      <ConceptBlock title="Encapsulation: a packet inside a packet">
        <p>
          Take a concrete example: your laptop wants to reach <code>10.20.0.14:5432</code> (a
          Postgres server on the corporate network) while you&apos;re on hotel Wi-Fi.
        </p>
        <p>
          Without a VPN, your laptop has no route to <code>10.20.0.0/16</code> — the OS routing
          table has nothing that matches, so the packet is never sent (or worse, it leaks out your
          default route toward a network that doesn&apos;t own that address space and gets dropped
          somewhere upstream).
        </p>
        <p>
          With the VPN client running, a new route exists: <code>10.20.0.0/16 via tun0</code>. The
          packet destined for <code>10.20.0.14</code> is handed to the <code>tun0</code> virtual
          interface instead of the physical NIC. The VPN client takes that entire packet — IP
          header, TCP header, payload, everything — and treats it as opaque bytes. It encrypts those
          bytes, then wraps them in a brand-new outer packet:
        </p>
        <p>
          <strong>Outer IP header</strong>: source = your real public IP, destination = the VPN
          server&apos;s public IP.
          <br />
          <strong>Outer UDP header</strong> (WireGuard) or <strong>ESP header</strong> (IPSec):
          identifies this as VPN traffic and which security association it belongs to.
          <br />
          <strong>Encrypted payload</strong>: your entire original packet, ciphertext.
        </p>
        <p>
          This outer packet travels the public internet completely normally — any router along the
          way can route it, because it&apos;s addressed to a real, reachable public IP. Middleboxes,
          NATs, and your hotel&apos;s firewall see nothing but UDP traffic to a single IP:port; the
          original destination (<code>10.20.0.14</code>) is invisible to them, encrypted inside the
          payload. When the outer packet reaches the VPN server, it decrypts the payload, recovers
          your original packet unchanged, and forwards it onto the corporate LAN as if it originated
          there. The return trip reverses the same wrapping.
        </p>
        <p>
          This is exactly the same idea as SSH port forwarding — a payload riding inside another
          protocol&apos;s connection — but generalized to <em>every IP packet</em>, not just one TCP
          stream. A VPN operates at layer 3; SSH forwarding operates per-connection at layer 4.
        </p>
      </ConceptBlock>

      <Predict
        question="The VPN is up (split tunnel, 10.20.0.0/16 via tun0) and psql connects to 10.20.0.14:5432. What can the hotel Wi-Fi operator see on the wire?"
        options={[
          'Your IP → 10.20.0.14:5432, with the payload encrypted',
          `UDP from your IP to the VPN gateway's public IP — the 10.20.0.14 destination is inside the ciphertext`,
          'Nothing at all — VPN traffic is invisible to the network',
          'The SQL queries, because Postgres traffic is not TLS by default',
        ]}
        answer={1}
        explanation="Tunnel-mode encryption covers the whole original packet, header included, so only the outer header is readable: who you are and which VPN server you talk to — not where you are going inside. Send the packet below and read the label as it passes the hotel Wi-Fi node: outer header in the clear, inner packet encrypted."
      >
        <VpnEncapsulation3D />
      </Predict>

      <ConceptBlock title="WireGuard — the modern default">
        <p>
          WireGuard is the protocol you should reach for by default in 2026 unless something forces
          you elsewhere. Its entire design philosophy is <strong>radical simplicity</strong>: the
          reference implementation is under 4,000 lines of code (IPSec implementations run into the
          hundreds of thousands), it has exactly one cipher suite with no negotiation, and its
          entire configuration is a public key, a private key, an endpoint, and a list of allowed
          IPs.
        </p>
        <p>
          <strong>Cryptokey routing</strong> is WireGuard&apos;s core idea, and it replaces the
          usual &quot;authenticate, then set up routing separately&quot; model entirely. Each
          peer&apos;s config maps a public key to a set of <code>AllowedIPs</code>:
        </p>
        <p>
          <code>[Peer]</code>
          <br />
          <code>PublicKey = HIitEnXXX...=</code>
          <br />
          <code>AllowedIPs = 10.20.0.0/16</code>
          <br />
          <code>Endpoint = vpn.example.com:51820</code>
        </p>
        <p>
          <code>AllowedIPs</code> does two jobs simultaneously: it&apos;s the routing table entry
          (packets destined for <code>10.20.0.0/16</code> get encrypted to this peer) <em>and</em>{' '}
          the access-control rule (an incoming decrypted packet claiming a source in that range is
          accepted only from this peer&apos;s key — anything else is dropped, which prevents
          source-IP spoofing between peers). One field, two enforcement points. There is no separate
          ACL or firewall config to keep in sync — this is what makes WireGuard configs so short and
          hard to misconfigure compared to IPSec.
        </p>
        <p>
          The handshake uses the <strong>Noise Protocol Framework</strong> (specifically{' '}
          <code>Noise_IK</code>), completing key exchange and mutual authentication in{' '}
          <strong>one round trip</strong>. Both sides already know each other&apos;s static public
          keys out-of-band (exchanged when the tunnel was configured — this is the WireGuard
          equivalent of SSH&apos;s <code>known_hosts</code>, except symmetric: both directions are
          pre-authenticated before the handshake even starts). Curve25519 for key exchange,
          ChaCha20-Poly1305 for authenticated encryption, BLAKE2s for hashing — one modern cipher
          suite, not negotiated, not downgradable.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="WireGuard handshake (Noise_IK, 1-RTT)"
        leftActor="Initiator"
        rightActor="Responder"
        steps={[
          {
            from: 'left',
            label: 'Handshake Initiation message',
            detail:
              "Initiator generates an ephemeral Curve25519 keypair, encrypts its static public key and a timestamp using a key derived from its own static private key + the responder's known static public key, and sends it all in one UDP datagram. This authenticates the initiator to the responder immediately — no separate auth step.",
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Handshake Response message',
            detail:
              "Responder generates its own ephemeral keypair, derives the shared secret from both ephemeral and static keys (a triple Diffie-Hellman), and replies. After this message, both sides have derived identical symmetric session keys via the Noise protocol's key derivation — the tunnel is live.",
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Encrypted transport data begins',
            detail:
              'Every subsequent packet is encrypted with ChaCha20-Poly1305 using the derived session key, tagged with a sequence number for replay protection. No further handshake needed unless the session key rotates.',
          },
          {
            from: 'right',
            label: 'Cookie reply (only under load, not shown by default)',
            detail:
              "If the responder is under DoS load, it can reply with a stateless cookie instead of doing the expensive handshake computation — forcing the initiator to prove it can receive traffic at its claimed source IP before the responder spends CPU on a full handshake. This is WireGuard's DoS mitigation.",
          },
          {
            from: 'left',
            label: 'Session rekey (every 2 minutes or 2^60 messages)',
            detail:
              'WireGuard automatically re-runs the full handshake periodically for forward secrecy — a compromised session key only exposes a couple minutes of traffic, never the static private keys.',
            tone: 'accent',
          },
        ]}
      />

      <HeaderDiagram
        title="WireGuard transport data packet (UDP payload)"
        totalBytes="16 + N bytes"
        note="This entire structure rides inside a normal outer UDP packet — source/destination UDP ports are the WireGuard listen ports, invisible protocol-wise to any middlebox. There is no protocol version field, no algorithm negotiation, no options — this is deliberate: fewer fields means a smaller attack surface and nothing to misconfigure."
        rows={[
          [
            {
              name: 'Type',
              bits: 8,
              description:
                'Message type — 0x04 for transport data. Fixed values for handshake init (0x01), response (0x02), and cookie reply (0x03).',
              tone: 'accent',
            },
            { name: 'Reserved', bits: 24, description: 'Zeroed, reserved for future use.' },
          ],
          [
            {
              name: 'Receiver Index',
              bits: 32,
              description:
                'A random session identifier the receiver chose during the handshake — lets the receiver look up which session/peer this packet belongs to in O(1) without any expensive lookup by IP.',
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'Counter (low 32 bits)',
              bits: 32,
              description:
                'Part of a 64-bit monotonic nonce/sequence number. Used both as the ChaCha20-Poly1305 nonce and for replay-attack rejection — the receiver tracks a sliding window of accepted counters.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Counter (high 32 bits)',
              bits: 32,
              description: 'Upper half of the 64-bit counter.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Encrypted Packet + 16-byte Poly1305 tag',
              bits: 32,
              description:
                'Your entire original IP packet (the one destined for 10.20.0.14), encrypted with ChaCha20 and authenticated with a Poly1305 tag appended at the end. This is the payload the receiver decrypts to recover your packet unchanged.',
              tone: 'highlight',
            },
          ],
        ]}
      />

      <ConceptBlock title="IPSec — the enterprise standard, and why it's more complicated">
        <p>
          IPSec predates WireGuard by two decades and is built as a <em>framework</em>, not a single
          protocol — it negotiates algorithms, supports two very different packet modes, and splits
          key exchange into its own separate protocol. This flexibility is why IPSec still runs most
          enterprise site-to-site VPNs and why it&apos;s much harder to configure correctly.
        </p>
        <p>
          <strong>Two modes, and they answer different questions:</strong>
        </p>
        <p>
          <strong>Transport mode</strong> encrypts only the payload of the original IP packet — the
          original IP header stays intact and in front. Used for host-to-host protection where both
          endpoints are the real source and destination (e.g., securing traffic between two servers
          that already know each other&apos;s real IPs).
        </p>
        <p>
          <strong>Tunnel mode</strong> encrypts the <em>entire original packet</em>, header
          included, and wraps it in a new outer IP header — this is real encapsulation, the same
          idea as the WireGuard example above. This is what site-to-site and remote-access VPNs use:
          your laptop&apos;s real IP and the corporate destination IP are both hidden inside the
          encrypted inner packet; only the two VPN gateways&apos; IPs are visible on the wire.
        </p>
        <p>
          <strong>
            Two protocols, and they answer a different question — integrity or confidentiality?
          </strong>
        </p>
        <p>
          <strong>AH (Authentication Header, protocol 51)</strong> authenticates the packet — proves
          it wasn&apos;t tampered with and really came from who it claims — but does <em>not</em>{' '}
          encrypt it. Rarely used today; it doesn&apos;t survive NAT (it authenticates the IP header
          itself, and NAT rewrites that header, breaking the signature) and provides no
          confidentiality anyway.
        </p>
        <p>
          <strong>ESP (Encapsulating Security Payload, protocol 50)</strong> encrypts <em>and</em>{' '}
          authenticates. This is what essentially every real IPSec deployment uses. NAT traversal
          for ESP requires an extra trick — <strong>NAT-T</strong> — wrapping ESP inside UDP port
          4500 so NAT devices have a port to rewrite, since ESP has no port numbers of its own.
        </p>
        <p>
          <strong>IKEv2 (Internet Key Exchange)</strong> is the separate protocol that negotiates
          everything before ESP starts moving data — which cipher, which hash, which Diffie-Hellman
          group, and performs mutual authentication (certificates, PSK, or EAP). This negotiation is
          IPSec&apos;s biggest practical liability: two devices from different vendors need
          compatible cipher suites configured identically on both ends, and a mismatch fails with an
          error that rarely tells you which parameter disagreed.
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="ESP packet in tunnel mode"
        totalBytes="variable"
        note="Compare this to the WireGuard packet above: IPSec needs an SPI lookup table, a separate sequence field, explicit padding to align to the cipher's block size, and a next-header field to record what was inside — machinery WireGuard's single fixed cipher suite doesn't need at all."
        rows={[
          [
            {
              name: 'New outer IP header',
              bits: 32,
              description:
                "Source = local VPN gateway public IP, destination = remote VPN gateway public IP. Added by tunnel mode — this is what hides the original packet's real source/destination.",
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'SPI',
              bits: 32,
              description:
                'Security Parameter Index — a 32-bit value identifying which negotiated security association (cipher, keys, mode) this packet uses. The receiving gateway looks this up to know how to decrypt.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Sequence Number',
              bits: 32,
              description:
                "Monotonically increasing counter for anti-replay protection, same purpose as WireGuard's counter field.",
            },
          ],
          [
            {
              name: 'Encrypted: original IP header + original payload + padding + next-header',
              bits: 32,
              description:
                "The entire original packet (in tunnel mode), padded to the cipher's block size, plus a field recording what protocol was encrypted (so the receiver knows how to parse it after decrypting).",
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'ICV (Integrity Check Value)',
              bits: 32,
              description:
                "Authentication tag (e.g. HMAC-SHA256 truncated, or an AEAD tag for AES-GCM) covering the ESP header and encrypted payload — proves integrity and authenticity, same role as WireGuard's Poly1305 tag.",
              tone: 'accent',
            },
          ],
        ]}
      />

      <CompareTable
        caption="WireGuard vs IPSec (IKEv2)"
        columns={['Property', 'WireGuard', 'IPSec (IKEv2/ESP)']}
        rows={[
          ['Codebase size', '~4,000 lines', '~400,000+ lines across a full stack'],
          [
            'Cipher agility',
            'None — one fixed modern suite',
            'Negotiated — flexible, also a downgrade risk',
          ],
          [
            'Handshake',
            '1-RTT (Noise_IK)',
            '2 exchanges (IKE_SA_INIT + IKE_AUTH), more round trips',
          ],
          [
            'Config surface',
            'Public key + AllowedIPs + endpoint',
            'Cipher suites, DH groups, lifetimes, proposals — many knobs',
          ],
          [
            'State on idle',
            'Nearly stateless — reconnects instantly on network change',
            'Stateful SA — mobility requires MOBIKE extension',
          ],
          ['NAT traversal', "Trivial — it's just UDP", 'Needs NAT-T (ESP-in-UDP on port 4500)'],
          [
            'Kernel support',
            'Mainline Linux kernel since 5.6',
            'Native via ipsec/strongSwan, mature but heavier',
          ],
          [
            'Best fit',
            'New deployments, roaming clients, simplicity',
            'Multi-vendor site-to-site, compliance mandates requiring FIPS-validated suites',
          ],
        ]}
      />

      <ConceptBlock title="Split tunneling vs full tunneling — a security tradeoff, not a checkbox">
        <p>
          Once a tunnel exists, the client still needs a routing decision for <em>every</em>{' '}
          outbound packet: does this go through the tunnel, or out the normal internet connection?
          That decision is controlled by which CIDR ranges get added to the routing table pointing
          at the tunnel interface.
        </p>
        <p>
          <strong>Full tunnel</strong> routes everything — <code>0.0.0.0/0</code> — through the VPN.
          Your default route itself is replaced. Every DNS query, every HTTPS request, every packet
          leaves via the VPN gateway, even requests to services that have nothing to do with the
          corporate network. This is what most corporate security teams mandate: it lets them apply
          firewall policy, DLP (data loss prevention) scanning, and content filtering to{' '}
          <em>all</em> traffic from a managed device, not just traffic to corporate resources. The
          cost is real: every request to a public site now takes an extra round trip to the VPN
          gateway and back, and the company&apos;s network absorbs the bandwidth and appears in your
          ISP logs (and potentially in the destination site&apos;s logs) as the source.
        </p>
        <p>
          <strong>Split tunnel</strong> only routes specific corporate CIDR ranges through the VPN —
          the rest of your traffic uses your normal default route untouched. Faster, cheaper, and it
          doesn&apos;t route your Netflix traffic through a corporate proxy. The security cost is
          what gets debated in every &quot;should we allow split tunneling&quot; meeting: if your
          laptop is compromised, an attacker can now use the live corporate VPN session while{' '}
          <em>also</em> reaching the open internet directly — no corporate egress monitoring will
          see that exfiltration traffic, because it never touches the corporate network at all. This
          is a textbook pivot path in real incident reports.
        </p>
      </ConceptBlock>

      <SplitTunnelViz />

      <ConceptBlock title="When a SOCKS proxy beats a VPN">
        <p>
          A full VPN client is heavyweight: it needs a kernel driver or TUN interface, admin/root
          privileges to install, and it reroutes <em>all</em> of your traffic (or a curated CIDR
          list) at the OS level. Often you don&apos;t need any of that — you need one application to
          reach one private network, right now, without installing anything system-wide.
        </p>
        <p>
          <code>ssh -D 1080 bastion.example.com</code> opens a SOCKS5 proxy on{' '}
          <code>localhost:1080</code>. Point your browser, <code>psql</code>, or{' '}
          <code>curl --socks5</code> at it, and that single application&apos;s traffic tunnels
          through the SSH connection — encrypted, exiting from the bastion. No admin rights, no TUN
          driver, no system-wide routing change, and it&apos;s gone the moment you close the SSH
          session. Use it for: reaching one internal admin panel from an unmanaged laptop, debugging
          a service only reachable from a bastion, or giving a contractor scoped, application-level
          access without handing them a full VPN profile that reaches everything on the network.
        </p>
        <p>
          The tradeoff runs the other way too. A SOCKS proxy only tunnels traffic from applications
          explicitly configured to use it — DNS lookups, ICMP, and any app that doesn&apos;t support
          SOCKS5 still go out your normal connection (a DNS leak, unless you also force DNS through
          the proxy). It provides no &quot;network membership&quot; — you can reach hosts, but
          you&apos;re not defended by the corporate firewall or included in internal-only
          broadcast/multicast traffic. And it&apos;s inherently single-user, single-session — nobody
          is running a SOCKS proxy as permanent infrastructure for a whole team. Reach for a real
          VPN when you need system-wide routing, always-on connectivity, or to onboard many users
          under one policy. Reach for a SOCKS tunnel when you need scoped, temporary, single-app
          access and already have SSH.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Full VPN vs SSH SOCKS5 proxy"
        columns={['Property', 'Full VPN (WireGuard/IPSec)', 'SSH SOCKS5 (-D)']}
        rows={[
          [
            'Scope',
            'Entire OS routing table (or chosen CIDRs)',
            'Only apps explicitly configured to use the proxy',
          ],
          [
            'Setup',
            'Install client, kernel driver/TUN, admin rights',
            'One SSH command, no install',
          ],
          [
            'DNS handling',
            'Usually tunneled automatically',
            'Leaks by default unless proxy-DNS is configured',
          ],
          ['Persistence', 'Always-on background service', 'Lives only as long as the SSH session'],
          [
            'Best for',
            'Whole-device policy, many users, always-on access',
            'One-off, single-app, single-user access',
          ],
          [
            'Non-TCP traffic (ICMP, UDP apps)',
            'Fully supported',
            'Not supported — SOCKS5 is TCP (and limited UDP) only',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'A VPN bundles three separable jobs: tunneling (encapsulation across networks), encryption (confidentiality on the public segment), and network membership (an IP inside the private network with its policies).',
          'Encapsulation wraps your entire original packet — header and all — inside a new outer packet addressed to the VPN gateway. Middleboxes on the path see only the outer packet; the real destination is encrypted inside.',
          "WireGuard uses cryptokey routing: AllowedIPs is simultaneously the route and the access-control rule, tied to a peer's public key. One field, no separate firewall to keep in sync.",
          "WireGuard's handshake (Noise_IK) completes mutual authentication in 1 round trip using a fixed, non-negotiated modern cipher suite — this is why it's both fast and hard to misconfigure.",
          'IPSec has two modes (transport: payload only; tunnel: whole packet, for real VPNs) and two protocols (AH: integrity only, rarely used; ESP: encryption + integrity, the real workhorse). IKEv2 negotiates the cipher suite before ESP starts.',
          'Full tunnel routes everything through the VPN — easy to monitor and enforce policy, costs latency and bandwidth on unrelated traffic. Split tunnel only routes corporate CIDRs — faster, but a compromised device can pivot to the open internet invisibly while holding a live corporate session.',
          'An SSH SOCKS5 proxy (-D) gives scoped, single-application, zero-install tunneling with no persistent infrastructure — the right tool for temporary or single-user access, not a VPN replacement for whole-device policy.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Your laptop has no VPN connected and tries to reach 10.20.0.14 (a private corporate IP). What actually happens?',
            options: [
              'The packet is routed over the public internet and dropped by the corporate firewall',
              'The OS has no route matching 10.20.0.0/16, so the packet cannot be sent that way at all — there is nothing to encapsulate it',
              'The packet is sent using NAT and reaches the destination slowly',
            ],
            answer: 1,
            explanation:
              'Private IP ranges are not routable on the public internet — no router anywhere advertises a path to them. Without a VPN client adding a route through a tun/tap interface, the OS routing table simply has no match, and the packet is never sent toward that destination.',
          },
          {
            question:
              'In WireGuard, what does the AllowedIPs field on a peer configuration actually control?',
            options: [
              'Only which source IPs are permitted to initiate the handshake',
              "Only which destination CIDR ranges get routed through this peer's tunnel",
              'Both: it is the routing table entry for the given peer AND the access-control check on decrypted incoming packets from that peer',
            ],
            answer: 2,
            explanation:
              "AllowedIPs is WireGuard's cryptokey routing — a single field doing two jobs. Outbound, it tells the client which peer to encrypt traffic for that CIDR to. Inbound, any decrypted packet claiming a source IP outside that peer's AllowedIPs is dropped, preventing one peer from spoofing another's address space.",
          },
          {
            question:
              'Why is ESP (Encapsulating Security Payload) used in almost all real IPSec deployments while AH (Authentication Header) is rarely seen?',
            options: [
              'AH is a newer, unproven protocol that most vendors have not implemented',
              'AH provides integrity but no encryption, and it authenticates the IP header itself — which breaks the moment a NAT device rewrites that header',
              'ESP is faster because it uses no cryptography at all',
            ],
            answer: 1,
            explanation:
              "AH signs the outer IP header along with the payload, so any NAT rewriting the header invalidates the signature — it fails on the vast majority of real-world paths that cross a NAT. It also provides no confidentiality. ESP encrypts and authenticates the payload without covering the mutable outer header (or wraps in NAT-T/UDP 4500 in tunnel mode), so it survives NAT and gives you confidentiality — which is why it's the protocol every real deployment uses.",
          },
          {
            question:
              'A company mandates full-tunnel VPN for all remote employees. What is the direct tradeoff they are accepting?',
            options: [
              'Employees can no longer access any public internet sites while connected',
              'All traffic — including unrelated public internet traffic — gets extra latency and routes through (and is visible to) the corporate network, in exchange for being able to monitor and filter all of it',
              'The VPN becomes vulnerable to a downgrade attack',
            ],
            answer: 1,
            explanation:
              'Full tunneling replaces the default route (0.0.0.0/0) so every packet, corporate or not, goes through the VPN gateway first. This buys uniform security policy enforcement (DLP, content filtering, monitoring) on all traffic from a managed device, at the cost of added latency and bandwidth for traffic that has nothing to do with the company network.',
          },
          {
            question:
              'What is the main security risk that split tunneling introduces, compared to full tunneling?',
            options: [
              'Split tunneling uses weaker encryption on the corporate-bound traffic',
              'A compromised device can simultaneously hold an active session into the corporate network while reaching the open internet directly, with no corporate egress monitoring seeing that traffic',
              "Split tunneling exposes the corporate VPN's private keys to the local network",
            ],
            answer: 1,
            explanation:
              'With split tunneling, only corporate CIDRs go through the tunnel; everything else exits via the normal internet connection, invisible to corporate network monitoring. If the device is compromised, an attacker can pivot data from the corporate network out through the unmonitored direct internet path — while the VPN session itself looks completely normal.',
          },
          {
            question:
              'You need a contractor to reach exactly one internal admin dashboard for a single afternoon, from their own unmanaged laptop, with no software installed beyond what they already have. What is the best tool?',
            options: [
              'Issue them a full WireGuard client profile with AllowedIPs scoped to the whole corporate CIDR',
              'ssh -D <port> to a bastion they have access to, and have them point only their browser at the resulting SOCKS5 proxy',
              'Set up a site-to-site IPSec tunnel between their laptop and the office network',
            ],
            answer: 1,
            explanation:
              "An SSH dynamic forward (-D) needs no install beyond SSH itself, requires no admin/root privileges, tunnels only the one application pointed at it, and disappears the moment the SSH session ends — exactly the scoped, temporary, single-app access this scenario calls for. A full VPN profile would grant far more network reach than the task needs, and a site-to-site IPSec tunnel is built for permanent network-to-network links, not one afternoon of one person's browser traffic.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
