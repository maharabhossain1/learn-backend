/**
 * Deterministic, tick-based TCP sender/receiver used by the 3D scene.
 * 8 segments × 500 bytes from ISN 1000, window 4 segments, one-way delay F ticks.
 * Cumulative ACKs, out-of-order buffering, fast retransmit on 3 dup ACKs, RTO.
 */

export const N = 8;
export const MSS = 500;
export const ISN = 1000;
export const W = 4;
export const F = 3;
const RTO = 8;

export const seqOf = (i: number) => ISN + i * MSS;

export type Drop = 'none' | 'middle' | 'last';
export const DROP_INDEX: Record<Drop, number> = { none: -1, middle: 1, last: N - 1 };

export type Pkt = {
  id: number;
  kind: 'data' | 'ack';
  value: number; // seq for data, ack number for ack
  t0: number;
  t1: number;
  lost: boolean;
  retx: boolean;
};

export type Snapshot = {
  base: number; // first un-ACKed segment index
  next: number; // next segment index to send
  expected: number; // receiver's next expected segment index
  buffered: number[]; // out-of-order segment indices held by the receiver
  dup: number;
  events: string[];
};

export type Timeline = { pkts: Pkt[]; snaps: Snapshot[]; end: number };

export function simulate(drop: Drop): Timeline {
  const dropIdx = DROP_INDEX[drop];
  const pkts: Pkt[] = [];
  const snaps: Snapshot[] = [];
  let base = 0;
  let next = 0;
  let expected = 0;
  const buffered = new Set<number>();
  let dup = 0;
  let timer = 0;
  let fastRetxFor = -1;
  let end = 0;
  const send = (kind: Pkt['kind'], value: number, t: number, lost = false, retx = false) =>
    pkts.push({ id: pkts.length, kind, value, t0: t, t1: t + F, lost, retx });

  for (let t = 0; t < 60; t++) {
    const ev: string[] = [];
    // receiver: data arriving now
    for (const p of pkts.filter(p => p.kind === 'data' && p.t1 === t && !p.lost)) {
      const i = (p.value - ISN) / MSS;
      if (i === expected) {
        const how = buffered.size
          ? 'fills the hole'
          : p.retx
            ? '(retransmitted) arrives'
            : 'arrives in order';
        expected++;
        while (buffered.delete(expected)) expected++;
        ev.push(
          `Receiver: ${p.value} ${how} → app now has bytes up to ${seqOf(expected) - 1} · sends ACK ${seqOf(expected)}`,
        );
      } else if (i > expected) {
        buffered.add(i);
        ev.push(
          `Receiver: ${p.value} arrives, but ${seqOf(expected)} is missing → held in the buffer, app gets nothing · repeats ACK ${seqOf(expected)}`,
        );
      } else ev.push(`Receiver: duplicate ${p.value} discarded · ACK ${seqOf(expected)}`);
      send('ack', seqOf(expected), t);
    }
    // sender: ACKs arriving now
    for (const p of pkts.filter(p => p.kind === 'ack' && p.t1 === t)) {
      const a = (p.value - ISN) / MSS;
      if (a > base) {
        base = a;
        dup = 0;
        timer = t;
        ev.push(
          base >= N
            ? `Sender: ACK ${p.value} — every byte confirmed`
            : `Sender: ACK ${p.value} → window slides to ${seqOf(base)}–${seqOf(Math.min(base + W, N)) - 1}`,
        );
      } else if (a === base && base < next) {
        dup++;
        ev.push(`Sender: duplicate ACK ${p.value} (#${dup})`);
        if (dup === 3 && fastRetxFor !== base) {
          fastRetxFor = base;
          timer = t;
          send('data', seqOf(base), t, false, true);
          ev.push(`Sender: 3 duplicate ACKs → fast retransmit ${seqOf(base)} (no timeout wait)`);
        }
      }
    }
    // retransmission timeout
    if (base < next && t - timer >= RTO) {
      timer = t;
      send('data', seqOf(base), t, false, true);
      ev.push(`Sender: no ACK for ${seqOf(base)} within the timeout (RTO) → retransmit it`);
    }
    // send one new segment per tick if the window allows
    if (next < N && next < base + W) {
      if (base === next) timer = t;
      const lost = next === dropIdx;
      send('data', seqOf(next), t, lost);
      ev.push(`Sender: sends ${seqOf(next)} (bytes ${seqOf(next)}–${seqOf(next + 1) - 1})`);
      next++;
    }
    for (const p of pkts.filter(p => p.lost && p.t0 + 1 === t))
      ev.push(`Network: ${p.value} is dropped by a congested router`);
    if (ev.length === 0 && base < next)
      ev.push(
        next < N
          ? 'Sender: window is full — waiting for ACKs before sending more'
          : `Sender: waiting for ACK of ${seqOf(base)} — retransmission timer running`,
      );
    snaps.push({
      base,
      next,
      expected,
      buffered: [...buffered].sort((a, b) => a - b),
      dup,
      events: ev,
    });
    if (base >= N) {
      end = t;
      break;
    }
  }
  return { pkts, snaps, end };
}
