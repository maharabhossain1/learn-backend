/**
 * Pure model for the ICMP scene: a 6-hop path, traceroute probes with a
 * decrementing TTL, and a path-MTU run across a 1400-byte tunnel link.
 * Simplified on purpose: one probe per TTL (real traceroute sends three) and
 * ICMP replies retrace the forward path (real return paths can differ).
 */

export type Vec3 = [number, number, number];

export const NODES = [
  { name: 'you', ip: '192.168.1.7' },
  { name: 'home router', ip: '192.168.1.1' },
  { name: 'ISP edge', ip: '100.64.0.1' },
  { name: 'ISP core', ip: '203.0.113.9' },
  { name: 'transit', ip: '198.51.100.17' },
  { name: 'DC edge', ip: '198.51.100.254' },
  { name: 'server', ip: '93.184.216.34' },
] as const;

export const LAST = NODES.length - 1;
export const SILENT_HOP = 3;
/** The link from node 3 to node 4 is a tunnel with a smaller MTU */
export const TUNNEL_FROM = 3;
export const TUNNEL_MTU = 1400;
export const WALL = -1;

const RTT = [0, 1.4, 9.8, 12.1, 24.6, 25.3, 25.9];

export function nodePos(i: number): Vec3 {
  if (i === WALL) return [-4.8, 0, 0];
  const x = -5.7 + i * 1.9;
  return [x, 0, -0.9 * Math.sin((Math.PI * i) / LAST)];
}

export type SegKind = 'probe' | 'expire' | 'icmp' | 'icmp-blocked' | 'delivered';

export type Seg = {
  path: number[];
  kind: SegKind;
  tag: string;
  text: string;
  lit?: number;
  done?: () => void;
};

export type Opts = { blockIcmp: boolean; silentHop: boolean };

/** Return path for an ICMP message generated at node `from`. */
function back(from: number, blocked: boolean): number[] {
  const p: number[] = [];
  for (let i = from; i >= (blocked ? 1 : 0); i--) p.push(i);
  if (blocked) p.push(WALL);
  return p;
}

export type TraceRow = { ttl: number; text: string };

/** Segments for one traceroute probe sent with TTL `ttl`, and the output line it produces. */
export function probe(ttl: number, o: Opts): { segs: Seg[]; row: TraceRow; final: boolean } {
  const segs: Seg[] = [];
  for (let k = 1; k <= LAST; k++) {
    const arriving = ttl - (k - 1);
    segs.push({
      path: [k - 1, k],
      kind: 'probe',
      tag: `UDP :${33433 + ttl} · TTL ${arriving}`,
      text:
        k === 1
          ? `Probe ${ttl} leaves with TTL=${ttl}, aimed at the server's high UDP port ${33433 + ttl}.`
          : `${NODES[k - 1].name} decremented TTL to ${arriving} and forwarded it.`,
    });
    if (k === LAST) {
      const blocked = o.blockIcmp;
      segs.push({
        path: back(LAST, blocked),
        kind: blocked ? 'icmp-blocked' : 'icmp',
        tag: 'ICMP 3/3 port unreachable',
        lit: LAST,
        text: blocked
          ? 'The server answers "port unreachable" — and your own firewall eats it. traceroute prints * * * forever.'
          : 'TTL survived to the server. Nothing listens on that UDP port, so it replies ICMP type 3 code 3 (port unreachable): traceroute knows it has arrived.',
      });
      return {
        segs,
        final: !blocked,
        row: { ttl, text: blocked ? '* * *' : `${NODES[LAST].ip}  ${RTT[LAST]} ms` },
      };
    }
    if (ttl - k === 0) {
      const silent = o.silentHop && k === SILENT_HOP;
      segs.push({
        path: [k],
        kind: 'expire',
        tag: 'TTL 0 ✕',
        lit: k,
        text: `${NODES[k].name} decrements TTL ${arriving} → 0. It must discard the packet.`,
      });
      if (silent) {
        segs.push({
          path: [k],
          kind: 'expire',
          tag: 'no reply (rate-limited)',
          lit: k,
          text: `${NODES[k].name} is configured not to send Time Exceeded (or rate-limits it). The probe died, nobody says so: * * *. Traffic *through* it is fine.`,
        });
        return { segs, final: false, row: { ttl, text: '* * *' } };
      }
      segs.push({
        path: back(k, o.blockIcmp),
        kind: o.blockIcmp ? 'icmp-blocked' : 'icmp',
        tag: `ICMP 11/0 from ${NODES[k].ip}`,
        lit: k,
        text: o.blockIcmp
          ? `${NODES[k].name} sends Time Exceeded, but your firewall drops all inbound ICMP. You learn nothing.`
          : `${NODES[k].name} sends ICMP type 11 (Time Exceeded) from its own address. That source IP is hop ${ttl}.`,
      });
      return {
        segs,
        final: false,
        row: { ttl, text: o.blockIcmp ? '* * *' : `${NODES[k].ip}  ${RTT[k]} ms` },
      };
    }
  }
  throw new Error('unreachable');
}

/** Segments for one packet of `size` bytes (DF set) along the path with a 1400-byte tunnel. */
export function pmtuSend(size: number, o: Opts): { segs: Seg[]; learned: boolean } {
  const segs: Seg[] = [];
  const tag = `${size} B · DF`;
  for (let k = 1; k <= LAST; k++) {
    if (k - 1 === TUNNEL_FROM && size > TUNNEL_MTU) {
      segs.push({
        path: [TUNNEL_FROM],
        kind: 'expire',
        tag: `${size} B > ${TUNNEL_MTU} ✕`,
        lit: TUNNEL_FROM,
        text: `The next link only carries ${TUNNEL_MTU}-byte packets and Don't Fragment is set, so ${NODES[TUNNEL_FROM].name} must drop it.`,
      });
      segs.push({
        path: back(TUNNEL_FROM, o.blockIcmp),
        kind: o.blockIcmp ? 'icmp-blocked' : 'icmp',
        tag: `ICMP 3/4 · MTU ${TUNNEL_MTU}`,
        lit: TUNNEL_FROM,
        text: o.blockIcmp
          ? `"Fragmentation needed, MTU ${TUNNEL_MTU}" dies at your firewall. Your kernel never shrinks the packet — it retransmits the same ${size} bytes until the connection times out. A PMTU black hole.`
          : `It sends ICMP type 3 code 4 "fragmentation needed, next-hop MTU ${TUNNEL_MTU}". Your kernel caches PMTU ${TUNNEL_MTU} for this destination and TCP shrinks its segments.`,
      });
      return { segs, learned: !o.blockIcmp };
    }
    segs.push({
      path: [k - 1, k],
      kind: k === LAST ? 'delivered' : 'probe',
      tag,
      lit: k === LAST ? LAST : undefined,
      text:
        k === 1
          ? `A ${size}-byte packet leaves your machine with Don't Fragment set (modern OSes set DF on TCP so PMTU discovery works).`
          : k === LAST
            ? `Delivered. ${size} bytes fit every link${o.blockIcmp ? ' — small packets never needed ICMP, which is why the handshake works and only big transfers hang' : ''}.`
            : k - 1 === TUNNEL_FROM
              ? `${size} ≤ ${TUNNEL_MTU}: it fits through the tunnel.`
              : `Forwarded by ${NODES[k - 1].name}.`,
    });
  }
  return { segs, learned: false };
}
