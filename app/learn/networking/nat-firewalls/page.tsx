import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { FirewallSim } from '@/components/features/learn/firewall-sim';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { NatTypeExplorer } from '@/components/features/learn/nat-type-explorer';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { NatTable3D } from '@/components/features/learn/three/nat-firewalls';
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
        section="Networking · 09"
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

      <Predict
        question="Laptops 192.168.1.7 and 192.168.1.9 sit behind one router with a single public IP. Both happen to pick source port 51234 to reach the same server on :443. The server's replies come back to the router. How does each reply reach the right laptop?"
        options={[
          'It can’t — the second connection fails because the port is already taken',
          'The router gives each connection its own public source port and looks the reply’s destination port up in its translation table',
          'The server includes the laptop’s private IP in the reply, and the router reads it',
          'The router broadcasts each reply to every device on the LAN and the wrong one ignores it',
        ]}
        answer={1}
        explanation="NAPT rewrites the source port too (51234 → 61001 for one, 61002 for the other) and records each mapping. The server only ever sees the router's public IP and those ports. In the scene, send from A and then from B and watch two different rows appear. Then go idle and see what happens to a reply when its row is gone."
      >
        <NatTable3D />
      </Predict>

      <ConceptBlock title="The four NAT types — why they matter for P2P">
        <p>
          Not all NATs behave the same when creating port mappings. This is the taxonomy that
          determines whether two NATed peers can connect directly — and why WebRTC needs STUN, TURN,
          and ICE instead of just &quot;try connecting&quot;:
        </p>
        <p>
          <strong>Full cone NAT:</strong> the router maps an internal address (IP:port) to one
          external address (IP:port). <em>Any</em> external host can send packets to that external
          port and they will reach the internal machine. Rare in modern routers, but the easiest for
          P2P — once you know the external port, anyone can reach you.
        </p>
        <p>
          <strong>Restricted cone NAT:</strong> same one-to-one external mapping, but only hosts
          that the internal machine has <em>already sent a packet to</em> can reply. If A contacts
          B&apos;s IP at any port, B can then send back from any port. Used in most home routers.
          P2P works if both sides initiate contact before exchanging candidates.
        </p>
        <p>
          <strong>Port-restricted cone NAT:</strong> like restricted cone but the filter is stricter
          — only the exact IP:port that the internal machine contacted can reply. A sent to B at
          port 5000; only B:5000 can reply. Most home routers today. ICE hole-punching still works
          here: both sides simultaneously send a UDP packet to each other&apos;s STUN-discovered
          address, which creates the mapping on both routers.
        </p>
        <p>
          <strong>Symmetric NAT:</strong> the external port mapping is created{' '}
          <em>per destination</em>. A talk to STUN server gets port 49152. A talks to peer B gets
          port 49153 — a different port, unknown to B. STUN cannot help because the discovered port
          is wrong for B. Only TURN works. This is common on enterprise networks and 4G/5G carrier
          NAT. The ~8–15% TURN fallback rate in production WebRTC traces almost entirely to
          symmetric NAT.
        </p>
      </ConceptBlock>

      <NatTypeExplorer />

      <ConceptBlock title="Port categories and the privileged port rule">
        <p>Ports are 16-bit integers (0–65535) divided into three ranges by convention:</p>
        <p>
          <strong>Well-known ports (0–1023):</strong> assigned by IANA — 22 SSH, 80 HTTP, 443 HTTPS,
          25 SMTP, 53 DNS, 3306 MySQL, 5432 PostgreSQL. On Linux and macOS, binding to any port
          below 1024 requires either <code>root</code> or the <code>CAP_NET_BIND_SERVICE</code>{' '}
          capability. This is why you can&apos;t run a plain Node.js server directly on port 80
          without <code>sudo</code> — but a reverse proxy (Nginx, run as root at startup then
          dropping privileges) or <code>setcap cap_net_bind_service=+ep node</code> resolves it. In
          containers, the process runs as root inside the container by default, so port binding
          works — but it&apos;s better practice to bind on a high port and publish via{' '}
          <code>-p 80:3000</code>.
        </p>
        <p>
          <strong>Registered ports (1024–49151):</strong> IANA-registered but no OS enforcement.
          5432, 6379 (Redis), 27017 (MongoDB), 8080 (common HTTP alt) live here. Any user process
          can bind.
        </p>
        <p>
          <strong>Ephemeral ports (49152–65535):</strong> the OS assigns these automatically as
          source ports for outbound connections. Your browser opening a connection to a server uses
          a port in this range. Linux default range is 32768–60999 (set in{' '}
          <code>/proc/sys/net/ipv4/ip_local_port_range</code>). A server handling 60,000+
          simultaneous outbound connections to the same destination can exhaust this range — the fix
          is either multiple source IPs or tuning the range.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Binding: 0.0.0.0 vs 127.0.0.1 vs a specific IP">
        <p>
          This is one of the most common backend configuration mistakes. When a server starts, it
          binds to an IP:port. Which IP determines who can reach it:
        </p>
        <p>
          <code>127.0.0.1</code> (loopback): only processes on the same machine can connect. No
          network traffic can reach it. Safe for internal services you never want exposed — Redis,
          internal metrics endpoints, local development servers. If you run <code>pnpm dev</code>{' '}
          and can&apos;t reach it from your phone, this is why.
        </p>
        <p>
          <code>0.0.0.0</code> (wildcard): listens on all network interfaces — the loopback, the LAN
          interface, any VPN interface, any docker bridge. Anything that can reach the machine at
          any of its IPs can connect. Required for a public-facing server. Docker containers default
          to this inside the container, but the host firewall/NAT still controls external access.
        </p>
        <p>
          <strong>Specific IP (e.g. 192.168.1.7):</strong> only traffic arriving on that specific
          interface is accepted. Useful when a machine has multiple network interfaces and you want
          the service on only one — e.g., an internal admin panel that should be reachable only via
          the VPN interface, not the public one.
        </p>
        <p>
          The diagnostic flow: <code>ss -tlnp</code> (or <code>netstat -tlnp</code>) shows every
          listening socket with its bound address. A service showing <code>127.0.0.1:5432</code> is
          only local. One showing <code>0.0.0.0:5432</code> is accepting connections from anywhere
          the machine is reachable — which is a security problem for PostgreSQL with no strong auth
          or firewall.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Practical firewall rules: iptables, ufw, and security groups">
        <p>The three layers of firewall you interact with most often:</p>
        <p>
          <strong>iptables / nftables</strong> — the Linux kernel firewall. Rules are evaluated in
          order; first match wins. The most important chains: INPUT (traffic destined for this
          machine), OUTPUT (traffic leaving), FORWARD (traffic passing through). The minimal secure
          posture for a web server:
        </p>
        <p>
          <code>iptables -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT</code>
          <br />
          Allow replies to connections this machine initiated (stateful rule — covers all outbound).
        </p>
        <p>
          <code>iptables -A INPUT -p tcp --dport 22 -j ACCEPT</code>
          <br />
          <code>iptables -A INPUT -p tcp --dport 443 -j ACCEPT</code>
          <br />
          Allow SSH and HTTPS inbound.
        </p>
        <p>
          <code>iptables -A INPUT -p tcp --dport 22 -m limit --limit 5/min -j ACCEPT</code>
          <br />
          Rate-limit SSH to 5 new connections per minute — crude protection against brute force.
        </p>
        <p>
          <code>iptables -P INPUT DROP</code>
          <br />
          Default policy: drop everything not explicitly allowed. Set this last.
        </p>
        <p>
          <strong>ufw (Uncomplicated Firewall)</strong> — a wrapper around iptables for humans:
          <code>ufw default deny incoming</code>, <code>ufw allow 22/tcp</code>,{' '}
          <code>ufw allow 443</code>, <code>ufw enable</code>. Always open port 22 before enabling
          or you lock yourself out of SSH.
        </p>
        <p>
          <strong>Cloud security groups</strong> — evaluated before packets reach the instance. The
          standard three-tier web architecture:
        </p>
        <p>
          Load balancer SG: inbound 80 + 443 from <code>0.0.0.0/0</code>. No other inbound.
          <br />
          App server SG: inbound 8000 (or your app port) from <em>load balancer SG only</em> (not
          from the internet directly). Inbound 22 from <em>bastion SG only</em>.
          <br />
          Database SG: inbound 5432 from <em>app server SG only</em>. No inbound from internet. No
          exceptions.
        </p>
        <p>
          Referencing security groups as sources (instead of CIDR blocks) is the key pattern — when
          new app servers are added, they automatically get access without rule changes.
        </p>
      </ConceptBlock>

      <FirewallSim />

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
          'Mappings are only created outbound — unsolicited inbound packets have no entry and are dropped. Port forwarding, ngrok-style tunnels, and STUN/TURN all exist to work around this.',
          'Four NAT types: Full Cone (anyone can reply), Restricted Cone (must send first), Port-Restricted Cone (exact IP:port must match), Symmetric (unique port per destination — only TURN works).',
          'Ports 0-1023 are privileged — binding requires root or CAP_NET_BIND_SERVICE. 1024-49151 are registered. 49152-65535 are ephemeral (OS-assigned source ports for outbound).',
          '0.0.0.0 binds all interfaces (internet-reachable if no firewall). 127.0.0.1 is loopback-only. Use ss -tlnp to see what is listening and on which interface.',
          'Security group pattern: LB SG accepts 80/443 from anywhere; App SG accepts app port from LB SG only; DB SG accepts 5432 from App SG only. Reference SGs as sources, not CIDR.',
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
