import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'NAT & Firewalls',
  description:
    'How private networks reach the internet: address translation, connection tracking, and the rules that drop your packets.',
};

export default function NatFirewallsPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 08"
        title="NAT & Firewalls"
        intro="Your laptop is 192.168.1.7. Four billion other devices are also 192.168.1.7. Yet all of them browse the same internet — because a box at the edge of every network quietly rewrites addresses on every packet. That box, and the rules deciding which packets live or die, shape how everything you deploy is reachable."
      />

      <ConceptBlock title="The problem NAT solves">
        <p>
          IPv4 has ~4.3 billion addresses and ran out years ago. The workaround from the IP lesson:
          private ranges (<code>10.0.0.0/8</code>, <code>172.16.0.0/12</code>,{' '}
          <code>192.168.0.0/16</code>) are free for anyone to reuse internally — but they are{' '}
          <strong>not routable on the internet</strong>. No backbone router will carry a packet
          toward <code>192.168.1.7</code>. So your router performs{' '}
          <strong>Network Address Translation</strong>: as each outbound packet leaves, it swaps the
          private source address for the router&apos;s single public one. A whole office shares one
          public IP.
        </p>
        <p>
          The subtle part is the reply. If three laptops all talk to the same server from the same
          public IP, how does the router know which reply belongs to whom? It rewrites the{' '}
          <strong>source port too</strong> (this is NAPT — port address translation) and remembers
          every mapping in a <strong>connection tracking table</strong>. That table <em>is</em> NAT:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="One HTTPS request through NAT"
        leftActor="Laptop 192.168.1.7"
        rightActor="Server 93.184.216.34"
        autoPlayMs={1900}
        steps={[
          {
            from: 'left',
            label: 'src 192.168.1.7:51234 → dst :443',
            detail:
              'The laptop sends a packet from its private IP with an ephemeral source port. As-is, the server could never reply — 192.168.1.7 means nothing on the internet.',
          },
          {
            from: 'left',
            label: 'NAT rewrite: src 203.0.113.5:61001',
            detail:
              'The router replaces source IP and port with its own public IP and a port it picked, and records the mapping: (192.168.1.7:51234 ↔ 203.0.113.5:61001 ↔ server:443). This row in the conntrack table is the whole trick.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Reply → dst 203.0.113.5:61001',
            detail:
              "The server answers to the only address it ever saw: the router's public IP and the translated port. The server has no idea the laptop exists.",
          },
          {
            from: 'right',
            label: 'NAT reverse: dst 192.168.1.7:51234',
            detail:
              "The router looks up port 61001 in its table, rewrites the destination back to the laptop's private address/port, and forwards it inside. Both ends think they're talking directly.",
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Unsolicited SYN → dropped',
            detail:
              'Later, someone on the internet sends a fresh packet to 203.0.113.5:8000. No table entry matches — the router has nowhere to send it and drops it. NAT only permits conversations that started from inside.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="Consequence: inbound is broken by default">
        <p>
          That last dropped packet is the defining consequence of NAT. Mappings are created{' '}
          <strong>only by outbound traffic</strong>, so nothing on the internet can initiate a
          connection to a NATed machine. Run <code>pnpm dev</code> and your phone on 4G cannot reach
          it — not because of a firewall setting on your laptop, but because no conntrack entry
          exists. The workarounds define whole categories of tooling:{' '}
          <strong>port forwarding</strong> (a manual, permanent table entry: &quot;public :8080 →
          192.168.1.7:3000&quot;), <strong>tunnels</strong> like ngrok or Cloudflare Tunnel (your
          machine dials <em>out</em> to a public relay, and inbound traffic rides back down that
          outbound connection), and <strong>STUN/TURN</strong> for WebRTC — video calls between two
          NATed peers need a public server just to discover their mapped addresses and punch holes.
          Mobile carriers add <strong>CGNAT</strong> — your whole neighborhood behind one public IP
          — which is why rate-limiting or banning by IP hits innocent users.
        </p>
        <p>
          You&apos;ve met this in Docker already: <code>-p 8000:8000</code> is literally a NAT rule
          (DNAT) from a host port to a container&apos;s private IP. Same mechanism, smaller scale.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Firewalls: rules about which packets live">
        <p>
          NAT drops inbound packets as a side effect; a <strong>firewall</strong> does it on
          purpose. A firewall is a rule engine evaluated per packet — match on source/destination
          IP, port, protocol → <code>ACCEPT</code> or <code>DROP</code>. The crucial dimension is
          state. A <strong>stateless</strong> filter judges each packet alone, so to allow web
          browsing you&apos;d have to allow all inbound &quot;reply-looking&quot; traffic — crude
          and leaky. A <strong>stateful</strong> firewall reuses the same conntrack machinery as
          NAT: one rule — <em>allow packets belonging to established connections</em> — plus a short
          list of allowed inbound ports. That&apos;s the standard posture everywhere:{' '}
          <strong>outbound open, inbound default-deny</strong> with explicit exceptions (22, 80,
          443).
        </p>
        <p>
          On Linux this is <code>iptables</code>/<code>nftables</code> (with <code>ufw</code> as the
          friendly wrapper). In the cloud, <strong>security groups</strong> are the same idea as a
          managed service — stateful, default-deny inbound — evaluated before packets ever reach
          your instance.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Connection refused vs timeout"
        columns={['Symptom', 'What happened on the wire', 'Likely cause']}
        rows={[
          [
            'Connection refused (instant)',
            'The SYN reached the machine; the OS answered RST — nothing listens on that port',
            'App not running, or bound to the wrong port/interface (127.0.0.1 vs 0.0.0.0)',
          ],
          [
            'Timeout (hangs ~30–120s)',
            'The SYN was silently dropped — no answer at all ever came back',
            'Firewall/security group DROP rule, or NAT with no mapping/forwarding',
          ],
          [
            'Works locally, dead remotely',
            'Loopback traffic never crosses the NAT/firewall boundary',
            'Service bound to 127.0.0.1, or inbound port not opened/forwarded',
          ],
        ]}
      />

      <ConceptBlock title="Reading the symptoms like an engineer">
        <p>
          That table is one of the highest-value debugging heuristics in backend work.{' '}
          <strong>Refused = something answered</strong> (you reached the host; the port is closed).{' '}
          <strong>Timeout = something ate the packet</strong> (firewall or routing — the host may be
          fine). So when a new EC2 instance won&apos;t serve your API: instant refusal means
          gunicorn isn&apos;t up or is bound to <code>127.0.0.1</code>; a hang means the security
          group hasn&apos;t opened the port. Test the two layers independently:{' '}
          <code>curl localhost:8000</code> on the box (is the app up?), then{' '}
          <code>nc -zv host 8000</code> from outside (does the path allow it?).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Idle timeouts: the silent connection killer">
        <p>
          Conntrack tables and firewalls can&apos;t keep state forever, so{' '}
          <strong>idle entries expire</strong> — often after 5–15 minutes, and cloud load balancers
          default to ~1 minute. The classic production bug: a connection pool holds a database
          connection idle for ten minutes, a NAT/firewall between app and DB silently drops the
          entry, and the next query dies with <code>connection reset by peer</code> — but only
          sometimes, only after quiet periods. The fixes are always the same:{' '}
          <strong>TCP keepalives</strong> (periodic empty probes that refresh the state entry) or
          pool settings that recycle connections before the timeout (e.g. Django&apos;s{' '}
          <code>CONN_MAX_AGE</code>, SQLAlchemy&apos;s <code>pool_recycle</code>). When you see
          &quot;works under load, breaks after lunch break,&quot; think expiring state.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          "NAT rewrites private source IP:port to the router's public IP:port and remembers each mapping in a connection-tracking table. Replies are translated back via that table.",
          'Mappings are only created outbound — unsolicited inbound packets have no entry and are dropped. Port forwarding, ngrok-style tunnels and STUN/TURN all exist to work around this.',
          'Firewalls are per-packet rule engines; stateful ones allow established flows and default-deny new inbound. Cloud security groups are managed stateful firewalls.',
          'Connection refused = reached the host, port closed (RST came back). Timeout = packet silently dropped (firewall/NAT). This distinction localizes half of all connectivity bugs.',
          'NAT/firewall state expires when idle — long-lived pooled connections need TCP keepalives or recycling, or they die mysteriously after quiet periods.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You deploy Django on a fresh cloud VM. curl localhost:8000 on the VM works, but curl from your laptop hangs for a minute and times out. Most likely cause?',
            options: [
              'Gunicorn crashed after the local test',
              'The security group / firewall is silently dropping inbound packets on port 8000',
              "The VM's private IP conflicts with your home network",
            ],
            answer: 1,
            explanation:
              'A timeout means the SYN got no answer at all — the signature of a DROP rule. If the port were merely closed you\'d get an instant "connection refused"; if the app were down, localhost would fail too.',
          },
          {
            question:
              'Instead of hanging, your laptop gets "connection refused" instantly. What does that tell you?',
            options: [
              "The packet reached the VM and the OS replied RST — nothing is listening on that port (or it's bound to 127.0.0.1)",
              'The firewall rejected the packet',
              'DNS resolved to the wrong server',
            ],
            answer: 0,
            explanation:
              'Refusal is an active answer — the network path is fine. Check that the app is running and bound to 0.0.0.0 rather than loopback. Refused = host answered; timeout = something dropped it.',
          },
          {
            question:
              'Two friends on home Wi-Fi networks try a direct peer-to-peer video call. Neither can connect to the other, yet both browse the web fine. Why?',
            options: [
              'Home ISPs block UDP entirely',
              "Both are behind NAT: each peer's connection attempt is an unsolicited inbound packet at the other's router, with no conntrack entry to match",
              'Video traffic requires IPv6, which home routers lack',
            ],
            answer: 1,
            explanation:
              "NAT mappings only exist for outbound-initiated flows. Each caller's SYN arrives at the other router unrequested and is dropped. WebRTC solves this with STUN (discover your public mapping) and coordinated hole-punching — or relays via TURN when that fails.",
          },
          {
            question:
              'docker run -p 8000:8000 makes a container reachable from outside the host. Which mechanism is Docker using?',
            options: [
              'It assigns the container a public IP address from your ISP',
              "A NAT (DNAT) rule that rewrites packets arriving at host port 8000 to the container's private bridge IP",
              "It proxies through Docker Hub's servers",
            ],
            answer: 1,
            explanation:
              'Containers live on a private bridge network (e.g. 172.17.0.0/16). Publishing a port installs a destination-NAT rule on the host — the same address-translation machinery as your home router, one scale smaller.',
          },
          {
            question:
              'Your app\'s pooled database connections work fine during busy hours, but the first query after a quiet 15-minute stretch fails with "connection reset by peer". Best explanation?',
            options: [
              'The database restarts itself every 15 minutes',
              'A NAT/firewall between app and DB expired its idle conntrack entry, so the long-lived connection silently died',
              'The connection pool is too small for peak traffic',
            ],
            answer: 1,
            explanation:
              'Stateful middleboxes drop idle entries after minutes. The pool still holds a socket that no longer maps to anything. Fix with TCP keepalives or by recycling pooled connections below the timeout (CONN_MAX_AGE, pool_recycle).',
          },
          {
            question:
              'You rate-limit by client IP: 100 requests/hour. Users in one city report being blocked without ever using your app heavily. What NAT reality did the design miss?',
            options: [
              "Carrier-grade NAT puts thousands of customers behind one public IP, so their combined traffic exhausts one IP's quota",
              'Mobile IPs change too fast to count requests',
              'Rate limiting only works over HTTP/2',
            ],
            answer: 0,
            explanation:
              'Under CGNAT an IP identifies a crowd, not a person. IP-based limits and bans punish everyone sharing the address — use API keys, user accounts, or token buckets keyed on something finer than IP.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
