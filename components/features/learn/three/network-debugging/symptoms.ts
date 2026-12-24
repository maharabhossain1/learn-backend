/**
 * Pure data for the "where did it break?" scene: positions, the five
 * debugging layers, and the packet hops for each symptom.
 */

export type Vec3 = [number, number, number];
export type NodeId = 'client' | 'dns' | 'net' | 'fw' | 'edge' | 'app';
export type LayerId = 'dns' | 'route' | 'tcp' | 'tls' | 'http';
export type SymptomId = 'ok' | 'nxdomain' | 'timeout' | 'refused' | 'reset' | 'tls' | 'bad-gateway';

export const NODE_POS: Record<NodeId, Vec3> = {
  client: [-5.0, -0.7, 0],
  dns: [-3.5, 1.6, 0],
  net: [-2.5, -0.7, 0],
  fw: [-0.8, -0.7, 0],
  edge: [1.1, -0.7, 0],
  app: [3.0, -0.7, 0],
};

export const LAYERS: Array<{ id: LayerId; label: string; tool: string }> = [
  { id: 'http', label: '5 · HTTP — does the app answer?', tool: 'curl -v' },
  { id: 'tls', label: '4 · TLS — does the cert verify?', tool: 'openssl s_client' },
  { id: 'tcp', label: '3 · TCP — port open, stays open?', tool: 'nc -vz · ss -tlnp' },
  { id: 'route', label: '2 · Route — do packets arrive?', tool: 'mtr · tcpdump' },
  { id: 'dns', label: '1 · DNS — does the name resolve?', tool: 'dig' },
];

export type Hop = {
  from: NodeId;
  to: NodeId;
  kind: 'dns' | 'tcp' | 'tls' | 'http' | 'err';
  tag: string;
  /** Packet stops at `to` with a red X */
  drop?: boolean;
};

export type Symptom = {
  id: SymptomId;
  button: string;
  node: NodeId | null;
  layer: LayerId | null;
  hops: Hop[];
  verdict: string;
  evidence: string;
};

const DNS_OK: Hop[] = [
  { from: 'client', to: 'dns', kind: 'dns', tag: 'A? api.example.com' },
  { from: 'dns', to: 'client', kind: 'dns', tag: 'A 203.0.113.10' },
];
const SYN: Hop[] = [
  { from: 'client', to: 'net', kind: 'tcp', tag: 'SYN → :443' },
  { from: 'net', to: 'fw', kind: 'tcp', tag: 'SYN' },
];
const HANDSHAKE: Hop[] = [
  ...SYN,
  { from: 'fw', to: 'edge', kind: 'tcp', tag: 'SYN' },
  { from: 'edge', to: 'client', kind: 'tcp', tag: 'SYN-ACK' },
];
const TLS_OK: Hop[] = [
  { from: 'client', to: 'edge', kind: 'tls', tag: 'ClientHello (SNI)' },
  { from: 'edge', to: 'client', kind: 'tls', tag: 'cert ✓ · Finished' },
];
const GET: Hop = { from: 'client', to: 'edge', kind: 'http', tag: 'GET /orders' };

export const SYMPTOMS: Symptom[] = [
  {
    id: 'ok',
    button: 'Healthy',
    node: null,
    layer: null,
    hops: [
      ...DNS_OK,
      ...HANDSHAKE,
      ...TLS_OK,
      GET,
      { from: 'edge', to: 'app', kind: 'http', tag: 'proxy → :8000' },
      { from: 'app', to: 'edge', kind: 'http', tag: '200' },
      { from: 'edge', to: 'client', kind: 'http', tag: 'HTTP/2 200' },
    ],
    verdict:
      'Every layer answered: name → address, SYN → SYN-ACK, certificate verified, request proxied to the app and back. This is the path every other button breaks at one point.',
    evidence: `$ curl -s -o /dev/null -w 'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer}\\n' https://api.example.com/orders
dns=0.004 tcp=0.031 tls=0.072 ttfb=0.148`,
  },
  {
    id: 'nxdomain',
    button: 'NXDOMAIN',
    node: 'dns',
    layer: 'dns',
    hops: [
      { from: 'client', to: 'dns', kind: 'dns', tag: 'A? api.exmaple.com' },
      { from: 'dns', to: 'client', kind: 'err', tag: 'NXDOMAIN' },
    ],
    verdict:
      'The resolver says the name does not exist. Not one TCP packet was sent — the server, firewall and app are irrelevant. Look for a typo, a missing record, or a private zone this resolver can’t see.',
    evidence: `$ curl https://api.exmaple.com
curl: (6) Could not resolve host: api.exmaple.com
$ dig api.exmaple.com
;; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 4012`,
  },
  {
    id: 'timeout',
    button: 'Timeout',
    node: 'fw',
    layer: 'route',
    hops: [...DNS_OK, ...SYN.slice(0, 1), { ...SYN[1], drop: true }],
    verdict:
      'DNS worked. The SYN was silently dropped — here by a security group with no rule for your source. No answer at all comes back, so the client retransmits SYN (1 s, 2 s, 4 s …) until it gives up. A timeout says “something ate the packet”, not “the server is down”.',
    evidence: `$ nc -vz -w 3 api.example.com 443
nc: connect to api.example.com port 443 (tcp) timed out: Operation now in progress
$ sudo tcpdump -ni any 'tcp port 443'
10:02:11.10 IP 10.0.1.20.51514 > 203.0.113.10.443: Flags [S], seq 1734…
10:02:12.13 IP 10.0.1.20.51514 > 203.0.113.10.443: Flags [S], seq 1734…   ← same SYN, no reply`,
  },
  {
    id: 'refused',
    button: 'Refused',
    node: 'edge',
    layer: 'tcp',
    hops: [
      ...DNS_OK,
      ...SYN,
      { from: 'fw', to: 'edge', kind: 'tcp', tag: 'SYN' },
      { from: 'edge', to: 'client', kind: 'err', tag: 'RST' },
    ],
    verdict:
      'The SYN reached the host and its kernel answered RST at once: nothing is listening on :443 (nginx is down, or bound to 127.0.0.1). The path is fine — the problem is on the box. (A firewall set to REJECT instead of DROP can also produce “refused”.)',
    evidence: `$ curl https://api.example.com
curl: (7) Failed to connect to api.example.com port 443 after 31 ms: Couldn't connect to server
$ ss -tlnp | grep 443          # on the server
LISTEN 0 511 127.0.0.1:443 0.0.0.0:*  users:(("nginx",pid=912,fd=6))`,
  },
  {
    id: 'reset',
    button: 'Reset',
    node: 'edge',
    layer: 'tcp',
    hops: [...DNS_OK, ...HANDSHAKE, ...TLS_OK, GET, { from: 'edge', to: 'client', kind: 'err', tag: 'RST mid-request' }],
    verdict:
      'The connection WAS established, then the far side sent RST. Usually the process holding it died (crash, OOM kill, deploy without draining), or a load balancer / NAT dropped an idle connection and RSTs the next packet on it. tcpdump tells you which IP sent the RST.',
    evidence: `$ curl https://api.example.com/orders
curl: (56) Recv failure: Connection reset by peer
$ sudo tcpdump -ni any 'tcp[tcpflags] & tcp-rst != 0'
10:14:03.52 IP 203.0.113.10.443 > 10.0.1.20.51514: Flags [R], seq 98211…`,
  },
  {
    id: 'tls',
    button: 'TLS error',
    node: 'edge',
    layer: 'tls',
    hops: [
      ...DNS_OK,
      ...HANDSHAKE,
      { from: 'client', to: 'edge', kind: 'tls', tag: 'ClientHello (SNI)' },
      { from: 'edge', to: 'client', kind: 'err', tag: 'cert: leaf only, no intermediate' },
    ],
    verdict:
      'TCP connected, then the client rejected the certificate chain. Here the server sends its leaf cert without the intermediate — browsers often patch that up from cache, so “it works in Chrome” while curl, Python and Java fail.',
    evidence: `$ curl https://api.example.com
curl: (60) SSL certificate problem: unable to get local issuer certificate
$ openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null
Verify return code: 21 (unable to verify the first certificate)`,
  },
  {
    id: 'bad-gateway',
    button: '502',
    node: 'app',
    layer: 'http',
    hops: [
      ...DNS_OK,
      ...HANDSHAKE,
      ...TLS_OK,
      GET,
      { from: 'edge', to: 'app', kind: 'http', tag: 'proxy → :8000' },
      { from: 'app', to: 'edge', kind: 'err', tag: 'RST (refused)' },
      { from: 'edge', to: 'client', kind: 'err', tag: 'HTTP/2 502' },
    ],
    verdict:
      'Everything up to HTTP worked — you got a real HTTP response. The proxy could not reach its upstream: the app on :8000 refused (it is down). 502 = upstream refused/reset/garbage; 504 = upstream too slow. The proxy’s error log names the upstream.',
    evidence: `$ curl -sv https://api.example.com/orders 2>&1 | grep '^<'
< HTTP/2 502
< server: nginx
$ tail /var/log/nginx/error.log
connect() failed (111: Connection refused) while connecting to upstream, upstream: "http://127.0.0.1:8000/orders"`,
  },
];
