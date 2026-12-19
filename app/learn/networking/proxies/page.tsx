import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { Proxies3D } from '@/components/features/learn/three/proxies';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Proxies',
  description:
    'Forward vs reverse proxy, HTTP CONNECT tunneling, SOCKS5, X-Forwarded-For trust, and MITM proxies for debugging.',
};

export default function ProxiesPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 10"
        title="Proxies — Forward, Reverse, and Everything Between"
        intro="'Proxy' is one of the most overloaded words in networking. A forward proxy sits in front of clients. A reverse proxy sits in front of servers. They solve opposite problems, and confusing them leads to misconfigured infrastructure and security gaps."
      />

      <ConceptBlock title="Forward proxy: the client knows">
        <p>
          A forward proxy is a server that clients explicitly route traffic through. The client
          knows it is using a proxy — it configures it in its HTTP settings or environment
          variables. The proxy makes requests on the client&apos;s behalf and returns the response.
          From the destination server&apos;s perspective, requests come from the proxy IP, not the
          client.
        </p>
        <p>Why use a forward proxy?</p>
        <p>
          <strong>Corporate egress control:</strong> all outbound HTTP from a company network routes
          through a proxy that enforces allowlists, blocks malicious domains, decrypts HTTPS for DLP
          inspection, and logs all external requests. The proxy is the single chokepoint for all
          outbound traffic.
        </p>
        <p>
          <strong>Privacy and anonymization:</strong> clients hide their real IP from destination
          servers. This is what VPNs and Tor do at a higher level.
        </p>
        <p>
          <strong>Content caching:</strong> a shared proxy caches responses. Every client in the
          office downloading the same Docker image or npm package gets it from the local proxy
          cache, not the internet.
        </p>
        <p>
          <strong>Bypassing geographic restrictions:</strong> the client appears to be in the
          proxy&apos;s location.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Reverse proxy: the client does not know">
        <p>
          A reverse proxy sits in front of backend servers. Clients connect to the proxy — they
          think they are talking directly to the application. The proxy forwards requests to one or
          more backends and returns the response. The client has no idea a proxy is involved.
        </p>
        <p>
          This is what <strong>every production web application uses</strong>. Nginx, Caddy, Envoy,
          HAProxy, and AWS ALB are all reverse proxies. Reverse proxies handle:
        </p>
        <p>
          <strong>TLS termination:</strong> the proxy accepts HTTPS, decrypts it, and forwards plain
          HTTP to backends on the private network. Backends don&apos;t need TLS certificates.
          Certificate renewal happens in one place.
        </p>
        <p>
          <strong>Load balancing:</strong> the proxy distributes requests across multiple backend
          instances. If one backend is unhealthy, the proxy stops sending to it.
        </p>
        <p>
          <strong>Caching:</strong> the proxy caches static assets and cacheable API responses,
          serving them without hitting the backend.
        </p>
        <p>
          <strong>Request/response transformation:</strong> add security headers, compress
          responses, rewrite URLs, inject auth headers, rate-limit by IP.
        </p>
        <p>
          <strong>WAF (Web Application Firewall):</strong> inspect requests for SQL injection, XSS,
          and other attack patterns before they reach the application.
        </p>
      </ConceptBlock>

      <Predict
        question="An employee's laptop (198.51.100.7) sends traffic through the company's forward proxy (203.0.113.80) to your site, which runs behind Nginx. In your Django app, what is the TCP peer address of the request (REMOTE_ADDR)?"
        options={[
          '198.51.100.7 — the laptop that made the request',
          '203.0.113.80 — the forward proxy',
          'Your Nginx — the app’s TCP connection comes from the reverse proxy',
          'Your site’s own public IP, because Nginx rewrites it',
        ]}
        answer={2}
        explanation="Every proxy opens a new TCP connection, so the app's peer is always the last hop — your Nginx. The client's identity is two proxies away: the forward proxy replaced it with its own IP, and Nginx can only report what it saw (203.0.113.80) in X-Forwarded-For. In the scene, turn on both proxies, send a request and read each box."
      >
        <Proxies3D />
      </Predict>

      <ConceptBlock title="HTTP CONNECT — how forward proxies tunnel HTTPS">
        <p>
          If a forward proxy simply forwarded HTTP requests, it could read all the content — which
          breaks HTTPS confidentiality. HTTPS proxying uses a different mechanism: the HTTP CONNECT
          method.
        </p>
        <p>
          The client sends a <code>CONNECT</code> request to the proxy:
        </p>
        <p>
          <code>CONNECT api.example.com:443 HTTP/1.1</code>
          <br />
          <code>Host: api.example.com:443</code>
        </p>
        <p>
          The proxy establishes a TCP connection to <code>api.example.com:443</code> and responds:
        </p>
        <p>
          <code>HTTP/1.1 200 Connection Established</code>
        </p>
        <p>
          Now the proxy blindly forwards bytes between the client and the server. The client then
          performs a TLS handshake directly with <code>api.example.com</code> — through the proxy.
          The proxy sees only encrypted bytes. It knows the destination (from the CONNECT request)
          but not the content.
        </p>
        <p>
          Corporate proxies that want to inspect HTTPS traffic break this model intentionally: they
          respond to CONNECT by presenting their own certificate (signed by a company-trusted CA
          installed on all devices) and perform TLS termination. This is a{' '}
          <strong>sanctioned MITM</strong> — the company CA is trusted by the devices, so browsers
          show no warning. The proxy decrypts, inspects, and re-encrypts.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Forward proxy: HTTP CONNECT tunnel"
        leftActor="Client"
        rightActor="Proxy"
        steps={[
          {
            from: 'left',
            label: 'CONNECT api.github.com:443 HTTP/1.1',
            detail:
              'Client asks the proxy to open a TCP pipe to api.github.com:443. This is a plain HTTP request — no TLS yet. The proxy evaluates its policy (is this domain allowed?).',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'HTTP/1.1 200 Connection Established',
            detail:
              'Proxy connected to api.github.com:443 on the internet. Now it becomes a dumb pipe — it forwards bytes in both directions without reading them.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'TLS ClientHello (encrypted from here)',
            detail:
              'Client starts a TLS handshake directly with api.github.com. The proxy forwards these bytes. It sees the Server Name Indication (SNI) extension in plaintext, but nothing else.',
          },
          {
            from: 'right',
            label: 'TLS ServerHello + Certificate',
            detail:
              'api.github.com responds through the proxy pipe. Client validates the real GitHub certificate. No proxy involvement in the TLS handshake.',
          },
          {
            from: 'left',
            label: 'Encrypted HTTP request',
            detail:
              'Client sends the real API request — encrypted end-to-end with api.github.com. The proxy forwards opaque bytes. HTTPS confidentiality is preserved.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="SOCKS5 vs HTTP proxy — the difference that matters">
        <p>
          HTTP proxies operate at the application layer. They understand HTTP and HTTPS (via
          CONNECT). They can modify headers, cache content, and make policy decisions based on URL
          and headers. They cannot proxy arbitrary TCP or UDP traffic — only HTTP.
        </p>
        <p>
          SOCKS5 operates at the transport layer. It is a protocol for asking a proxy server to
          establish an arbitrary TCP or UDP connection. SOCKS5 doesn&apos;t know or care what
          protocol runs over that connection — it could be HTTP, SSH, PostgreSQL, SMTP, or anything
          else. SOCKS5 supports UDP forwarding (SOCKS4 did not). It supports authentication.
        </p>
        <p>
          When you run <code>ssh -D 1080 user@server</code>, SSH creates a SOCKS5 proxy on
          localhost:1080. Any SOCKS5-aware application routes its TCP traffic through the SSH
          tunnel. <code>curl --socks5 localhost:1080 https://internal.example.com</code> — curl
          connects via the SOCKS5 proxy, which the SSH tunnel forwards to the remote server. This is
          a full tunneling setup that requires no VPN software.
        </p>
        <p>
          The practical difference: use an <strong>HTTP proxy</strong> for web traffic with policy
          enforcement (filtering, DLP, logging by URL). Use <strong>SOCKS5</strong> when you need to
          proxy non-HTTP traffic or when you want a general-purpose tunnel (database connections,
          game servers, any TCP protocol).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Transparent proxy — when the client has no choice">
        <p>
          A transparent proxy intercepts traffic without the client configuring anything. Traffic is
          redirected at the network level (using iptables REDIRECT or TPROXY, or a NAT rule on a
          router) to the proxy, which processes it and forwards it. The client is unaware.
        </p>
        <p>This is used in:</p>
        <p>
          <strong>Hotel/airport WiFi captive portals:</strong> all HTTP traffic is transparently
          proxied to a login page until you authenticate. The client configured nothing.
        </p>
        <p>
          <strong>ISP content filtering:</strong> HTTP traffic to blocked domains is intercepted and
          a block page returned.
        </p>
        <p>
          <strong>Squid in corporate networks</strong> configured as transparent: all outbound port
          80/443 traffic hits the proxy even if machines don&apos;t have proxy settings configured.
        </p>
        <p>
          HTTPS over a transparent proxy requires either certificate injection (corporate CA) or it
          simply passes through the CONNECT tunnel without inspection. A fully transparent HTTPS
          intercepting proxy is detectable — the server certificate presented to the client will be
          signed by the corporate CA, not the real CA.
        </p>
      </ConceptBlock>

      <Predict
        question="Your Django app sits behind one Nginx that appends the client IP to X-Forwarded-For, and your rate limiter reads the leftmost XFF entry. An attacker at 198.51.100.7 sends a request with the header X-Forwarded-For: 1.1.1.1. Which IP does your rate limiter see?"
        options={[
          '198.51.100.7 — Nginx overwrites whatever the client sent',
          '1.1.1.1 — the client-supplied value stays first; Nginx appends the real IP after it',
          'Nginx’s own private IP',
          'Nothing — Nginx rejects requests that already carry X-Forwarded-For',
        ]}
        answer={1}
        explanation="Appending keeps the client's fake value at the front: the header becomes “1.1.1.1, 198.51.100.7”. The leftmost entry is attacker-controlled; only entries added by proxies you run can be trusted. (You can try exactly this with “Client fakes XFF” in the 3D scene above.)"
      />

      <ConceptBlock title="X-Forwarded-For — reading the real client IP (and why it lies)">
        <p>
          When a reverse proxy forwards a request, it adds the original client IP to the{' '}
          <code>X-Forwarded-For</code> header. If the request passes through multiple proxies, each
          appends its view of the client IP:
        </p>
        <p>
          <code>X-Forwarded-For: 1.2.3.4, 10.0.1.5, 10.0.2.6</code>
        </p>
        <p>
          Reading left-to-right: 1.2.3.4 is the original client. Each subsequent proxy appended its
          upstream source IP. <strong>The rightmost IP is the one your server can trust</strong> —
          your own proxy (a machine you control) appended it, and it&apos;s the address that proxy
          actually saw connecting to it. Everything to its left is whatever the client or earlier
          proxies sent — it can be spoofed.
        </p>
        <p>
          The attack: a client sends <code>X-Forwarded-For: 1.1.1.1</code> in their request,
          pretending to be from a trusted IP. If your application naively reads the leftmost entry,
          it trusts 1.1.1.1. Your reverse proxy then appends the real client IP, making the header{' '}
          <code>X-Forwarded-For: 1.1.1.1, attacker-real-ip</code>. The rightmost (your proxy&apos;s
          addition) is trustworthy; the leftmost is attacker-controlled.
        </p>
        <p>
          The correct approach: configure your application to trust a specific number of hops from
          the right based on how many proxies you actually run. With one reverse proxy, read the
          rightmost value — it&apos;s the client address your proxy saw. With N proxies you run,
          count N entries from the right (e.g. <code>ProxyFix(x_for=N)</code>); anything further
          left is client-supplied. Or, better: configure your proxy to overwrite (not append) the
          header with the known real client IP and mark it as trusted.
        </p>
        <p>
          <code>X-Real-IP</code> is a simpler single-value header that Nginx can set to the client
          IP directly — no chain to parse. Prefer this when you control the full proxy chain.
        </p>
      </ConceptBlock>

      <ConceptBlock title="MITM proxy for debugging — how it works">
        <p>
          Tools like <strong>mitmproxy</strong>, <strong>Burp Suite</strong>, and{' '}
          <strong>Charles</strong> act as a man-in-the-middle between your browser and the internet.
          You configure your browser to use them as an HTTP/HTTPS forward proxy. For HTTPS, they use
          the CONNECT interception technique: they generate a certificate for each domain, signed by
          their own CA, which you install as a trusted CA in your browser or OS.
        </p>
        <p>
          This lets you inspect every request and response in plaintext, modify headers or body
          mid-flight, replay requests, and test how your backend behaves under specific conditions.
          It&apos;s the most powerful debugging tool for HTTP traffic.
        </p>
        <p>
          In security testing: this is exactly how penetration testers intercept mobile app traffic.
          Install the CA on a test device, configure the app to use the proxy, and all API calls are
          visible. Applications that use <strong>certificate pinning</strong> (comparing the server
          certificate against a hardcoded expected value) resist this — the MITM cert doesn&apos;t
          match the pinned cert, so the app refuses to connect. This is why mobile banking apps
          don&apos;t work through Burp out of the box.
        </p>
        <p>
          <strong>Never install a MITM proxy CA on a production device or browser profile.</strong>{' '}
          Any certificate that CA signs will be trusted. A compromised CA can sign fake certificates
          for any domain, enabling silent MITM on all HTTPS.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Forward proxy vs reverse proxy"
        columns={['Property', 'Forward Proxy', 'Reverse Proxy']}
        rows={[
          [
            'Who knows about it',
            'The client (configured explicitly)',
            'Nobody — client thinks it IS the server',
          ],
          ['Sits in front of', 'Clients — outbound traffic', 'Servers — inbound traffic'],
          [
            'Primary uses',
            'Egress control, privacy, caching, geo-bypass',
            'TLS termination, load balancing, WAF, caching',
          ],
          ['Examples', 'Squid, corporate proxy, VPN exit', 'Nginx, Envoy, ALB, Cloudflare'],
          [
            'Client IP visible to backend',
            'Proxy IP — unless X-Forwarded-For set',
            'Proxy IP — must forward via X-Forwarded-For',
          ],
          [
            'Protocol awareness',
            'HTTP + CONNECT tunnel for HTTPS',
            'HTTP, HTTPS, gRPC, WebSocket, TCP (SNI routing)',
          ],
          [
            'Security concern',
            'Can inspect plaintext if cert injection',
            'WAF bypass, X-Forwarded-For spoofing',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'Forward proxy: the client knows and configures it. Used for egress control, caching, privacy. The destination sees the proxy IP.',
          'Reverse proxy: the client has no idea. Used for TLS termination, load balancing, WAF. Every production web app runs behind one.',
          'HTTP CONNECT creates a TCP tunnel through a forward proxy — the proxy forwards bytes without reading them. HTTPS confidentiality is preserved.',
          'Corporate HTTPS inspection breaks the CONNECT model with a company-signed MITM certificate. Detectable — the cert is not from the real CA.',
          'SOCKS5 proxies arbitrary TCP/UDP, not just HTTP. SSH dynamic forwarding (-D) creates a SOCKS5 proxy — a VPN without VPN software.',
          "X-Forwarded-For is a chain of IPs — leftmost is client-supplied and spoofable, rightmost is your proxy's addition and trustworthy.",
          'MITM proxies (mitmproxy, Burp) intercept HTTPS by signing per-domain certs with their own CA, which you must install as trusted.',
          'Certificate pinning prevents MITM proxy interception — the app compares the server cert against a hardcoded expected value and rejects mismatches.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A client sends a request to a forward proxy: "CONNECT payment.example.com:443 HTTP/1.1". After the proxy responds "200 Connection Established", what does the proxy do with subsequent bytes?',
            options: [
              'Decrypts and inspects the HTTPS content before forwarding',
              'Forwards bytes between client and payment.example.com without reading them — TLS handshake happens directly between client and server',
              'Caches the response for future clients requesting the same resource',
            ],
            answer: 1,
            explanation:
              'After CONNECT is established, the proxy is a dumb pipe. The TLS handshake happens directly between the client and the destination server. The proxy sees only encrypted bytes. It cannot read the content without certificate injection (MITM).',
          },
          {
            question:
              'Your only reverse proxy is Nginx, which appends the address it sees ($proxy_add_x_forwarded_for). Django receives X-Forwarded-For: 5.5.5.5, 203.0.113.9. Which IP should your rate limiter use?',
            options: [
              '5.5.5.5 — leftmost is the original client',
              '203.0.113.9 — the entry your own Nginx appended',
              'Neither — X-Forwarded-For can never be trusted',
            ],
            answer: 1,
            explanation:
              'Nginx appended 203.0.113.9: the address that actually opened the TCP connection to it. 5.5.5.5 was already in the header when the request arrived, so the client wrote it and could have forged it. With one proxy, trust exactly one entry from the right; with N proxies you run, trust N.',
          },
          {
            question:
              'You install a MITM proxy CA certificate in your development browser. A colleague says this is dangerous for work. Why?',
            options: [
              'The CA cert slows down TLS handshakes',
              'Any certificate signed by that CA will be trusted — a compromised or malicious CA could sign certs for any domain, enabling MITM on all HTTPS',
              'MITM proxies do not support modern TLS versions',
            ],
            answer: 1,
            explanation:
              'Installing a CA means you trust everything it signs. If the CA key is compromised, or if you installed a malicious CA, the attacker can generate valid-looking certs for gmail.com, github.com, your bank — and your browser shows the green lock. Only install MITM CAs in isolated browser profiles or test devices.',
          },
          {
            question:
              'You need to connect your local psql client to a PostgreSQL database in a private AWS VPC, accessible only from within the VPC. You have SSH access to a bastion in the VPC. Which command gives you a local connection?',
            options: [
              'ssh -D 5432 bastion.example.com — creates a SOCKS5 proxy',
              'ssh -L 5433:rds.internal.us-east-1.rds.amazonaws.com:5432 bastion.example.com — then psql connects to localhost:5433',
              'ssh -R 5432:localhost:5432 bastion.example.com — exposes your laptop on the bastion',
            ],
            answer: 1,
            explanation:
              '-L opens a local port (5433) on your machine. Connections to localhost:5433 are tunneled through the SSH connection to bastion, and the bastion connects to the RDS endpoint on port 5432. Your psql speaks to the RDS database as if it were local, through the encrypted SSH tunnel.',
          },
          {
            question:
              'A mobile banking app refuses to connect when you route traffic through Burp Suite. Other apps work fine. Why?',
            options: [
              'The app uses an older TLS version that Burp does not support',
              'The app uses certificate pinning — it checks that the server certificate matches a hardcoded expected value, not just any trusted CA',
              'Banking apps block proxy IP ranges',
            ],
            answer: 1,
            explanation:
              'Certificate pinning compares the presented certificate (or its public key hash) against a value baked into the app binary. Burp presents its own MITM certificate, which passes normal CA validation but fails the pin check. The app detects the mismatch and refuses. Bypassing pinning requires patching the app binary or hooking the TLS library at runtime.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
