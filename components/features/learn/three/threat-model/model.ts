import { SCENE_COLORS } from '@/components/features/learn/three/scene-canvas';

export type Vec3 = [number, number, number];

export type ZoneId = 'internet' | 'edge' | 'app' | 'data';
export type NodeId =
  | 'browser'
  | 'provider'
  | 'admin'
  | 'ci'
  | 'cdn'
  | 'lb'
  | 'bastion'
  | 'app'
  | 'worker'
  | 'db'
  | 'redis'
  | 'queue';

export const ZONES: Record<ZoneId, { label: string; x: number; w: number; color: string }> = {
  internet: { label: 'Internet · untrusted', x: -5.3, w: 2.5, color: SCENE_COLORS.danger },
  edge: { label: 'Edge / DMZ', x: -2.3, w: 2.3, color: SCENE_COLORS.cyan },
  app: { label: 'App tier', x: 0.5, w: 2.3, color: SCENE_COLORS.accent },
  data: { label: 'Data tier', x: 3.3, w: 2.3, color: SCENE_COLORS.success },
};

/** `inside` = runs on your network (counts toward the blast radius). */
export const NODES: Record<
  NodeId,
  { label: string; sub: string; zone: ZoneId; pos: Vec3; inside: boolean }
> = {
  browser: {
    label: 'Browser',
    sub: 'users',
    zone: 'internet',
    pos: [-5.3, 1.55, 0],
    inside: false,
  },
  provider: {
    label: 'Payments',
    sub: 'webhook sender',
    zone: 'internet',
    pos: [-5.3, 0.5, 0],
    inside: false,
  },
  admin: {
    label: 'Admin laptop',
    sub: 'SSH',
    zone: 'internet',
    pos: [-5.3, -0.55, 0],
    inside: false,
  },
  ci: { label: 'CI/CD', sub: 'deploy keys', zone: 'internet', pos: [-5.3, -1.6, 0], inside: false },
  cdn: { label: 'CDN', sub: 'provider-run', zone: 'edge', pos: [-2.3, 1.45, 0], inside: false },
  lb: { label: 'Load balancer', sub: 'TLS ends', zone: 'edge', pos: [-2.3, 0.35, 0], inside: true },
  bastion: { label: 'Bastion', sub: 'SSH jump', zone: 'edge', pos: [-2.3, -1.3, 0], inside: true },
  app: { label: 'App server', sub: 'API', zone: 'app', pos: [0.5, 0.9, 0], inside: true },
  worker: { label: 'Worker', sub: 'jobs', zone: 'app', pos: [0.5, -1.0, 0], inside: true },
  db: { label: 'Postgres', sub: 'PII, orders', zone: 'data', pos: [3.3, 1.45, 0], inside: true },
  redis: { label: 'Redis', sub: 'sessions', zone: 'data', pos: [3.3, 0.25, 0], inside: true },
  queue: { label: 'Queue', sub: 'jobs', zone: 'data', pos: [3.3, -1.0, 0], inside: true },
};

export const NODE_IDS = Object.keys(NODES) as NodeId[];
export const INSIDE = NODE_IDS.filter(n => NODES[n].inside);

/** Data flows: `from` opens the connection. `cred` = a credential path, not a packet path. */
export const FLOWS: Array<{ from: NodeId; to: NodeId; cred?: boolean }> = [
  { from: 'browser', to: 'cdn' },
  { from: 'cdn', to: 'lb' },
  { from: 'provider', to: 'lb' },
  { from: 'lb', to: 'app' },
  { from: 'app', to: 'db' },
  { from: 'app', to: 'redis' },
  { from: 'app', to: 'queue' },
  { from: 'worker', to: 'queue' },
  { from: 'worker', to: 'db' },
  { from: 'admin', to: 'bastion' },
  { from: 'bastion', to: 'app' },
  { from: 'bastion', to: 'worker' },
  { from: 'ci', to: 'app', cred: true },
  { from: 'ci', to: 'worker', cred: true },
];

export const flowKey = (f: { from: NodeId; to: NodeId }) => `${f.from}>${f.to}`;

export type Stride = 'S' | 'T' | 'R' | 'I' | 'D' | 'E';

export const STRIDE: Record<
  Stride,
  {
    name: string;
    property: string;
    nodes: Partial<Record<NodeId, string>>;
    flows: string[];
  }
> = {
  S: {
    name: 'Spoofing',
    property: 'authenticity',
    nodes: {
      provider: 'Forged webhook — the handler never verifies the HMAC signature',
      browser: 'Stolen session cookie or credential stuffing on /login',
      admin: 'Stolen SSH private key logs in as the admin',
    },
    flows: ['provider>lb', 'browser>cdn', 'admin>bastion'],
  },
  T: {
    name: 'Tampering',
    property: 'integrity',
    nodes: {
      ci: 'Poisoned dependency or build step ships attacker code',
      cdn: 'Cache poisoning serves altered content to everyone',
      queue: 'Anyone who can reach the queue can publish fake jobs',
      db: 'SQL injection rewrites rows',
    },
    flows: ['ci>app', 'ci>worker', 'app>queue'],
  },
  R: {
    name: 'Repudiation',
    property: 'non-repudiation',
    nodes: {
      app: 'A refund was issued — no audit log says by whom',
      bastion: 'Everyone shares the "ubuntu" login, so who ran DROP TABLE?',
      provider: 'No stored event IDs — you cannot prove which webhooks arrived',
    },
    flows: ['admin>bastion'],
  },
  I: {
    name: 'Information disclosure',
    property: 'confidentiality',
    nodes: {
      redis: 'Bound to 0.0.0.0 with no AUTH — sessions readable',
      cdn: 'A private API response gets cached and served publicly',
      ci: 'Secrets echoed into build logs',
      db: 'Backups or replicas copied somewhere less protected',
    },
    flows: ['app>db', 'app>redis'],
  },
  D: {
    name: 'Denial of service',
    property: 'availability',
    nodes: {
      lb: 'Request flood or slow-loris holds every connection',
      app: 'Expensive search endpoint with no rate limit',
      queue: 'A backlog flood starves the real jobs',
      db: 'Connection pool exhaustion takes every request down',
    },
    flows: ['browser>cdn', 'cdn>lb'],
  },
  E: {
    name: 'Elevation of privilege',
    property: 'authorization',
    nodes: {
      app: 'IDOR: /orders/124 belongs to someone else, and it loads',
      worker: 'Unsafe deserialization (pickle) turns a job into code exec',
      bastion: 'Passwordless sudo for every engineer',
      ci: 'A pull-request pipeline can read production deploy keys',
    },
    flows: ['lb>app', 'bastion>app'],
  },
};

export const STRIDE_KEYS = Object.keys(STRIDE) as Stride[];

export type BreachOrigin = 'app' | 'worker' | 'admin' | 'ci';
export const BREACH_ORIGINS: BreachOrigin[] = ['app', 'worker', 'admin', 'ci'];

/** What the attacker can reach in one more step, and how far away it is (1 or 2). */
export type Reach = { node: NodeId; depth: number; via: NodeId };

export function blastRadius(origin: BreachOrigin, segmented: boolean): Reach[] {
  if (origin === 'ci') {
    // Deploy keys: whatever CI can ship runs with the app's own credentials.
    // That is a credential path — no firewall rule is involved.
    const first: Reach[] = [
      { node: 'app', depth: 1, via: 'ci' },
      { node: 'worker', depth: 1, via: 'ci' },
    ];
    const second: Reach[] = (['db', 'redis', 'queue'] as NodeId[]).map(node => ({
      node,
      depth: 2,
      via: node === 'redis' ? 'app' : node === 'queue' ? 'worker' : 'app',
    }));
    return [...first, ...second];
  }
  if (!segmented) {
    // Flat network (or a VPN that lands you in it): every internal host, every port.
    return INSIDE.filter(n => n !== origin).map(node => ({ node, depth: 1, via: origin }));
  }
  // Segmented: only the connections this node is allowed to open.
  return FLOWS.filter(f => f.from === origin && !f.cred).map(f => ({
    node: f.to,
    depth: 1,
    via: origin,
  }));
}

export const BREACH_TEXT: Record<BreachOrigin, { flat: string; seg: string }> = {
  app: {
    flat: 'Code exec on the app server. The network is flat, so the attacker can now probe every internal host on every port — the bastion, the load balancer, the worker, all three data stores.',
    seg: 'Same bug, segmented network: the app may only open connections to Postgres, Redis and the queue. Those are still exposed (with the app’s own credentials), but the bastion and worker are not one hop away.',
  },
  worker: {
    flat: 'A poisoned job gave the attacker the worker. Flat network: everything internal is in reach, including Redis, which the worker never needed to talk to.',
    seg: 'Segmented: the worker can reach only what it actually uses — the queue and Postgres. Redis and the app tier stay behind a boundary.',
  },
  admin: {
    flat: 'A phished admin laptop on a VPN into a flat network is effectively inside the data tier.',
    seg: 'Segmented: the laptop can only reach the bastion, which demands MFA and short-lived SSH certificates. One more control stands between the attacker and the servers.',
  },
  ci: {
    flat: 'CI holds deploy keys. Whatever it ships runs as the app and worker — and then uses their database credentials. Segmentation does nothing here: this path is a credential, not a packet.',
    seg: 'Still the same: segmentation cannot stop a legitimate deploy. Short-lived OIDC credentials, protected branches, required reviews and signed artifacts are the controls for this path.',
  },
};
