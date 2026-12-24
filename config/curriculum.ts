export type Lesson = {
  slug: string;
  title: string;
  description: string;
  ready: boolean;
};

export type Section = {
  slug: string;
  title: string;
  lessons: Lesson[];
};

/**
 * A track groups related sections (e.g. Databases = SQL + NoSQL + capstone).
 * Lesson URLs stay /learn/<section>/<lesson>; tracks only drive navigation.
 * Add a new track here, then list its section slugs in order.
 */
export type Track = {
  slug: string;
  title: string;
  tagline: string;
  sections: string[];
};

export const tracks: Track[] = [
  {
    slug: 'networking',
    title: 'Networking',
    tagline: 'Packets, protocols and infrastructure — then build them from a raw socket.',
    sections: ['networking', 'networking-lab'],
  },
  {
    slug: 'network-security',
    title: 'Network Security',
    tagline:
      'Think like an attacker, defend like an engineer — every attack paired with how to detect and stop it.',
    sections: ['netsec'],
  },
  {
    slug: 'databases',
    title: 'Databases',
    tagline:
      'PostgreSQL inside-out, MongoDB, and a production capstone built milestone by milestone.',
    sections: ['databases', 'nosql', 'capstone'],
  },
  {
    slug: 'backend-thinking',
    title: 'Backend Thinking',
    tagline:
      'How senior engineers find the bugs that matter — security, concurrency and money flows.',
    sections: ['backend-thinking'],
  },
];

/** Shown on the home page as "planned" — move into `tracks` once a section exists. */
export const plannedTracks = ['System Design', 'Coding Interview Patterns', 'Operating Systems'];

export const curriculum: Section[] = [
  {
    slug: 'networking',
    title: 'Protocols & Infrastructure',
    lessons: [
      // ── Layer 1–4 Foundations ──────────────────────────────────────────
      {
        slug: 'osi-model',
        title: 'The OSI Model',
        description: 'The 7-layer map of how data moves — with live encapsulation.',
        ready: true,
      },
      {
        slug: 'ip-addressing',
        title: 'IP & Addressing',
        description: 'IPv4 addresses, binary octets, subnets and CIDR — interactively.',
        ready: true,
      },
      {
        slug: 'tcp',
        title: 'TCP',
        description: 'Handshakes, reliability, ordering — watch every packet.',
        ready: true,
      },
      {
        slug: 'udp',
        title: 'UDP',
        description: 'Fire-and-forget datagrams, and why Discord and games love them.',
        ready: true,
      },
      {
        slug: 'tls',
        title: 'TLS',
        description: 'How HTTPS earns the lock icon — the TLS 1.3 handshake, animated.',
        ready: true,
      },
      {
        slug: 'https-setup-costs',
        title: 'HTTPS Setup Costs',
        description:
          'TLS 1.2 vs 1.3, QUIC, TCP Fast Open, and 0-RTT — every way to establish HTTPS, and their real round-trip cost.',
        ready: true,
      },
      // ── Name Resolution & Application Layer ───────────────────────────
      {
        slug: 'dns',
        title: 'DNS',
        description: 'The internet phonebook: resolvers, root servers, caching.',
        ready: true,
      },
      {
        slug: 'http',
        title: 'HTTP/1.1 → HTTP/3',
        description: 'The protocol backends speak, and how it evolved.',
        ready: true,
      },
      {
        slug: 'websocket',
        title: 'WebSocket',
        description:
          'HTTP upgrade, frame masking, backpressure, sticky sessions, and the CSRF risk most teams miss.',
        ready: true,
      },
      // ── Infrastructure & Operations ────────────────────────────────────
      {
        slug: 'nat-firewalls',
        title: 'NAT & Firewalls',
        description: 'Private networks, port forwarding, connection tracking.',
        ready: true,
      },
      {
        slug: 'proxies',
        title: 'Proxies',
        description:
          'Forward vs reverse proxy, HTTP CONNECT tunneling, SOCKS5, X-Forwarded-For trust, and MITM debugging.',
        ready: true,
      },
      {
        slug: 'load-balancing',
        title: 'Load Balancing',
        description: 'L4 vs L7, algorithms, health checks, real-world topologies.',
        ready: true,
      },
      {
        slug: 'container-networking',
        title: 'Container Networking',
        description: 'Bridges, overlays, service meshes — how containers talk.',
        ready: true,
      },
      // ── Operational Security ───────────────────────────────────────────
      {
        slug: 'ssh',
        title: 'SSH',
        description:
          'Key exchange, public-key auth, port forwarding, ProxyJump, agent forwarding risk, and hardening.',
        ready: true,
      },
      {
        slug: 'vpn-tunneling',
        title: 'VPN & Tunneling',
        description:
          'WireGuard internals, IPSec modes, split tunneling, and when a SOCKS proxy beats a VPN.',
        ready: true,
      },
      {
        slug: 'cdn-edge',
        title: 'CDN & Edge',
        description:
          'PoPs, anycast routing, cache invalidation, edge compute, and the latency math that drives CDN decisions.',
        ready: true,
      },
      // ── Advanced Protocols ─────────────────────────────────────────────
      {
        slug: 'grpc',
        title: 'gRPC',
        description:
          'Protobuf wire format, 4 call types, load-balancing traps, and when gRPC hurts you.',
        ready: true,
      },
      {
        slug: 'webrtc',
        title: 'WebRTC',
        description:
          'ICE, STUN, TURN, SDP, and the P2P/SFU/MCU topology decision that determines your infra bill.',
        ready: true,
      },
      {
        slug: 'networking-in-production',
        title: 'Networking in Production',
        description:
          'The timeout stack, keep-alive across Node/Django/Rails, where TLS actually terminates, and DNS caching mismatches — what a backend engineer actually touches versus what the framework hides.',
        ready: true,
      },
      // ── Diagnostics & Infrastructure ──────────────────────────────────
      {
        slug: 'icmp-diagnostics',
        title: 'ICMP & Diagnostics',
        description:
          'How ping and traceroute actually work, ICMP message types, TTL, path MTU discovery, and why blocking ICMP breaks things.',
        ready: false,
      },
      {
        slug: 'routing-gateways',
        title: 'Routing & Gateways',
        description:
          'Default gateway, routing tables, static vs dynamic routing, BGP basics, ECMP, and how packets decide which hop to take.',
        ready: false,
      },
      {
        slug: 'dhcp',
        title: 'DHCP',
        description:
          'DORA handshake, lease lifecycle, DHCP relay, option 82, DHCP snooping, and what happens when the server is down.',
        ready: false,
      },
      {
        slug: 'network-debugging',
        title: 'Network Debugging Tools',
        description:
          'tcpdump, Wireshark, ss, dig/nslookup, mtr, nmap, curl -v — the complete toolkit for diagnosing live network problems.',
        ready: false,
      },
    ],
  },
  {
    slug: 'netsec',
    title: 'Attack & Defense',
    lessons: [
      {
        slug: 'threat-modeling',
        title: 'Threat Modeling a Network',
        description:
          'Attack surface, trust zones and data flows — STRIDE on a real backend diagram before touching a tool.',
        ready: false,
      },
      {
        slug: 'recon-and-scanning',
        title: 'Recon & Port Scanning',
        description:
          'How SYN, connect and UDP scans work, what open/closed/filtered really mean, and what defenders see in their logs.',
        ready: false,
      },
      {
        slug: 'layer2-attacks',
        title: 'Layer 2 Attacks: ARP, MAC & VLAN',
        description:
          'ARP spoofing, MAC flooding and VLAN hopping on the local network — and DAI, port security and DHCP snooping that stop them.',
        ready: false,
      },
      {
        slug: 'dns-attacks',
        title: 'DNS Attacks & DNSSEC',
        description:
          'Cache poisoning, the Kaminsky attack, DNS tunneling for exfiltration, and what DNSSEC, DoT and DoH actually protect.',
        ready: false,
      },
      {
        slug: 'tls-interception',
        title: 'TLS Interception & PKI Trust',
        description:
          'How MITM works, why certificate validation is the whole game, corporate TLS inspection, HSTS, downgrade attacks and CT logs.',
        ready: false,
      },
      {
        slug: 'ddos',
        title: 'DDoS: Floods, Amplification & Mitigation',
        description:
          'Volumetric, protocol and application-layer attacks, SYN cookies, reflection/amplification, and how scrubbing and rate limits absorb them.',
        ready: false,
      },
      {
        slug: 'ssrf-cloud-metadata',
        title: 'SSRF & Cloud Metadata',
        description:
          'When your server fetches URLs for users: reaching 169.254.169.254, internal services, IMDSv2 and egress controls.',
        ready: false,
      },
      {
        slug: 'request-smuggling',
        title: 'HTTP Request Smuggling',
        description:
          'Content-Length vs Transfer-Encoding desync between proxy and backend, and how to make every hop parse the same request.',
        ready: false,
      },
      {
        slug: 'segmentation-zero-trust',
        title: 'Segmentation & Zero Trust',
        description:
          'DMZs, VLANs, security groups, microsegmentation and mTLS — limiting blast radius when something is already breached.',
        ready: false,
      },
      {
        slug: 'ids-and-flow-logs',
        title: 'Detection: IDS, Flow Logs & Zeek',
        description:
          'Signature vs anomaly detection, Suricata and Zeek, VPC flow logs, and which network signals actually catch intrusions.',
        ready: false,
      },
      {
        slug: 'packet-forensics',
        title: 'Packet Forensics',
        description:
          'Reading a capture after an incident: following streams, spotting beaconing and exfiltration, and building a timeline.',
        ready: false,
      },
      {
        slug: 'wireless-security',
        title: 'Wi-Fi Security',
        description:
          'WPA2 vs WPA3 handshakes, evil twins, deauthentication, and 802.1X/EAP for networks you are responsible for.',
        ready: false,
      },
    ],
  },
  {
    slug: 'networking-lab',
    title: 'Build It From Scratch',
    lessons: [
      {
        slug: 'raw-tcp-echo-server',
        title: 'Raw TCP: Build an Echo Server',
        description:
          'socket(), bind(), listen(), accept() in Python — the blocking accept loop, and why byte streams have no built-in message boundaries.',
        ready: false,
      },
      {
        slug: 'http-server-from-a-socket',
        title: 'HTTP/1.1 From a Raw Socket',
        description:
          'Parse a request line and headers off raw bytes, write a valid HTTP/1.1 response by hand, and implement Content-Length framing and keep-alive.',
        ready: false,
      },
      {
        slug: 'websocket-handshake-by-hand',
        title: 'WebSocket Handshake, By Hand',
        description:
          'Detect the Upgrade request, compute Sec-WebSocket-Accept with SHA-1 and the magic GUID, and parse/write WS frames on the same socket.',
        ready: false,
      },
      {
        slug: 'build-a-reverse-proxy',
        title: 'Build a Reverse Proxy',
        description:
          "Node's net module: accept a client, connect upstream, pipe bytes both ways, and rewrite Host and X-Forwarded-For.",
        ready: false,
      },
      {
        slug: 'tls-termination-by-hand',
        title: 'TLS Termination, By Hand',
        description:
          'Generate a self-signed cert with openssl, terminate TLS at your proxy, forward plaintext upstream, and inspect the handshake with openssl s_client.',
        ready: false,
      },
    ],
  },
  {
    slug: 'databases',
    title: 'SQL & PostgreSQL',
    lessons: [
      {
        slug: 'sql-foundations',
        title: 'SQL Foundations',
        description: 'Joins, aggregation, subqueries, CTEs and set operations — with practice.',
        ready: true,
      },
      {
        slug: 'postgres-architecture',
        title: 'PostgreSQL Architecture',
        description: 'Processes, shared buffers, pages and TOAST — how Postgres actually runs.',
        ready: true,
      },
      {
        slug: 'wal-durability',
        title: 'WAL & Durability',
        description: 'Write-ahead logging, fsync, checkpoints — why COMMIT survives a crash.',
        ready: true,
      },
      {
        slug: 'mvcc-vacuum',
        title: 'MVCC & Vacuum',
        description: 'Row versions, dead tuples, bloat and wraparound — visualized.',
        ready: true,
      },
      {
        slug: 'transactions-isolation',
        title: 'Transactions & Isolation',
        description: 'ACID, isolation levels and real anomalies — race two transactions yourself.',
        ready: true,
      },
      {
        slug: 'locks-deadlocks',
        title: 'Locks & Deadlocks',
        description: 'Row locks, FOR UPDATE, SKIP LOCKED queues and deadlock forensics.',
        ready: true,
      },
      {
        slug: 'indexing',
        title: 'Indexing',
        description: 'Walk a B-tree yourself; partial, covering, GIN and BRIN — and when not to.',
        ready: true,
      },
      {
        slug: 'query-performance',
        title: 'Query Performance',
        description: 'EXPLAIN, scan types, planner statistics and pagination that scales.',
        ready: true,
      },
      {
        slug: 'schema-design',
        title: 'Schema Design',
        description: 'Normalization to 3NF, design patterns, and when to denormalize.',
        ready: true,
      },
      {
        slug: 'scaling',
        title: 'Scaling Databases',
        description: 'The 7 strategies: caching, partitioning, sharding, replicas, OLTP/OLAP.',
        ready: true,
      },
      {
        slug: 'scaling-real-world',
        title: 'Scaling in the Real World',
        description:
          'How Instagram, Notion, Shopify, Discord and Figma actually scaled — mapped to the 7 strategies.',
        ready: true,
      },
      {
        slug: 'advanced-postgres',
        title: 'Advanced PostgreSQL',
        description:
          'JSONB, full-text search, window functions, lateral joins, materialized views.',
        ready: true,
      },
      {
        slug: 'orm-patterns',
        title: 'ORM Patterns & Pitfalls',
        description: 'N+1, race conditions, idempotency — watch query counts live.',
        ready: true,
      },
      {
        slug: 'migrations',
        title: 'Zero-Downtime Migrations',
        description: "Lock queues, expand/contract, safe backfills — changes that don't page you.",
        ready: true,
      },
      {
        slug: 'replication-ha',
        title: 'Replication & HA',
        description: 'WAL streaming, sync vs async, stale reads, failover — animated.',
        ready: true,
      },
      {
        slug: 'database-security',
        title: 'Database Security',
        description: 'Roles, row-level security, pg_hba, TLS and SQL injection defenses.',
        ready: true,
      },
    ],
  },
  {
    slug: 'nosql',
    title: 'NoSQL & MongoDB',
    lessons: [
      {
        slug: 'sql-vs-nosql',
        title: 'SQL vs NoSQL: When to Use What',
        description:
          'CAP, BASE, the four NoSQL types — and real decisions from Discord, Netflix, Slack.',
        ready: true,
      },
      {
        slug: 'mongodb-fundamentals',
        title: 'MongoDB Fundamentals & Schema Design',
        description: 'Documents, ObjectId, WiredTiger — and embedding vs referencing done right.',
        ready: true,
      },
      {
        slug: 'mongodb-queries-indexes',
        title: 'Queries, Aggregation & Indexes',
        description:
          'The aggregation pipeline, index types, the ESR rule and pagination that scales.',
        ready: true,
      },
      {
        slug: 'mongodb-at-scale',
        title: 'MongoDB at Scale',
        description:
          'Replica sets, write concerns, sharding, change streams and schema migrations.',
        ready: true,
      },
    ],
  },
  {
    slug: 'capstone',
    title: 'Capstone: Maktabah',
    lessons: [
      {
        slug: 'project-brief',
        title: 'The Project Brief',
        description:
          'Meet Maktabah — the product, the traffic story, and Ticket 0: your dev environment.',
        ready: true,
      },
      {
        slug: 'schema-and-models',
        title: 'Schema & Models',
        description: 'Design 7 tables from product requirements — and defend every constraint.',
        ready: true,
      },
      {
        slug: 'seed-and-endpoints',
        title: 'Seed Data & Naive Endpoints',
        description: 'Five million rows and a working API — slow on purpose, for now.',
        ready: true,
      },
      {
        slug: 'the-n-plus-one-audit',
        title: 'The N+1 Audit',
        description: 'Every endpoint gets a query budget of five. Find and fix every N+1.',
        ready: true,
      },
      {
        slug: 'indexing-and-explain',
        title: 'Indexing & EXPLAIN',
        description: 'p95 under 50ms — pg_stat_statements triage, index strategy, trigram search.',
        ready: true,
      },
      {
        slug: 'races-and-transactions',
        title: 'Races & Transactions',
        description: 'Vote counts drift, streaks double-count — fix the concurrency bugs.',
        ready: true,
      },
      {
        slug: 'caching-and-pooling',
        title: 'Caching & Connection Pooling',
        description: 'Launch day: 40× traffic. Cache-aside, stampedes, and PgBouncer.',
        ready: true,
      },
      {
        slug: 'zero-downtime-migration',
        title: 'Zero-Downtime Migration',
        description: 'Change a 5M-row table live — expand/contract, backfill, lock down roles.',
        ready: true,
      },
      {
        slug: 'replication-and-durability',
        title: 'Replication & Durability',
        description: 'A read replica, the stale-read bug, and durability decisions per workload.',
        ready: true,
      },
      {
        slug: 'partition-or-polyglot',
        title: 'Partition or Go Polyglot',
        description: '100M events projected — partition Postgres, then decide: MongoDB?',
        ready: true,
      },
    ],
  },
  {
    slug: 'backend-thinking',
    title: 'Lessons From a Real Audit',
    lessons: [
      {
        slug: 'trust-boundaries',
        title: 'Think in Trust Boundaries',
        description:
          'Principals, the "every path to the same state" rule, why shipped tokens are public, and proving bugs with failing tests.',
        ready: true,
      },
      {
        slug: 'transactions-that-lie',
        title: 'Transactions That Lie',
        description:
          'Rolled-back attempt counters, check-before-lock races, non-atomic cache counters, and side effects that escape a rollback.',
        ready: true,
      },
      {
        slug: 'money-and-state-machines',
        title: 'Money Flows & State Machines',
        description:
          'One asset, one claim: double payouts, forgotten "open" statuses, stale prices, and derived money computed twice.',
        ready: true,
      },
      {
        slug: 'auth-lifecycle',
        title: 'Auth Lifecycle: OTP, Reset & Tokens',
        description:
          'OTP brute force, reset binding, pre-account takeover via social login, token revocation, and every login door.',
        ready: true,
      },
      {
        slug: 'authorization-in-drf',
        title: 'Authorization in DRF',
        description:
          'Default-deny ViewSets, why queryset scoping is not authorization, writable fields as privileges, nested leaks.',
        ready: true,
      },
      {
        slug: 'untrusted-edges',
        title: 'Webhooks, Files & Untrusted Input',
        description:
          'Payment callbacks, binding gateway proofs, markup injection beyond HTML, decompression bombs, CSV formulas.',
        ready: true,
      },
      {
        slug: 'production-config',
        title: 'Production Config & the Endpoint Checklist',
        description:
          'Secrets in git, Host headers, fail-open limits, proxies, CI supply chain — and the checklist for every new endpoint.',
        ready: true,
      },
    ],
  },
];

export function lessonPath(sectionSlug: string, lessonSlug: string): string {
  return `/learn/${sectionSlug}/${lessonSlug}`;
}

export function flatLessons(): Array<Lesson & { section: string }> {
  return curriculum.flatMap(s => s.lessons.map(l => ({ ...l, section: s.slug })));
}

export function trackSections(track: Track): Section[] {
  return track.sections
    .map(slug => curriculum.find(s => s.slug === slug))
    .filter((s): s is Section => s !== undefined);
}

export function trackForSection(sectionSlug: string): Track | undefined {
  return tracks.find(t => t.sections.includes(sectionSlug));
}

/** The track owning a /learn/<section>/... path, falling back to the first track. */
export function trackForPath(pathname: string): Track {
  const section = pathname.split('/')[2] ?? '';
  return trackForSection(section) ?? tracks[0];
}
