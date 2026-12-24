'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { type RefObject, useRef, useState } from 'react';
import { type Group, type Mesh, type MeshStandardMaterial, MathUtils } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';
import {
  type Drop,
  F,
  N,
  type Pkt,
  seqOf,
  simulate,
  type Snapshot,
  W,
} from '@/components/features/learn/three/tcp/sim';

const TICK_SEC = 0.65;
const LANE_X = 3.3;
const ROW_Y = 1.85;
const SLOT = 0.52;
const slotX = (side: -1 | 1, i: number) => side * 4 + (i - (N - 1) / 2) * SLOT;

/** Advances sim time while playing; reports whole ticks to React. */
function Clock({
  timeRef,
  playing,
  end,
  onTick,
  onEnd,
  reducedMotion,
}: {
  timeRef: RefObject<number>;
  playing: boolean;
  end: number;
  onTick: (t: number) => void;
  onEnd: () => void;
  reducedMotion: boolean;
}) {
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (!playing) return;
    const before = Math.floor(timeRef.current);
    if (reducedMotion) {
      acc.current += dt;
      if (acc.current < TICK_SEC * 1.6) return;
      acc.current = 0;
      timeRef.current = before + 1;
    } else timeRef.current += Math.min(dt, 0.1) / TICK_SEC;
    if (timeRef.current >= end) {
      timeRef.current = end;
      onEnd();
    }
    const now = Math.floor(timeRef.current);
    if (now !== before) onTick(now);
  });
  return null;
}

function Packet({ pkt, timeRef }: { pkt: Pkt; timeRef: RefObject<number> }) {
  const group = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const data = pkt.kind === 'data';
  const color = !data ? SCENE_COLORS.cyan : pkt.retx ? SCENE_COLORS.warning : SCENE_COLORS.accent;
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const p = MathUtils.clamp((timeRef.current - pkt.t0) / (pkt.t1 - pkt.t0), 0, 1);
    g.position.x = data ? MathUtils.lerp(-LANE_X, LANE_X, p) : MathUtils.lerp(LANE_X, -LANE_X, p);
    g.position.y = data ? 0.55 : -0.55;
    if (pkt.lost && p > 0.5) {
      g.position.x = 0;
      g.position.y -= (p - 0.5) * 3.2;
      g.scale.setScalar(1 - (p - 0.5));
      const m = mesh.current?.material as MeshStandardMaterial | undefined;
      m?.color.set(SCENE_COLORS.danger);
      m?.emissive.set(SCENE_COLORS.danger);
    }
  });
  return (
    <group ref={group} position={[data ? -LANE_X : LANE_X, data ? 0.55 : -0.55, 0]}>
      <mesh ref={mesh}>
        <boxGeometry args={data ? [0.42, 0.3, 0.3] : [0.22, 0.18, 0.18]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} />
      </mesh>
      <Label3D position={[0, data ? 0.22 : -0.16, 0]} align={data ? 'above' : 'below'}>
        <span style={{ color }} className={data ? '' : 'text-[10px]'}>
          {data ? `${pkt.retx ? '↻ ' : ''}${pkt.value}` : `ACK ${pkt.value}`}
        </span>
      </Label3D>
    </group>
  );
}

function slotColor(side: -1 | 1, i: number, s: Snapshot) {
  if (side === -1) {
    if (i < s.base) return SCENE_COLORS.success;
    if (i < s.next) return SCENE_COLORS.accent;
    return SCENE_COLORS.border;
  }
  if (i < s.expected) return SCENE_COLORS.success;
  if (s.buffered.includes(i)) return SCENE_COLORS.warning;
  if (i === s.expected && s.buffered.length > 0) return SCENE_COLORS.danger;
  return SCENE_COLORS.panel;
}

function Buffers({ snap, reducedMotion }: { snap: Snapshot; reducedMotion: boolean }) {
  const frame = useRef<Group>(null);
  const lo = Math.min(snap.base, N - 1);
  const hi = Math.min(snap.base + W, N) - 1;
  const frameX = (slotX(-1, lo) + slotX(-1, hi)) / 2;
  const frameW = (hi - lo + 1) * SLOT + 0.08;
  useFrame((_, dt) => {
    const g = frame.current;
    if (!g) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-8 * dt);
    g.position.x = MathUtils.lerp(g.position.x, frameX, k);
    g.scale.x = MathUtils.lerp(g.scale.x, frameW, k);
  });
  const hole = snap.buffered.length > 0;
  return (
    <>
      {([-1, 1] as const).map(side =>
        Array.from({ length: N }, (_, i) => {
          const c = slotColor(side, i, snap);
          return (
            <group key={`${side}${i}`} position={[slotX(side, i), ROW_Y, 0]}>
              <mesh>
                <boxGeometry args={[0.4, 0.36, 0.36]} />
                <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.25} />
              </mesh>
              <Label3D position={[0, -0.24, 0]} align="below">
                <span className="text-[9px] text-muted-foreground">{seqOf(i)}</span>
              </Label3D>
            </group>
          );
        }),
      )}
      <group ref={frame} position={[frameX, ROW_Y, 0]}>
        <mesh scale={[1, 0.52, 0.5]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          <Edges color={SCENE_COLORS.accent} />
        </mesh>
      </group>
      <Label3D position={[-4, ROW_Y + 0.32, 0]} align="above">
        <span className="text-muted-foreground">
          SENDER · <span className="text-accent">window = {W} segments</span>
        </span>
      </Label3D>
      <Label3D position={[4, ROW_Y + 0.32, 0]} align="above">
        <span className="text-muted-foreground">
          RECEIVER · app has bytes{' '}
          <span className="text-success">
            {snap.expected === 0 ? 'none' : `1000–${seqOf(snap.expected) - 1}`}
          </span>
          <span className={hole ? 'block text-center text-warning' : 'hidden'}>
            holding later bytes, waiting on {seqOf(snap.expected)}
          </span>
        </span>
      </Label3D>
      {([-1, 1] as const).map(side => (
        <mesh key={side} position={[side * 4, 0, 0]}>
          <boxGeometry args={[0.9, 1.4, 0.6]} />
          <meshStandardMaterial color={SCENE_COLORS.panel} />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
      ))}
      <Label3D position={[0, 1.2, 0]}>
        <span className="text-[10px] text-muted-foreground">data →</span>
      </Label3D>
      <Label3D position={[0, -1.05, 0]}>
        <span className="text-[10px] text-muted-foreground">← ACKs</span>
      </Label3D>
    </>
  );
}

const DROPS: Array<[Drop, string]> = [
  ['none', 'No loss'],
  ['middle', 'Lose 1500'],
  ['last', 'Lose 4500 (last)'],
];

export default function TcpReliabilityScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [drop, setDrop] = useState<Drop>('middle');
  const [playing, setPlaying] = useState(false);
  const [tick, setTick] = useState(0);
  const timeRef = useRef(0);
  const tl = simulate(drop);
  const snap = tl.snaps[Math.min(tick, tl.snaps.length - 1)];
  const done = tick >= tl.end;
  const active = tl.pkts.filter(p => p.t0 <= tick && tick < p.t1);

  const reset = (d: Drop = drop) => {
    setDrop(d);
    setPlaying(false);
    timeRef.current = 0;
    setTick(0);
  };

  return (
    <>
      <SceneCanvas camera={{ position: [0, 1.2, 9.2], fov: 45 }} target={[0, 0.6, 0]}>
        <Clock
          timeRef={timeRef}
          playing={playing && inView}
          end={tl.end}
          onTick={setTick}
          onEnd={() => setPlaying(false)}
          reducedMotion={reducedMotion}
        />
        <Buffers snap={snap} reducedMotion={reducedMotion} />
        {active.map(p => (
          <Packet key={`${drop}-${p.id}`} pkt={p} timeRef={timeRef} />
        ))}
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (done) reset();
            setPlaying(p => !p);
          }}
          active={playing}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {playing ? 'Pause' : 'Send'}
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPlaying(false);
            timeRef.current = Math.min(Math.floor(timeRef.current) + 1, tl.end);
            setTick(Math.floor(timeRef.current));
          }}
          disabled={done}
        >
          <StepForward className="size-3.5" />
          Step
        </SceneButton>
        <SceneButton onClick={() => reset()}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {DROPS.map(([d, label]) => (
          <SceneButton key={d} onClick={() => reset(d)} active={drop === d}>
            {label}
          </SceneButton>
        ))}
        <div className="w-full min-h-[3.75rem] space-y-0.5 text-sm" aria-live="polite">
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            t = {tick} · one-way delay {F} ticks · dup ACKs seen: {snap.dup}
          </p>
          {(snap.events.length ? snap.events : ['…segments and ACKs in flight']).map(e => (
            <p key={e} className="text-secondary-foreground">
              {e}
            </p>
          ))}
        </div>
      </SceneControls>
    </>
  );
}
