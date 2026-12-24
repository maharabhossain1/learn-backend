'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Pause, Play, RotateCcw, Zap } from 'lucide-react';
import { type RefObject, useRef, useState } from 'react';
import { Color, type InstancedMesh, MathUtils, Object3D } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

/**
 * One voice stream (a 20 ms audio frame per tick) sent twice over the same lossy
 * network: once over TCP, once over UDP. Same packets lost on both lanes.
 */
const TICK_SEC = 0.32;
const F = 4; // one-way delay in ticks (= 80 ms)
const MS = 20; // audio per frame
const X0 = -4.7;
const X1 = 1.0;
const RX = 1.6;
const CELLS = 24;
const LANE_Y = { tcp: 1.15, udp: -1.15 } as const;

type Frame = { lost: boolean; tcpArrive: number; tcpPlay: number };
type Sim = {
  t: number;
  frames: Frame[];
  prevPlay: number;
  nextToPlay: number;
  tcpOut: number[]; // 1 played · 2 frozen
  udpOut: number[]; // 1 played · 2 glitch
  forceDrop: boolean;
  seed: number;
};
type Stats = { tick: number; tcpDelay: number; freezes: number; glitches: number; lost: number };

function newSim(): Sim {
  const s: Sim = {
    t: 0,
    frames: [],
    prevPlay: -1,
    nextToPlay: 0,
    tcpOut: [],
    udpOut: [],
    forceDrop: false,
    seed: 7,
  };
  step(s, 0, 0);
  return s;
}

function rand(sim: Sim) {
  // mulberry32 — deterministic per reset
  let x = (sim.seed += 0x6d2b79f5);
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

/** Process tick k: send frame k on both lanes, decide what each speaker plays. */
function step(sim: Sim, k: number, loss: number) {
  const lost = sim.forceDrop || rand(sim) < loss;
  sim.forceDrop = false;
  // TCP: 3 later frames → 3 dup ACKs back at the sender, then one more trip for the retransmit
  const tcpArrive = lost ? k + 3 + 3 * F : k + F;
  const tcpPlay = Math.max(tcpArrive, sim.prevPlay + 1);
  sim.prevPlay = tcpPlay;
  sim.frames[k] = { lost, tcpArrive, tcpPlay };
  const m = k - F;
  if (m >= 0) sim.udpOut[k] = sim.frames[m].lost ? 2 : 1;
  const next = sim.frames[sim.nextToPlay];
  if (next && next.tcpPlay === k) {
    sim.tcpOut[k] = 1;
    sim.nextToPlay++;
  } else if (k >= F) sim.tcpOut[k] = 2;
}

const COLORS = {
  frame: new Color(SCENE_COLORS.accent),
  retx: new Color(SCENE_COLORS.warning),
  lost: new Color(SCENE_COLORS.danger),
  waiting: new Color(SCENE_COLORS.violet),
  played: new Color(SCENE_COLORS.success),
  bad: { tcp: new Color(SCENE_COLORS.warning), udp: new Color(SCENE_COLORS.danger) },
  empty: new Color(SCENE_COLORS.panel),
};

function Lane({ lane, simRef }: { lane: 'tcp' | 'udp'; simRef: RefObject<Sim> }) {
  const frames = useRef<InstancedMesh>(null);
  const cells = useRef<InstancedMesh>(null);
  const [o] = useState(() => new Object3D());
  const y = LANE_Y[lane];

  useFrame(() => {
    const s = simRef.current;
    const fm = frames.current;
    const cm = cells.current;
    if (!fm || !cm) return;
    const t = s.t;
    const k = Math.floor(t);
    let n = 0;
    let queue = 0;
    const put = (x: number, yy: number, z: number, scale: number, c: Color) => {
      if (n >= 40) return;
      o.position.set(x, yy, z);
      o.scale.setScalar(scale);
      o.updateMatrix();
      fm.setMatrixAt(n, o.matrix);
      fm.setColorAt(n, c);
      n++;
    };
    for (let i = Math.max(0, k - 3 * F - 6); i <= k; i++) {
      const f = s.frames[i];
      if (!f) continue;
      const p = (t - i) / F;
      if (p < 1) {
        const x = MathUtils.lerp(X0, X1, p);
        if (!f.lost) put(x, y, 0, 1, COLORS.frame);
        else if (p < 0.5) put(x, y, 0, 1, COLORS.frame);
        else if (p < 0.85)
          put(MathUtils.lerp(X0, X1, 0.5), y - (p - 0.5) * 2.4, 0, 1 - p, COLORS.lost);
      }
      if (lane === 'tcp' && f.lost && t >= f.tcpArrive - F && t < f.tcpArrive)
        put(MathUtils.lerp(X0, X1, (t - f.tcpArrive + F) / F), y, 0, 1, COLORS.retx);
      if (lane === 'tcp' && t >= f.tcpArrive && t < f.tcpPlay)
        put(RX - 0.55 - queue++ * 0.3, y + 0.3, 0, 0.85, COLORS.waiting);
    }
    fm.count = n;
    fm.instanceMatrix.needsUpdate = true;
    if (fm.instanceColor) fm.instanceColor.needsUpdate = true;

    const out = lane === 'tcp' ? s.tcpOut : s.udpOut;
    for (let j = 0; j < CELLS; j++) {
      const v = out[k - j];
      o.position.set(RX + 0.75 + j * 0.22, y, 0);
      o.scale.setScalar(1);
      o.updateMatrix();
      cm.setMatrixAt(j, o.matrix);
      cm.setColorAt(j, v === 1 ? COLORS.played : v === 2 ? COLORS.bad[lane] : COLORS.empty);
    }
    cm.instanceMatrix.needsUpdate = true;
    if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={frames} args={[undefined, undefined, 40]}>
        <boxGeometry args={[0.24, 0.24, 0.24]} />
        <meshStandardMaterial />
      </instancedMesh>
      <instancedMesh ref={cells} args={[undefined, undefined, CELLS]}>
        <boxGeometry args={[0.18, 0.42, 0.18]} />
        <meshStandardMaterial />
      </instancedMesh>
      {[X0 - 0.45, RX].map(x => (
        <mesh key={x} position={[x, y, 0]}>
          <boxGeometry args={[0.5, 0.7, 0.5]} />
          <meshStandardMaterial color={SCENE_COLORS.panel} />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
      ))}
      <Label3D position={[X0 - 0.45, y + 0.45, 0]} align="above">
        <span className={lane === 'tcp' ? 'text-accent' : 'text-cyan-400'}>
          {lane === 'tcp' ? 'TCP' : 'UDP'}
        </span>
      </Label3D>
      <Label3D position={[RX + 0.75 + (CELLS - 1) * 0.11, y + 0.3, 0]} align="above">
        <span className="text-[10px] text-muted-foreground">what the listener hears</span>
      </Label3D>
      <Label3D position={[RX + 0.75, y - 0.3, 0]} align="below">
        <span className="text-[9px] text-muted-foreground">▲ now</span>
      </Label3D>
      <Label3D position={[RX + 0.75 + (CELLS - 1) * 0.22, y - 0.3, 0]} align="below">
        <span className="text-[9px] text-muted-foreground">older ▲</span>
      </Label3D>
    </group>
  );
}

function Driver({
  simRef,
  playing,
  loss,
  reducedMotion,
  onTick,
}: {
  simRef: RefObject<Sim>;
  playing: boolean;
  loss: number;
  reducedMotion: boolean;
  onTick: (k: number) => void;
}) {
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (!playing) return;
    const s = simRef.current;
    const before = Math.floor(s.t);
    if (reducedMotion) {
      acc.current += dt;
      if (acc.current < 0.6) return;
      acc.current = 0;
      s.t = before + 1;
    } else s.t += Math.min(dt, 0.1) / TICK_SEC;
    const now = Math.floor(s.t);
    for (let k = before + 1; k <= now; k++) step(s, k, loss);
    if (now !== before) onTick(now);
  });
  return null;
}

const LOSSES = [0, 0.03, 0.1];

export default function UdpVsTcpScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const sim = useRef<Sim>(newSim());
  const [playing, setPlaying] = useState(false);
  const [loss, setLoss] = useState(0);
  const [stats, setStats] = useState<Stats>({
    tick: 0,
    tcpDelay: F * MS,
    freezes: 0,
    glitches: 0,
    lost: 0,
  });

  const onTick = (k: number) => {
    const s = sim.current;
    const playedIdx = s.nextToPlay - 1;
    setStats({
      tick: k,
      tcpDelay: playedIdx >= 0 ? (s.frames[playedIdx].tcpPlay - playedIdx) * MS : F * MS,
      freezes: s.tcpOut.filter(v => v === 2).length,
      glitches: s.udpOut.filter(v => v === 2).length,
      lost: s.frames.filter(f => f?.lost).length,
    });
  };

  const reset = () => {
    sim.current = newSim();
    setPlaying(false);
    setStats({ tick: 0, tcpDelay: F * MS, freezes: 0, glitches: 0, lost: 0 });
  };

  return (
    <>
      <SceneCanvas
        camera={{ position: [0.9, 1.3, 8.1], fov: 45 }}
        target={[0.9, 0, 0]}
        bloom={false}
      >
        <Driver
          simRef={sim}
          playing={playing && inView}
          loss={loss}
          reducedMotion={reducedMotion}
          onTick={onTick}
        />
        <Lane lane="tcp" simRef={sim} />
        <Lane lane="udp" simRef={sim} />
        <Label3D position={[RX - 1.2, LANE_Y.tcp - 0.45, 0]} align="below">
          <span className="text-[10px] text-muted-foreground">
            mouth-to-ear delay <span className="text-accent">{stats.tcpDelay} ms</span>
          </span>
        </Label3D>
        <Label3D position={[RX - 1.2, LANE_Y.udp - 0.45, 0]} align="below">
          <span className="text-[10px] text-muted-foreground">
            mouth-to-ear delay <span className="text-cyan-400">{F * MS} ms</span>
          </span>
        </Label3D>
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={() => setPlaying(p => !p)} active={playing}>
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {playing ? 'Pause' : 'Start call'}
        </SceneButton>
        <SceneButton
          onClick={() => {
            sim.current.forceDrop = true;
          }}
        >
          <Zap className="size-3.5" />
          Drop next packet
        </SceneButton>
        <SceneButton onClick={reset}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <span className="font-mono text-xs text-muted-foreground">random loss</span>
        {LOSSES.map(l => (
          <SceneButton key={l} onClick={() => setLoss(l)} active={loss === l}>
            {l * 100}%
          </SceneButton>
        ))}
        <p
          className="w-full font-mono text-xs text-secondary-foreground tabular-nums"
          aria-live="polite"
        >
          {stats.tick * MS} ms of call · {stats.lost} packet{stats.lost === 1 ? '' : 's'} lost ·{' '}
          <span className="text-accent">TCP</span> froze {stats.freezes * MS} ms and now lags{' '}
          {stats.tcpDelay} ms · <span className="text-cyan-400">UDP</span> skipped{' '}
          {stats.glitches * MS} ms, still {F * MS} ms behind
        </p>
      </SceneControls>
    </>
  );
}
