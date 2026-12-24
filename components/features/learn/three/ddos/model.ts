/**
 * Pure model for the DDoS scene: which resource each attack exhausts, and
 * which defence absorbs it. Levels are 0..1 (1 = exhausted).
 */

export type Attack = 'none' | 'syn' | 'reflect' | 'http';
export type Defenses = { synCookies: boolean; scrubbing: boolean; rateLimit: boolean };

export type Meter = 'link' | 'backlog' | 'workers';

export type Verdict = {
  levels: Record<Meter, number>;
  /** Share of legitimate requests that still succeed, 0..1 */
  legitOk: number;
  /** Where attack packets stop: at the edge, at the server door (dropped/429), or nowhere */
  stoppedAt: 'edge' | 'server' | 'none';
  note: string;
};

export const ATTACKS: Record<Attack, { label: string; klass: string; packet: string }> = {
  none: { label: 'No attack', klass: '—', packet: '' },
  syn: { label: 'SYN flood', klass: 'protocol / state exhaustion', packet: 'SYN, spoofed src' },
  reflect: {
    label: 'DNS reflection',
    klass: 'volumetric',
    packet: '~60 B query → ~3 KB answer',
  },
  http: {
    label: 'HTTP flood',
    klass: 'application layer',
    packet: 'GET /search?q=<random>',
  },
};

export const METERS: Record<Meter, string> = {
  link: 'uplink Gbps',
  backlog: 'SYN backlog',
  workers: 'app workers',
};

const BASE: Record<Meter, number> = { link: 0.12, backlog: 0.08, workers: 0.22 };

export function evaluate(attack: Attack, d: Defenses): Verdict {
  const levels = { ...BASE };
  if (attack === 'none')
    return {
      levels,
      legitOk: 1,
      stoppedAt: 'none',
      note: 'Normal day: a trickle of users, every meter well below its limit.',
    };

  if (attack === 'syn') {
    levels.link = 0.3;
    if (d.scrubbing)
      return {
        levels,
        legitOk: 1,
        stoppedAt: 'edge',
        note: 'The scrubbing edge completes or drops handshakes itself; only real connections are passed to the origin.',
      };
    if (d.synCookies)
      return {
        levels,
        legitOk: 1,
        stoppedAt: 'server',
        note: 'SYN cookies: the server stores nothing for a half-open connection — the state is encoded in its SYN-ACK sequence number. Spoofed SYNs never ACK, so they cost almost nothing.',
      };
    levels.backlog = 1;
    return {
      levels,
      legitOk: 0.1,
      stoppedAt: 'none',
      note: `The backlog of half-open connections is full. Real users' SYNs are dropped and they time out — while the link is barely busy.${d.rateLimit ? ' Your per-IP rate limiter never sees these: it runs after the handshake, and the sources are spoofed.' : ''}`,
    };
  }

  if (attack === 'reflect') {
    levels.workers = 0.18;
    if (d.scrubbing)
      return {
        levels,
        legitOk: 1,
        stoppedAt: 'edge',
        note: 'Anycast spreads the flood across many edge sites with terabits of capacity, and the scrubber drops DNS answers you never asked for. Your uplink only carries clean traffic.',
      };
    levels.link = 1;
    return {
      levels,
      legitOk: 0.05,
      stoppedAt: 'none',
      note: `Your uplink is saturated before a single packet reaches your code.${d.synCookies || d.rateLimit ? ' SYN cookies and rate limiting run on the server — they cannot un-fill the pipe in front of it.' : ' Only capacity upstream of you helps here.'}`,
    };
  }

  // http flood
  levels.link = 0.4;
  if (d.rateLimit)
    return {
      levels: { ...levels, workers: 0.38 },
      legitOk: 0.97,
      stoppedAt: 'server',
      note: `Each bot exceeds its token bucket and gets a cheap 429 before reaching the expensive search query.${d.scrubbing ? ' The edge still forwards cache misses, but the limiter catches them.' : ''} A larger botnet sending slowly per IP would need per-user limits and bot scoring too.`,
    };
  levels.workers = 1;
  return {
    levels,
    legitOk: 0.15,
    stoppedAt: 'none',
    note: d.scrubbing
      ? 'The CDN is in front, but every request has a fresh ?q= value — each one is a cache miss and is passed to the origin. These are complete, valid HTTP requests from real IPs: nothing for a volumetric scrubber to drop.'
      : `Every worker is busy running an expensive search. Real users queue and time out.${d.synCookies ? ' SYN cookies do nothing: these bots complete real handshakes.' : ''}`,
  };
}
