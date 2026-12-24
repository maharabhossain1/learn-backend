/** Step scripts for the DNS scene: what travels on each hop and what it teaches. */

export type NodeId = 'client' | 'resolver' | 'root' | 'tld' | 'auth';

export const OLD_IP = '93.184.216.34';
export const NEW_IP = '203.0.113.50';
export const HOP_MS = 950;

export type Hop = { from: NodeId; to: NodeId; msg: string; text: string; cache?: boolean };
export type CacheEntry = { ip: string; ttl: number; storedAt: number };

export function coldPath(ip: string, ttl: number): Hop[] {
  return [
    {
      from: 'client',
      to: 'resolver',
      msg: 'A? api.example.com',
      text: 'Your OS asks the resolver exactly one question, then waits for one final answer.',
    },
    {
      from: 'resolver',
      to: 'root',
      msg: 'A? api.example.com',
      text: 'Cache miss. The resolver starts at the root — root server addresses are built into every resolver.',
    },
    {
      from: 'root',
      to: 'resolver',
      msg: 'referral → .com NS',
      text: 'The root doesn\'t know the answer. It only delegates: "ask the .com servers".',
    },
    {
      from: 'resolver',
      to: 'tld',
      msg: 'A? api.example.com',
      text: 'Same question, one level down the tree.',
    },
    {
      from: 'tld',
      to: 'resolver',
      msg: 'referral → ns1.example.com',
      text: '.com returns the NS records your registrar published for example.com — another referral.',
    },
    {
      from: 'resolver',
      to: 'auth',
      msg: 'A? api.example.com',
      text: 'Now the authoritative server — the one that actually holds the zone.',
    },
    {
      from: 'auth',
      to: 'resolver',
      msg: `A ${ip} · TTL ${ttl}`,
      text: `The authoritative answer. The resolver stores it in its cache for ${ttl} s.`,
      cache: true,
    },
    {
      from: 'resolver',
      to: 'client',
      msg: `A ${ip}`,
      text: 'Cold lookup done: three upstream round trips (~50–300 ms). Look up again to see a cache hit.',
    },
  ];
}

export function warmPath(entry: CacheEntry, left: number, authIp: string): Hop[] {
  const stale = entry.ip !== authIp;
  return [
    {
      from: 'client',
      to: 'resolver',
      msg: 'A? api.example.com',
      text: 'Same question to the same resolver…',
    },
    {
      from: 'resolver',
      to: 'client',
      msg: `A ${entry.ip} (cached)`,
      text: stale
        ? `Cache hit — and it's STALE. The authoritative record is now ${authIp}, but nothing tells the resolver. It keeps serving the old IP for ${left} more seconds. That's all "propagation" is.`
        : `Cache hit: answered in ~1 ms with no tree walk. ${left} s of TTL left before the resolver must ask again.`,
    },
  ];
}
