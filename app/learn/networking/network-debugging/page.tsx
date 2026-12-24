import { Radar, Timer } from 'lucide-react';
import type { Metadata } from 'next';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { DebugPath3D } from '@/components/features/learn/three/network-debugging';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Network Debugging Tools',
  description:
    'A layer-by-layer method for network incidents and the tools that answer each question: dig, ss, curl -v and -w timings, mtr, tcpdump, nc, openssl s_client and nmap — with real output and how to read it.',
};

export default function NetworkDebuggingPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 23"
        title="Network Debugging Tools"
        intro="“The API is down” is never the real problem. A name didn't resolve, or a packet got dropped, or nothing was listening, or a certificate didn't verify, or the app returned an error. Those are five different failures with five different owners, and each one has a tool that proves it in seconds. This lesson is the method and the toolkit: what to run, in what order, and how to read what comes back."
      />

      <ConceptBlock title="The method: one yes/no question per layer, bottom-up">
        <p>
          Every request you send goes through the same five gates, in order. Debugging is finding
          the <strong>first gate that says no</strong>. Everything above it is irrelevant until it
          is fixed, and everything below it has already been proven to work.
        </p>
        <p>
          <strong>1. DNS — does the name resolve, to the address I expect?</strong>{' '}
          <code>dig</code>. <strong>2. Route — do my packets reach the host?</strong>{' '}
          <code>mtr</code>, <code>tcpdump</code>. <strong>3. TCP — is the port open, and does
          the connection stay up?</strong> <code>nc -vz</code> from outside, <code>ss -tlnp</code>{' '}
          on the server. <strong>4. TLS — does the handshake complete and the certificate
          verify?</strong> <code>openssl s_client</code>. <strong>5. HTTP — does the app return
          the right thing?</strong> <code>curl -v</code>.
        </p>
        <p>
          The trap is starting at the top. Someone sees a 5xx in the browser and starts reading
          application logs, while the real problem is that half the clients resolve the name to an
          old IP. Going bottom-up costs about a minute and removes guessing. And the error message
          you already have usually tells you which gate failed — if you know how to read it.
        </p>
      </ConceptBlock>

      <Predict
        question="Two errors for the same endpoint, from two different machines: “Connection refused” after 30 ms, and “Connection timed out” after 75 s. Which one proves your packets reached the server machine?"
        options={[
          'The timeout — it waited for the server to respond',
          'The refusal — something on the far end actively answered with a TCP reset',
          'Neither — both mean the server is down',
          'Both — the error type only depends on the client’s OS',
        ]}
        answer={1}
        explanation="Refused means a SYN arrived and the host's kernel answered RST: nothing listening on that port. That's an answer, so the path works. A timeout means no answer at all — the SYN (or the reply) was dropped on the way, usually by a firewall or security group, and the host may be perfectly healthy. One caveat: a firewall configured to REJECT rather than DROP also sends back a refusal. In the scene, try Timeout and Refused and watch where each packet stops."
      >
        <DebugPath3D />
      </Predict>

      <CompareTable
        caption="Read the error before you open a tool"
        columns={['What the client says', 'What happened on the wire', 'Look here first']}
        rows={[
          [
            'Could not resolve host / NXDOMAIN',
            'No TCP packet was sent. The resolver said the name does not exist',
            'Typo, missing record, private DNS zone the client can’t see, /etc/hosts',
          ],
          [
            'SERVFAIL / resolve times out',
            'The resolver couldn’t get an answer (upstream down, DNSSEC failure)',
            'dig @another-resolver to compare; the resolver’s own health',
          ],
          [
            'Connection timed out',
            'SYN sent, nothing ever came back',
            'Security group / firewall DROP, wrong route, wrong IP from DNS',
          ],
          [
            'Connection refused',
            'SYN arrived; host answered RST',
            'Process not running, wrong port, bound to 127.0.0.1 (ss -tlnp)',
          ],
          [
            'Connection reset by peer',
            'Connection was up; the other side (or a middlebox) sent RST',
            'Crash / OOM kill, deploy without draining, LB or NAT idle timeout',
          ],
          [
            'SSL certificate problem',
            'TCP fine; certificate chain or name didn’t verify',
            'openssl s_client: expiry, missing intermediate, wrong SNI/name',
          ],
          [
            'HTTP 502 / 504 from a proxy',
            'Everything up to HTTP worked; the proxy couldn’t use its upstream',
            '502: upstream refused/reset. 504: upstream too slow. Proxy error log',
          ],
        ]}
      />

      <ConceptBlock title="dig: what does this name resolve to, and says who?">
        <p>
          <code>dig</code> sends one DNS query and prints the whole answer. The three things to
          read are the <strong>status</strong>, the <strong>ANSWER section</strong> (with its TTL),
          and which <strong>SERVER</strong> answered:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ dig api.example.com
;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 50116
;; flags: qr rd ra; QUERY: 1, ANSWER: 2, AUTHORITY: 0, ADDITIONAL: 1

;; ANSWER SECTION:
api.example.com.     300   IN  CNAME  api-prod-1234.us-east-1.elb.amazonaws.com.
api-prod-1234.us-east-1.elb.amazonaws.com. 60 IN A 203.0.113.10

;; Query time: 23 msec
;; SERVER: 10.0.0.2#53(10.0.0.2) (UDP)`}
        />
        <p>
          <strong>NOERROR with answers</strong> is success. <strong>NXDOMAIN</strong> means the
          name doesn&apos;t exist. <strong>NOERROR with ANSWER: 0</strong> means the name exists
          but has no record of that type — a classic when a service has an A record but no AAAA
          and something insists on IPv6. <strong>SERVFAIL</strong> means the resolver itself
          failed. Then compare resolvers: <code>dig @8.8.8.8 api.example.com</code> versus your
          default answers &quot;is this my resolver or the world?&quot;, and{' '}
          <code>dig +trace</code> walks from the root down to show exactly which nameserver gives
          the wrong answer. During a migration, the TTL tells you how long old answers can survive
          in caches.
        </p>
        <p>
          One trap: <code>dig</code> talks to DNS servers directly. Your application doesn&apos;t —
          it calls the OS resolver, which also reads <code>/etc/hosts</code>, search domains and
          (on macOS) per-domain VPN resolvers. If dig and your app disagree, run{' '}
          <code>getent hosts api.example.com</code> on Linux or{' '}
          <code>dscacheutil -q host -a name api.example.com</code> on macOS to see what the app
          actually gets.
        </p>
      </ConceptBlock>

      <ConceptBlock title="ss: what is listening, and what is connected">
        <p>
          On the server, <code>ss -tlnp</code> lists TCP (<code>t</code>) listening sockets (
          <code>l</code>) with numeric ports (<code>n</code>) and the owning process (
          <code>p</code>, needs root for other users&apos; processes). It answers “is anything
          listening, on which address?” — the other half of every “connection refused”:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ sudo ss -tlnp
State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process
LISTEN  0       511           0.0.0.0:443         0.0.0.0:*      users:(("nginx",pid=912,fd=6))
LISTEN  0       2048        127.0.0.1:8000        0.0.0.0:*      users:(("gunicorn",pid=1301,fd=5))
LISTEN  0       244         127.0.0.1:5432        0.0.0.0:*      users:(("postgres",pid=640,fd=7))
LISTEN  129     128           0.0.0.0:9000        0.0.0.0:*      users:(("node",pid=2210,fd=21))

$ ss -s
TCP:   3184 (estab 1206, closed 1890, orphaned 4, timewait 1862)`}
        />
        <p>
          Read the <strong>Local Address</strong> first: <code>0.0.0.0</code> accepts from
          anywhere, <code>127.0.0.1</code> only from the same machine. For a LISTEN socket,{' '}
          <strong>Send-Q is the accept backlog limit and Recv-Q is how many finished connections
          are waiting</strong> for the app to <code>accept()</code> them. The node process on :9000
          has 129 queued against a backlog of 128: the event loop is blocked, and new clients will
          see SYNs dropped (timeouts) even though the port is open. <code>ss -s</code> gives the
          shape of the box — thousands in <code>timewait</code> on a client that opens a fresh
          connection per request is the signature of missing connection reuse. To count, say,
          connections to your database: <code>ss -tn state established &apos;( dport = :5432 )&apos;</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="curl -v: watch each gate pass">
        <p>
          <code>curl -v</code> prints every stage in order, so it doubles as a checklist. Lines
          starting with <code>*</code> are curl&apos;s notes, <code>&gt;</code> is what you sent,{' '}
          <code>&lt;</code> is what came back:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ curl -v https://api.example.com/health
* Host api.example.com:443 was resolved.            ← gate 1: DNS
* IPv4: 203.0.113.10
*   Trying 203.0.113.10:443...
* Connected to api.example.com (203.0.113.10) port 443   ← gate 3: TCP
* SSL connection using TLSv1.3 / TLS_AES_128_GCM_SHA256   ← gate 4: TLS
* Server certificate:
*  subject: CN=api.example.com
*  expire date: Mar  2 23:59:59 2027 GMT
*  SSL certificate verify ok.
> GET /health HTTP/2
> Host: api.example.com
< HTTP/2 200                                         ← gate 5: HTTP
< content-type: application/json`}
        />
        <p>
          Where the output stops is where it broke. Stuck after <code>Trying …</code>? TCP never
          connected. Two more flags turn curl into a precise instrument.{' '}
          <code>--resolve api.example.com:443:10.0.3.17</code> skips DNS and sends the request to
          one specific backend while keeping the right Host header and SNI — the fastest way to
          test one server behind a load balancer. And <code>-w</code> prints timings.
        </p>
      </ConceptBlock>

      <Predict
        question="A request is slow every time. curl -w prints: dns=5.012 tcp=5.040 tls=5.083 ttfb=5.190 total=5.191 (all in seconds). Where are the five seconds going?"
        options={[
          'The server takes 5 s to generate the response',
          'The TLS handshake',
          'Name resolution — the first query timed out and the resolver retried',
          'The TCP handshake, because of packet loss',
        ]}
        answer={2}
        explanation="curl's timings are cumulative from the start, so subtract neighbours: DNS took 5.012 s, TCP 28 ms (one round trip), TLS 43 ms, and the server 107 ms. Exactly 5 s is the glibc resolver's default per-query timeout: the first DNS query (often over UDP) got no answer and was retried. In Kubernetes this pattern is famous — parallel A and AAAA lookups from the same socket race in conntrack, one packet is dropped, and every unlucky lookup costs 5 s."
      />

      <ConceptBlock title="curl -w: split one request into phases">
        <CodeBlock
          showLineNumbers={false}
          code={`$ curl -s -o /dev/null -w '\\
dns   %{time_namelookup}\\n\\
tcp   %{time_connect}\\n\\
tls   %{time_appconnect}\\n\\
ttfb  %{time_starttransfer}\\n\\
total %{time_total}\\n' https://api.example.com/orders
dns   0.004
tcp   0.031
tls   0.072
ttfb  0.912
total 0.915`}
        />
        <p>
          Each value is time <em>from the start</em>, so the phases are the differences: DNS 4 ms,
          TCP handshake 27 ms (≈ one round-trip time to the server), TLS 41 ms, and{' '}
          <strong>840 ms between the TLS handshake and the first byte</strong> — that is the server
          thinking. This one command settles the most common argument in incident channels:
          &quot;is it the network or the app?&quot; Here it&apos;s the app; the network part
          totals 72 ms. If the TCP phase is large, the server is far away or packets are lost; if
          DNS is large, see the prediction above.
        </p>
      </ConceptBlock>

      <ConceptBlock title="mtr: where along the route is it lossy or slow?">
        <p>
          <code>mtr</code> combines traceroute and ping: it probes every hop continuously and
          reports loss and latency per hop. Use report mode with enough samples to mean something:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ mtr -rwz -c 100 api.example.com
HOST: laptop                          Loss%   Snt   Last   Avg  Best  Wrst StDev
  1. AS???    192.168.1.1              0.0%   100    1.2   1.4   0.9   4.1   0.4
  2. AS64500  100.64.0.1               0.0%   100    8.3   9.1   7.8  21.0   2.0
  3. AS64500  198.51.100.1            42.0%   100   10.2  10.8   9.9  14.2   0.7
  4. AS64501  198.51.100.77            0.0%   100   18.4  18.9  17.6  25.3   1.1
  5. AS64501  203.0.113.10             0.0%   100   19.0  19.3  18.2  22.8   0.8`}
        />
        <p>
          Hop 3 shows 42% loss, and it means nothing. Routers treat probes aimed{' '}
          <em>at themselves</em> as low priority and rate-limit their replies, while still
          forwarding your real traffic at full speed. The rule: <strong>loss only matters if it
          continues all the way to the last hop</strong>. Here the destination has 0% loss, so the
          path is clean. Real loss looks like 0, 0, 15, 15, 15 — it starts at one hop and every
          hop after it inherits it. If ICMP is filtered somewhere, use{' '}
          <code>mtr --tcp --port 443</code> to probe with the same kind of packets your app sends.
        </p>
      </ConceptBlock>

      <ConceptBlock title="tcpdump: the ground truth">
        <p>
          Every other tool interprets. <code>tcpdump</code> shows what actually went over the wire,
          which is why it ends arguments. Always use <code>-n</code> (no DNS lookups for the
          output) and a filter, or you&apos;ll drown:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`# handshake and resets only, for the database port
$ sudo tcpdump -ni any 'tcp port 5432 and tcp[tcpflags] & (tcp-syn|tcp-rst) != 0'

# A timeout looks like this — the same SYN, retried, never answered:
10:02:11.100 IP 10.0.1.20.51514 > 10.0.2.15.5432: Flags [S], seq 1734012, length 0
10:02:12.131 IP 10.0.1.20.51514 > 10.0.2.15.5432: Flags [S], seq 1734012, length 0
10:02:14.147 IP 10.0.1.20.51514 > 10.0.2.15.5432: Flags [S], seq 1734012, length 0

# A refusal looks like this — an immediate reset:
10:03:40.512 IP 10.0.1.20.51600 > 10.0.2.15.5432: Flags [S], seq 99120, length 0
10:03:40.513 IP 10.0.2.15.5432 > 10.0.1.20.51600: Flags [R.], seq 0, ack 99121, length 0

# save for Wireshark:   sudo tcpdump -ni any -w /tmp/pg.pcap 'host 10.0.2.15'`}
        />
        <p>
          Flags: <code>[S]</code> SYN, <code>[S.]</code> SYN-ACK, <code>[.]</code> ACK,{' '}
          <code>[P.]</code> data, <code>[F.]</code> FIN, <code>[R]</code>/<code>[R.]</code> reset.
          Watch the gaps between SYN retries: 1 s, then 2 s — exponential backoff. Capture on{' '}
          <em>both</em> ends when you can. If the SYN leaves the client but never shows up on the
          server, something in between dropped it; if it arrives and the server replies but the
          client never sees the reply, the return path is broken (asymmetric routing, a stateful
          firewall that saw only one direction). In containers, run tcpdump inside the pod&apos;s
          network namespace: <code>kubectl debug</code> with a netshoot image, or{' '}
          <code>nsenter -t &lt;pid&gt; -n tcpdump …</code> on the node.
        </p>
      </ConceptBlock>

      <ConceptBlock title="nc and openssl s_client: test one gate at a time">
        <p>
          <code>nc -vz -w 3 host port</code> does only the TCP handshake, then hangs up — no HTTP,
          no TLS. It works for any TCP service (Postgres, Redis, Kafka), which makes it the right
          tool from inside an app container to answer “can this pod reach the database at all?”:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ nc -vz -w 3 db.internal 5432
Connection to db.internal (10.0.2.15) 5432 port [tcp/postgresql] succeeded!
$ nc -vz -w 3 db.internal 5433
nc: connect to db.internal (10.0.2.15) port 5433 (tcp) failed: Connection refused
$ nc -vz -w 3 db.internal 5432      # from the wrong subnet
nc: connect to db.internal (10.0.2.15) port 5432 (tcp) timed out: Operation now in progress`}
        />
        <p>
          <code>openssl s_client</code> does TCP plus the TLS handshake and prints the certificate
          chain the server actually sends. Always pass <code>-servername</code>: one IP often
          serves many certificates, picked by SNI, and without it you may be checking the wrong
          one.
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null
Certificate chain
 0 s:CN=api.example.com
   i:C=US, O=Let's Encrypt, CN=R11
---
Verify return code: 21 (unable to verify the first certificate)

$ openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null 2>/dev/null \\
    | openssl x509 -noout -subject -enddate -ext subjectAltName
subject=CN=api.example.com
notAfter=Mar  2 23:59:59 2027 GMT
X509v3 Subject Alternative Name:
    DNS:api.example.com, DNS:www.example.com`}
        />
        <p>
          The chain has only one entry (<code>0</code>): the server sends its leaf certificate but
          not the intermediate (R11) that links it to a trusted root. Return code{' '}
          <strong>21</strong> means a missing intermediate, <strong>10</strong> an expired
          certificate, <strong>0 (ok)</strong> success. Name mismatches show up in the SAN list. The
          missing-intermediate case is a real incident pattern: browsers often have the
          intermediate cached and show a padlock, while curl, Python <code>requests</code>, Java
          and mobile apps fail. The fix is to serve the full chain (<code>fullchain.pem</code>, not{' '}
          <code>cert.pem</code>).
        </p>
      </ConceptBlock>

      <ConceptBlock title="nmap: what does the outside world see?">
        <p>
          Every tool so far tests a path you already know about. <code>nmap</code> asks the
          opposite question: which ports on <em>my</em> host are reachable from here? It is the
          quickest audit after a firewall change, and it maps directly onto the symptoms above:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`$ nmap -Pn -p 22,80,443,5432,6379 203.0.113.10
PORT     STATE    SERVICE
22/tcp   open     ssh
80/tcp   open     http
443/tcp  open     https
5432/tcp filtered postgresql
6379/tcp open     redis          ← reachable from the internet`}
        />
        <p>
          <strong>open</strong> = SYN-ACK came back (it would connect). <strong>closed</strong> =
          RST (it would be refused). <strong>filtered</strong> = no answer or an ICMP error (it
          would time out). <code>-Pn</code> skips the ping check, because many cloud hosts
          don&apos;t answer ping. The output above is an incident in itself: Redis, usually with
          no password, listening on a public address.
        </p>
        <Callout variant="pitfall" icon={Radar} title="Only scan what you own">
          <p>
            Port scanning hosts you don&apos;t own or have permission to test can break laws,
            hosting terms of service and your company&apos;s policies, and it trips intrusion
            detection. Point nmap at your own servers, your own cloud accounts, or{' '}
            <code>scanme.nmap.org</code>, which the nmap project runs for exactly this purpose.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="Incident: works on my machine, times out in production">
        <p>
          A new service calls a partner API. Locally, every call succeeds. In production, every
          call hangs for 30 s and fails with a timeout. Walk the gates from inside a production
          container: <code>dig partner-api.example.net</code> returns the same public IP as
          locally (gate 1 passes). <code>nc -vz -w 3 partner-api.example.net 443</code> times out
          (gate 3 fails — and it&apos;s a timeout, so suspect gate 2). tcpdump in the pod shows SYN
          retries with no reply. The cause: the production subnet routes internet traffic through
          a NAT gateway with a fixed public IP, and the <em>partner</em> only allows a list of
          customer IPs. Your laptop is on that list via the office VPN; the NAT gateway&apos;s IP
          is not. The fix is an email to the partner with the NAT gateway&apos;s elastic IP — no
          code change. Two minutes of method instead of an afternoon of reading HTTP client
          settings.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Incident: random 5-second requests">
        <Callout variant="watch-out" icon={Timer} title="Round numbers are clues">
          <p>
            p50 latency is 40 ms, but about 1 in 200 requests takes almost exactly 5.04 s.
            Exactly-5-seconds is not a slow database; it&apos;s a timer. curl -w on a slow call
            shows <code>dns=5.0…</code>. The default resolver timeout in glibc is 5 s, and in
            Kubernetes the A and AAAA lookups race in conntrack and one is occasionally dropped.
            Fixes: a node-local DNS cache, <code>options single-request-reopen</code> in{' '}
            <code>resolv.conf</code>, or fewer lookups (lower <code>ndots</code>, fully qualified
            names ending in a dot). Other round numbers to recognise: 1 s, 3 s (old SYN-retry
            timers), 60 s (a load balancer&apos;s idle timeout), and 75 s or about 127 s (client
            connect timeouts on macOS and Linux).
          </p>
        </Callout>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Debug bottom-up and stop at the first “no”: DNS → route → TCP → TLS → HTTP. Each gate has one tool that answers it in seconds.',
          'Read the error first. NXDOMAIN: no packet was sent. Timeout: dropped on the way. Refused: reached the host, nothing listening. Reset: was connected, then killed. Cert error: TCP fine. 502/504: the proxy’s upstream failed.',
          'dig shows status, answers, TTL and which server answered; compare resolvers with @8.8.8.8. Your app uses the OS resolver (getent hosts), which can disagree with dig.',
          'ss -tlnp shows who listens on which address — 127.0.0.1 versus 0.0.0.0 explains most “refused” errors. On LISTEN sockets, Recv-Q near Send-Q means the accept backlog is full.',
          'curl -w timings are cumulative: subtract to get DNS, TCP, TLS and server time. That settles “network or app?” in one command. --resolve pins a request to one backend.',
          'mtr loss that doesn’t continue to the final hop is ICMP rate-limiting, not real loss.',
          'tcpdump is the ground truth: repeated [S] with no reply = drop; [R] = reset; capture both ends to find where packets disappear.',
          'openssl s_client -servername shows the chain the server really sends; return code 21 = missing intermediate (works in browsers, fails in curl). nmap shows open/closed/filtered — scan only hosts you own.',
        ]}
      />

      <PracticeLab
        title="Network debugging on your own machine"
        intro="All of this runs on your laptop against your own processes or test hosts built for it. Keep a terminal for tcpdump open next to the one you test from — seeing the packets while the tool reports is the whole point."
        exercises={[
          {
            prompt:
              'Produce all three connect outcomes — success, refused and timeout — and watch each on the wire. Start a local server, test it, stop it, test again, then try an address that drops packets.',
            language: 'bash',
            setup:
              "# terminal 1: capture (lo0 on macOS, lo on Linux; 'any' for the last test)\nsudo tcpdump -ni any 'tcp port 8000 or host 10.255.255.1'\n\n# terminal 2\npython3 -m http.server 8000",
            hint: 'Test with nc -vz -w 3 127.0.0.1 8000, then stop the Python server (Ctrl-C) and run the same command. For the timeout, 10.255.255.1 is a private address that normally routes nowhere, so the SYN just disappears.',
            solution:
              "nc -vz -w 3 127.0.0.1 8000     # succeeded  → [S], [S.], [.], then [F.]\n# stop python3 -m http.server\nnc -vz -w 3 127.0.0.1 8000     # refused    → [S], then [R.] at once\nnc -vz -w 3 10.255.255.1 80    # timed out  → [S] repeated, no reply",
            explanation:
              'Refused comes back in under a millisecond because your own kernel answers RST. The timeout takes the full 3 s you allowed and tcpdump shows the SYN retried with nothing coming back. If 10.255.255.1 happens to route somewhere on your network, any unused address in a private range you are on will do.',
          },
          {
            prompt:
              'Build a reusable curl timing format and compare three sites. For each, compute DNS, TCP, TLS and server time from the cumulative values, and run it twice to see what a warm DNS cache does.',
            language: 'bash',
            setup:
              "cat > ~/.curl-timing <<'EOF'\n   dns  %{time_namelookup}\n   tcp  %{time_connect}\n   tls  %{time_appconnect}\n  ttfb  %{time_starttransfer}\n total  %{time_total}\n  code  %{http_code}  ip %{remote_ip}\nEOF",
            hint: 'curl -s -o /dev/null -w @~/.curl-timing https://… — the @ reads the format from a file. Subtract neighbouring lines to get each phase.',
            solution:
              "for u in https://example.com https://github.com https://www.wikipedia.org; do\n  echo \"== $u\"; curl -s -o /dev/null -w @$HOME/.curl-timing \"$u\"\ndone\n# tcp - dns  ≈ one round trip to the server (or its CDN edge)\n# tls - tcp  ≈ one more round trip for TLS 1.3, plus crypto\n# ttfb - tls = time the server spent before the first byte",
            explanation:
              'On the second run DNS drops to almost nothing: the answer is cached. Sites behind a CDN show a small TCP phase because the edge is near you. A large ttfb − tls is server think time, which no amount of network tuning fixes.',
          },
          {
            prompt:
              'Diagnose three broken TLS setups with openssl s_client. badssl.com runs deliberately broken hosts for this: expired.badssl.com, incomplete-chain.badssl.com and wrong.host.badssl.com. For each, find the return code or the evidence, then compare with what curl says.',
            language: 'bash',
            hint: 'Pipe </dev/null so s_client exits after the handshake. For the wrong host, look at the certificate’s SAN list and compare it with the name you asked for.',
            solution:
              "for h in expired incomplete-chain wrong.host; do\n  echo \"== $h\"\n  openssl s_client -connect $h.badssl.com:443 -servername $h.badssl.com </dev/null 2>/dev/null \\\n    | grep -E 'Verify return code|^ [0-9] s:'\ndone\n\nopenssl s_client -connect wrong.host.badssl.com:443 -servername wrong.host.badssl.com </dev/null 2>/dev/null \\\n  | openssl x509 -noout -ext subjectAltName\n\ncurl -sS https://incomplete-chain.badssl.com -o /dev/null",
            explanation:
              'expired gives code 10 (certificate has expired). incomplete-chain gives 21 and a chain with only the leaf — open it in a browser and it may well show a padlock anyway. wrong.host may verify the chain fine (code 0), because s_client does not check the name unless you add -verify_hostname; the SAN list shows *.badssl.com, which does not cover a two-level name. curl checks the name and fails, which is why you need both tools.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'After a deploy, every request from the frontend to the API fails with “connection refused”. The API pods show as Running. What do you check first?',
            options: [
              'The security group rules between frontend and API',
              'Which address and port the new API process is listening on (ss -tlnp in the pod) — e.g. it now binds 127.0.0.1 or a different port',
              'DNS TTLs for the API service name',
              'The TLS certificate expiry date',
            ],
            answer: 1,
            explanation:
              'Refused means the SYN reached the pod and the kernel answered RST: the path and the firewall are fine. Something changed in what the process listens on. A config change to bind localhost, or a port change the Service didn’t follow, is the usual cause.',
          },
          {
            question:
              'mtr to your API shows 0% loss on hops 1–4, 60% loss on hop 5, and 0% loss on hops 6–9 (the destination). Users report slowness. What does hop 5 tell you?',
            options: [
              'Hop 5 is dropping 60% of user traffic and is the cause',
              'Almost nothing: hop 5 rate-limits replies to probes aimed at itself, but forwards traffic fine, because the hops after it show no loss',
              'The destination is lying about its loss',
              'You need to run mtr as root to get correct numbers',
            ],
            answer: 1,
            explanation:
              'Loss that doesn’t continue to the last hop isn’t loss on the path. Look elsewhere for the slowness — curl -w to split DNS, TCP, TLS and server time is the next step.',
          },
          {
            question:
              'Customers using your Python SDK get “certificate verify failed: unable to get local issuer certificate”. Your browser shows a valid padlock on the same URL. What is the most likely server-side mistake?',
            options: [
              'The certificate has expired',
              'The server sends only the leaf certificate, without the intermediate — browsers fill the gap from cache, Python does not',
              'Python does not support TLS 1.3',
              'The domain’s DNS points to the wrong server',
            ],
            answer: 1,
            explanation:
              'openssl s_client would show a one-entry chain and return code 21. An expired cert would fail in the browser too. Configure the server with the full chain file (fullchain.pem).',
          },
          {
            question:
              'curl -w for a slow endpoint shows dns=0.003 tcp=0.210 tls=0.630 ttfb=0.700 total=0.701. Your servers are in Frankfurt; this client is in Sydney. Where is most of the time going?',
            options: [
              'The application — ttfb is 0.7 s',
              'Network round trips: TCP ≈ 207 ms is one RTT, TLS adds 420 ms (about two more RTTs), and the server itself takes only 70 ms',
              'DNS resolution',
              'Packet loss on the first hop',
            ],
            answer: 1,
            explanation:
              'Subtract: TCP 207 ms, TLS 420 ms, server 70 ms. Distance is the cost, and TLS pays it again (TLS 1.2 needs two round trips). Fixes are a TLS-terminating edge or CDN near Sydney, TLS 1.3, and connection reuse — not app optimisation.',
          },
          {
            question:
              'Your service gets intermittent “connection reset by peer” when calling an internal API — only on the first call after a few minutes of no traffic. tcpdump on the client shows the RST comes from the load balancer’s IP. Best explanation?',
            options: [
              'The API server crashes every few minutes',
              'The client’s pool reused a connection the load balancer had already dropped for being idle; the LB answers the next packet on it with RST',
              'DNS for the API changed',
              'The client ran out of ephemeral ports',
            ],
            answer: 1,
            explanation:
              'The pattern — only after idle, RST from the LB — points at an idle timeout shorter than the client pool’s idle lifetime. Make the client expire idle connections before the LB does, or use keepalives (the NAT lesson’s fix, at a different box).',
          },
          {
            question:
              'nmap from your laptop against your production database host shows 5432/tcp filtered. From an app server in the same VPC, nc -vz to port 5432 succeeds. Is this a problem?',
            options: [
              'Yes — filtered means the database is down',
              'No — that is the intended setup: the security group drops traffic from the internet (filtered = no answer) and allows the app subnet',
              'Yes — nmap should show closed for a protected port',
              'Only if the database uses TLS',
            ],
            answer: 1,
            explanation:
              'Filtered means no reply, the signature of a DROP rule. From the app server the handshake completes, so the database is up and reachable from where it should be. “open” from your laptop would be the incident.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
