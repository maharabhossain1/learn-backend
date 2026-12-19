/**
 * Deterministic toy model behind the HTTP scene. Times are simulation units
 * (≈ seconds of playback), not real network latencies.
 */

export type Mode = 'h1' | 'h2' | 'h3';
export type StreamId = 'report' | 'css' | 'js';

export const STREAMS: Array<{ id: StreamId; path: string; frames: number; color: string }> = [
  { id: 'report', path: '/report', frames: 6, color: '#a78bfa' },
  { id: 'css', path: '/app.css', frames: 2, color: '#22d3ee' },
  { id: 'js', path: '/app.js', frames: 3, color: '#f472b6' },
];

export const TRAVEL = 1.2; // one-way trip through the tube
const SLOT = 0.3; // the link sends one frame per slot
const RTO = 2 * TRAVEL; // sender notices the loss after ~one round trip, then resends
const LOST_INDEX = 1; // the second /report frame is the unlucky one

export type Frame = {
  key: string;
  stream: StreamId;
  idx: number;
  depart: number;
  arrive: number;
  deliver: number;
  lost: boolean;
  retransmit: boolean;
  /** position in the "held" pile while arrive ≤ t < deliver */
  heldSlot: number;
};

export type Schedule = {
  frames: Frame[];
  done: Record<StreamId, number>;
  lostAt: number | null;
  retransmitArrive: number | null;
  end: number;
};

// When the server has each frame ready, relative to receiving the request.
function readyAt(stream: StreamId, idx: number, slow: boolean): number {
  if (stream === 'report') return slow ? 0.9 * idx : 0;
  return 0;
}

type Draft = Omit<Frame, 'arrive' | 'deliver' | 'heldSlot'>;

function draft(stream: StreamId, idx: number, depart: number, loss: boolean): Draft[] {
  const isLost = loss && stream === 'report' && idx === LOST_INDEX;
  const base: Draft = {
    key: `${stream}-${idx}`,
    stream,
    idx,
    depart,
    lost: isLost,
    retransmit: false,
  };
  if (!isLost) return [base];
  return [
    base,
    { ...base, key: `${stream}-${idx}-rtx`, depart: depart + RTO, lost: false, retransmit: true },
  ];
}

function deliver(drafts: Draft[], mode: Mode): Frame[] {
  const lost = drafts.find(f => f.lost);
  const rtx = drafts.find(f => f.retransmit);
  const rtxArrive = rtx ? rtx.depart + TRAVEL : 0;
  let held = 0;
  return drafts.map(f => {
    const arrive = f.depart + TRAVEL;
    // TCP hands bytes to the app strictly in order across the whole connection;
    // QUIC (HTTP/3) only orders bytes within each stream.
    const blocked =
      !!lost &&
      !f.lost &&
      !f.retransmit &&
      f.depart > lost.depart &&
      arrive < rtxArrive &&
      (mode !== 'h3' || f.stream === lost.stream);
    return {
      ...f,
      arrive,
      deliver: f.retransmit ? rtxArrive : blocked ? rtxArrive : arrive,
      heldSlot: blocked ? held++ : -1,
    };
  });
}

export function buildSchedule(mode: Mode, slow: boolean, loss: boolean): Schedule {
  let drafts: Draft[] = [];

  if (mode === 'h1') {
    // keep-alive, no pipelining: the next request goes out only after the
    // previous response has fully arrived.
    let start = 0;
    for (const s of STREAMS) {
      let cursor = start;
      const mine: Draft[] = [];
      for (let i = 0; i < s.frames; i++) {
        const depart = Math.max(cursor, start + readyAt(s.id, i, slow));
        mine.push(...draft(s.id, i, depart, loss));
        cursor = depart + SLOT;
      }
      drafts.push(...mine);
      const finished = deliver(mine, mode);
      start = Math.max(...finished.map(f => f.deliver)) + TRAVEL; // next GET travels to the server
    }
  } else {
    // HTTP/2 and HTTP/3: all requests are sent at once; the server interleaves
    // frames from whichever streams have data ready (round-robin).
    const next: Record<StreamId, number> = { report: 0, css: 0, js: 0 };
    let cursor = 0;
    let turn = 0;
    const total = STREAMS.reduce((n, s) => n + s.frames, 0);
    for (let sent = 0; sent < total;) {
      const ready = STREAMS.filter(
        s => next[s.id] < s.frames && readyAt(s.id, next[s.id], slow) <= cursor + 1e-9,
      );
      if (ready.length === 0) {
        cursor = Math.min(
          ...STREAMS.filter(s => next[s.id] < s.frames).map(s => readyAt(s.id, next[s.id], slow)),
        );
        continue;
      }
      const s = ready[turn % ready.length];
      turn++;
      drafts.push(...draft(s.id, next[s.id], cursor, loss));
      next[s.id]++;
      sent++;
      cursor += SLOT;
    }
  }

  drafts = [...drafts].sort((a, b) => a.depart - b.depart);
  const frames = deliver(drafts, mode);
  const done = { report: 0, css: 0, js: 0 };
  for (const f of frames) if (!f.lost) done[f.stream] = Math.max(done[f.stream], f.deliver);
  const lost = frames.find(f => f.lost);
  const rtx = frames.find(f => f.retransmit);
  return {
    frames,
    done,
    lostAt: lost ? lost.depart + TRAVEL / 2 : null,
    retransmitArrive: rtx ? rtx.arrive : null,
    end: Math.max(...Object.values(done)) + 0.6,
  };
}

export function summary(mode: Mode, loss: boolean): string {
  if (mode === 'h1')
    return 'HTTP/1.1: /app.css cannot even be requested until /report has fully arrived — head-of-line blocking at the HTTP layer. Browsers paper over it with ~6 parallel connections.';
  if (mode === 'h2' && loss)
    return 'HTTP/2 + one lost packet: every frame that arrived after the gap — /app.css and /app.js too — sits in TCP’s buffer until the retransmit lands. The HOL blocking moved down into TCP.';
  if (mode === 'h2')
    return 'HTTP/2: frames from all three streams interleave on one TCP connection, so the small files finish while /report is still streaming.';
  if (loss)
    return 'HTTP/3: QUIC keeps order per stream, so the lost packet stalls only /report. /app.css and /app.js are handed over the moment they arrive.';
  return 'HTTP/3 with no loss behaves like HTTP/2. The difference only appears when a packet is lost — turn on “Drop a packet”.';
}
