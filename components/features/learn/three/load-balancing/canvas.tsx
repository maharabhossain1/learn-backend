'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { HeartPulse, RotateCcw, Send, Skull } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Mesh } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

// ── Simulation (pure, one tick = 250 ms) ─────────────────────────────

type Algo = 'rr' | 'lc' | 'hash';
type Req = { id: number; server: number; left: number; slow: boolean };
type Job = { slow: boolean; ip: string };
type Sim = {
  tick: number;
  queue: Job[];
  inflight: Req[];
  served: number;
  failed: number;
  rr: number;
  nextId: number;
  alive: boolean[];
  inRotation: boolean[];
  fails: number[];
  passes: number[];
  last: { id: number; server: number; ok: boolean } | null;
};

const SERVERS = ['A', 'B', 'C', 'D'];
const SERVER_X = [-4.2, -1.4, 1.4, 4.2];
const FAST_TICKS = 2;
const SLOW_TICKS = 20;
const CHECK_EVERY = 4; // probe /healthz every 1 s of sim time
const FAIL_AFTER = 3;
const PASS_AFTER = 2;
const KILL_TARGET = 2; // server C
const TICK_MS = 250;

const ALGOS: Record<Algo, { label: string; note: string }> = {
  rr: { label: 'Round robin', note: 'A, B, C, D, A… — blind to how long each request runs.' },
  lc: {
    label: 'Least connections',
    note: 'Each request goes to the backend with the fewest in-flight requests.',
  },
  hash: {
    label: 'IP hash',
    note: 'hash(client IP) % healthy backends — the same client always lands on the same server.',
  },
};

const CLIENT_IPS = ['203.0.113.10', '203.0.113.24', '192.0.2.33'];
const ANALYST_IP = '198.51.100.7';

function initialSim(): Sim {
  return {
    tick: 0,
    queue: [],
    inflight: [],
    served: 0,
    failed: 0,
    rr: 0,
    nextId: 0,
    alive: SERVERS.map(() => true),
    inRotation: SERVERS.map(() => true),
    fails: SERVERS.map(() => 0),
    passes: SERVERS.map(() => 0),
    last: null,
  };
}

/** 16 requests; every 4th is a slow report from the same analyst. */
function burst(): Job[] {
  return Array.from({ length: 16 }, (_, i) =>
    i % 4 === 0 ? { slow: true, ip: ANALYST_IP } : { slow: false, ip: CLIENT_IPS[i % 3] },
  );
}

function ipHash(ip: string) {
  return ip.split('.').reduce((h, o) => (h * 31 + Number(o)) % 9973, 7);
}

function pick(sim: Sim, algo: Algo, job: Job, candidates: number[]): number {
  if (algo === 'rr') return candidates[sim.rr % candidates.length];
  if (algo === 'hash') return candidates[ipHash(job.ip) % candidates.length];
  const load = (s: number) => sim.inflight.filter(r => r.server === s).length;
  return candidates.reduce((best, s) => (load(s) < load(best) ? s : best), candidates[0]);
}

function step(prev: Sim, algo: Algo): Sim {
  const sim: Sim = {
    ...prev,
    tick: prev.tick + 1,
    fails: [...prev.fails],
    passes: [...prev.passes],
    inRotation: [...prev.inRotation],
  };
  const running = prev.inflight.map(r => ({ ...r, left: r.left - 1 }));
  sim.served += running.filter(r => r.left <= 0).length;
  sim.inflight = running.filter(r => r.left > 0);

  if (sim.tick % CHECK_EVERY === 0) {
    SERVERS.forEach((_, s) => {
      if (sim.alive[s]) {
        sim.fails[s] = 0;
        sim.passes[s] += 1;
        if (sim.passes[s] >= PASS_AFTER) sim.inRotation[s] = true;
      } else {
        sim.passes[s] = 0;
        sim.fails[s] += 1;
        if (sim.fails[s] >= FAIL_AFTER) sim.inRotation[s] = false;
      }
    });
  }

  const [job, ...rest] = prev.queue;
  if (job) {
    sim.queue = rest;
    const candidates = SERVERS.map((_, s) => s).filter(s => sim.inRotation[s]);
    if (candidates.length === 0) {
      sim.failed += 1;
      return sim;
    }
    const server = pick(sim, algo, job, candidates);
    sim.rr += 1;
    const id = sim.nextId++;
    const ok = sim.alive[server];
    sim.last = { id, server, ok };
    if (ok)
      sim.inflight = [
        ...sim.inflight,
        { id, server, slow: job.slow, left: job.slow ? SLOW_TICKS : FAST_TICKS },
      ];
    else sim.failed += 1; // sent to a dead backend that is still in rotation
  }
  return sim;
}

// ── 3D ───────────────────────────────────────────────────────────────

const LB_POS: [number, number, number] = [0, 0, 2.6];
const SERVER_Z = -1.2;
const BLOCK_H = 0.36;

function Server({ s, sim }: { s: number; sim: Sim }) {
  const alive = sim.alive[s];
  const inRot = sim.inRotation[s];
  const reqs = sim.inflight.filter(r => r.server === s);
  const color = !alive ? SCENE_COLORS.danger : inRot ? SCENE_COLORS.border : SCENE_COLORS.muted;
  const health = !alive
    ? inRot
      ? `timeout ×${sim.fails[s]} · still in`
      : 'out of rotation'
    : inRot
      ? 'healthz 200'
      : `passing ${sim.passes[s]}/${PASS_AFTER}`;
  return (
    <group position={[SERVER_X[s], 0, SERVER_Z]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[1.3, 0.3, 1.1]} />
        <meshStandardMaterial color={SCENE_COLORS.panel} transparent opacity={alive ? 1 : 0.5} />
        <Edges color={color} />
      </mesh>
      {reqs.map((r, i) => (
        <mesh key={r.id} position={[0, 0.15 + BLOCK_H / 2 + i * (BLOCK_H + 0.04), 0]}>
          <boxGeometry args={[1, BLOCK_H, 0.8]} />
          <meshStandardMaterial
            color={r.slow ? SCENE_COLORS.warning : SCENE_COLORS.accent}
            emissive={r.slow ? SCENE_COLORS.warning : SCENE_COLORS.accent}
            emissiveIntensity={0.35}
          />
        </mesh>
      ))}
      <Label3D position={[0, 0, 0.75]} align="below">
        <span className="flex flex-col items-center gap-0.5">
          <span
            className="font-semibold"
            style={{ color: alive ? SCENE_COLORS.text : SCENE_COLORS.danger }}
          >
            {SERVERS[s]} · {reqs.length} in flight
          </span>
          <span
            className="text-[10px]"
            style={{
              color: !alive
                ? SCENE_COLORS.danger
                : inRot
                  ? SCENE_COLORS.success
                  : SCENE_COLORS.warning,
            }}
          >
            {health}
          </span>
        </span>
      </Label3D>
    </group>
  );
}

function Flyer({ sim, reducedMotion }: { sim: Sim; reducedMotion: boolean }) {
  const ref = useRef<Mesh>(null);
  const progress = useRef({ id: -1, t: 1 });
  useFrame((_, dt) => {
    const m = ref.current;
    const last = sim.last;
    if (!m || !last) return;
    const p = progress.current;
    if (p.id !== last.id) {
      p.id = last.id;
      p.t = reducedMotion ? 1 : 0;
    }
    p.t = Math.min(1, p.t + dt * 5);
    const tx = SERVER_X[last.server];
    m.position.set(
      LB_POS[0] + (tx - LB_POS[0]) * p.t,
      LB_POS[1] + 0.2 + Math.sin(p.t * Math.PI) * 0.6,
      LB_POS[2] + (SERVER_Z - LB_POS[2]) * p.t,
    );
    m.visible = p.t < 1;
  });
  return (
    <mesh ref={ref} visible={false}>
      <sphereGeometry args={[0.12, 12, 12]} />
      <meshStandardMaterial
        color={sim.last?.ok === false ? SCENE_COLORS.danger : SCENE_COLORS.cyan}
        emissive={sim.last?.ok === false ? SCENE_COLORS.danger : SCENE_COLORS.cyan}
        emissiveIntensity={2}
        toneMapped={false}
      />
    </mesh>
  );
}

export default function LoadBalancingScene() {
  const { inView, reducedMotion } = useSceneEnv();
  const [algo, setAlgo] = useState<Algo>('rr');
  const [sim, setSim] = useState<Sim>(initialSim);

  const busy =
    sim.queue.length > 0 ||
    sim.inflight.length > 0 ||
    sim.alive.some((a, s) => a !== sim.inRotation[s]);

  useEffect(() => {
    if (!busy || !inView) return;
    const t = setTimeout(() => setSim(s => step(s, algo)), TICK_MS);
    return () => clearTimeout(t);
  }, [busy, inView, sim, algo]);

  const killed = !sim.alive[KILL_TARGET];
  const slowOn = SERVERS.map((_, s) => sim.inflight.filter(r => r.server === s && r.slow).length);
  const worst = Math.max(...slowOn);

  return (
    <>
      <SceneCanvas camera={{ position: [0, 3.8, 7.4], fov: 50 }} target={[0, 0.45, 0.6]}>
        <group position={LB_POS}>
          <mesh>
            <cylinderGeometry args={[0.55, 0.65, 0.4, 6]} />
            <meshStandardMaterial
              color={SCENE_COLORS.violet}
              emissive={SCENE_COLORS.violet}
              emissiveIntensity={0.4}
            />
          </mesh>
          <Label3D position={[0, -0.2, 0.6]} align="below">
            <span className="text-muted-foreground">load balancer · {ALGOS[algo].label}</span>
          </Label3D>
        </group>
        {SERVERS.map((_, s) => (
          <Line
            key={s}
            points={[LB_POS, [SERVER_X[s], 0.1, SERVER_Z]]}
            color={sim.inRotation[s] ? SCENE_COLORS.border : SCENE_COLORS.danger}
            lineWidth={1.5}
            dashed={!sim.inRotation[s]}
            dashSize={0.15}
            gapSize={0.12}
          />
        ))}
        {SERVERS.map((_, s) => (
          <Server key={s} s={s} sim={sim} />
        ))}
        <Flyer sim={sim} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={() => setSim(s => ({ ...s, queue: [...s.queue, ...burst()] }))}>
          <Send className="size-3.5" />
          Send burst
        </SceneButton>
        {(Object.keys(ALGOS) as Algo[]).map(a => (
          <SceneButton key={a} active={algo === a} onClick={() => setAlgo(a)}>
            {ALGOS[a].label}
          </SceneButton>
        ))}
        <SceneButton
          active={killed}
          onClick={() =>
            setSim(s => {
              const alive = [...s.alive];
              alive[KILL_TARGET] = !alive[KILL_TARGET];
              if (alive[KILL_TARGET]) return { ...s, alive };
              const lost = s.inflight.filter(r => r.server === KILL_TARGET).length;
              return {
                ...s,
                alive,
                inflight: s.inflight.filter(r => r.server !== KILL_TARGET),
                failed: s.failed + lost,
              };
            })
          }
        >
          {killed ? <HeartPulse className="size-3.5" /> : <Skull className="size-3.5" />}
          {killed ? 'Restart C' : 'Kill C'}
        </SceneButton>
        <SceneButton onClick={() => setSim(initialSim())}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            done {sim.served} · failed{' '}
            <span className={sim.failed > 0 ? 'text-destructive' : undefined}>{sim.failed}</span> ·
            queued {sim.queue.length}
          </span>
          {ALGOS[algo].note}
          {worst >= 2 && ` One server is stuck with ${worst} slow reports at once.`}
          {killed &&
            sim.inRotation[KILL_TARGET] &&
            algo === 'lc' &&
            ' A dead C fails instantly, so it looks idle — least connections sends it even more.'}
        </p>
        <p className="w-full font-mono text-[11px] text-muted-foreground">
          <span style={{ color: SCENE_COLORS.warning }}>■</span> slow report (5 s) ·{' '}
          <span style={{ color: SCENE_COLORS.accent }}>■</span> fast request · health check every 1
          s, out after {FAIL_AFTER} failures, back after {PASS_AFTER} passes
        </p>
      </SceneControls>
    </>
  );
}
