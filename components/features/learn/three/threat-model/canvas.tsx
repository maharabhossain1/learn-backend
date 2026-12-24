'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Bug, Network, RotateCcw } from 'lucide-react';
import { type RefObject, useRef, useState } from 'react';
import { Color, type Group, type Mesh, type MeshStandardMaterial } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';
import {
  blastRadius,
  BREACH_ORIGINS,
  BREACH_TEXT,
  type BreachOrigin,
  FLOWS,
  flowKey,
  INSIDE,
  NODE_IDS,
  type NodeId,
  NODES,
  type Reach,
  STRIDE,
  STRIDE_KEYS,
  type Stride,
  type Vec3,
  ZONES,
  type ZoneId,
} from '@/components/features/learn/three/threat-model/model';

type Mode = { kind: 'idle' } | { kind: 'stride'; s: Stride } | { kind: 'breach'; o: BreachOrigin };
type Tone = 'idle' | 'stride' | 'origin' | 'reached';

const STEP_S = 0.55; // delay per hop of the blast-radius spread

const TONE: Record<Tone, Color> = {
  idle: new Color(SCENE_COLORS.border),
  stride: new Color(SCENE_COLORS.warning),
  origin: new Color(SCENE_COLORS.danger),
  reached: new Color(SCENE_COLORS.danger),
};

/** Seconds since the selection last changed; nodes and lines read it to stagger. */
type Clock = RefObject<{ stamp: number; t: number }>;

/** Registered first, so it ticks before every node reads it. */
function SceneClock({ clock, stamp }: { clock: Clock; stamp: number }) {
  useFrame((_, dt) => {
    const c = clock.current;
    if (c.stamp !== stamp) {
      c.stamp = stamp;
      c.t = 0;
    }
    c.t += dt;
  });
  return null;
}

function NodeBox({
  id,
  tone,
  delay,
  clock,
  reducedMotion,
}: {
  id: NodeId;
  tone: Tone;
  delay: number;
  clock: Clock;
  reducedMotion: boolean;
}) {
  const mat = useRef<MeshStandardMaterial>(null);
  const ring = useRef<Mesh>(null);
  const node = NODES[id];

  useFrame(() => {
    const m = mat.current;
    const t = clock.current.t;
    if (!m) return;
    const on = tone !== 'idle' && (reducedMotion || t >= delay);
    m.emissive.copy(on ? TONE[tone] : TONE.idle);
    const pulse = reducedMotion ? 0 : Math.sin(t * 5) * 0.25;
    m.emissiveIntensity = on ? (tone === 'origin' ? 1.6 + pulse : 0.9) : 0.12;
    m.opacity = on ? 0.85 : 0.45;
    const r = ring.current;
    if (r) {
      r.visible = tone === 'origin';
      const s = reducedMotion ? 1.3 : 1 + ((t * 0.9) % 1) * 1.1;
      r.scale.set(s, s, s);
      (r.material as MeshStandardMaterial).opacity = reducedMotion ? 0.5 : 1 - (s - 1) / 1.1;
    }
  });

  return (
    <group position={node.pos}>
      <mesh>
        <boxGeometry args={[0.8, 0.4, 0.4]} />
        <meshStandardMaterial
          ref={mat}
          color={SCENE_COLORS.panel}
          emissive={SCENE_COLORS.border}
          emissiveIntensity={0.12}
          transparent
          opacity={0.45}
          toneMapped={false}
          depthWrite={false}
        />
        <Edges color={tone === 'idle' ? SCENE_COLORS.text : TONE[tone]} />
      </mesh>
      <mesh ref={ring} rotation={[0, 0, 0]} visible={false}>
        <torusGeometry args={[0.5, 0.025, 6, 32]} />
        <meshStandardMaterial
          color={SCENE_COLORS.danger}
          emissive={SCENE_COLORS.danger}
          emissiveIntensity={2}
          transparent
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, -0.24, 0.3]} align="below">
        <span className="block text-center leading-tight">
          {node.label}
          {tone === 'stride' && <span className="ml-1 text-warning">⚠</span>}
          <span className="block text-[9px] text-muted-foreground">{node.sub}</span>
        </span>
      </Label3D>
    </group>
  );
}

function DelayedLine({
  from,
  to,
  delay,
  clock,
  reducedMotion,
}: {
  from: Vec3;
  to: Vec3;
  delay: number;
  clock: Clock;
  reducedMotion: boolean;
}) {
  const g = useRef<Group>(null);
  useFrame(() => {
    if (g.current) g.current.visible = reducedMotion || clock.current.t >= delay;
  });
  return (
    <group ref={g} visible={false}>
      <Line
        points={[
          [from[0], from[1], 0.35],
          [to[0], to[1], 0.35],
        ]}
        color={SCENE_COLORS.danger}
        lineWidth={2.2}
        dashed
        dashSize={0.12}
        gapSize={0.08}
      />
    </group>
  );
}

function Zone({ id, segmented }: { id: ZoneId; segmented: boolean }) {
  const z = ZONES[id];
  const strong = segmented || id === 'internet';
  return (
    <group position={[z.x, -0.2, -0.2]}>
      <mesh>
        <boxGeometry args={[z.w, 4.5, 1.4]} />
        <meshStandardMaterial
          color={z.color}
          transparent
          opacity={strong ? 0.06 : 0.02}
          depthWrite={false}
        />
        <Edges color={strong ? z.color : SCENE_COLORS.muted} />
      </mesh>
      <Label3D position={[0, 2.25, 0.7]} align="above">
        <span className="text-[10px] font-semibold" style={{ color: z.color }}>
          {z.label}
        </span>
      </Label3D>
    </group>
  );
}

export default function ThreatModelScene() {
  const { reducedMotion } = useSceneEnv();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [segmented, setSegmented] = useState(false);
  const [stamp, setStamp] = useState(0);
  const clock = useRef({ stamp: 0, t: 0 });

  const select = (m: Mode) => {
    setMode(m);
    setStamp(s => s + 1);
  };

  const reach: Reach[] = mode.kind === 'breach' ? blastRadius(mode.o, segmented) : [];
  const stride = mode.kind === 'stride' ? STRIDE[mode.s] : null;

  const toneOf = (id: NodeId): { tone: Tone; delay: number } => {
    if (stride) return { tone: id in stride.nodes ? 'stride' : 'idle', delay: 0 };
    if (mode.kind === 'breach') {
      if (id === mode.o) return { tone: 'origin', delay: 0 };
      const r = reach.find(x => x.node === id);
      if (r) return { tone: 'reached', delay: r.depth * STEP_S };
    }
    return { tone: 'idle', delay: 0 };
  };

  const reachedInside = reach.filter(r => INSIDE.includes(r.node)).length;

  return (
    <>
      <SceneCanvas camera={{ position: [-0.7, 0.8, 9.1], fov: 45 }} target={[-0.9, -0.1, 0]}>
        <SceneClock clock={clock} stamp={stamp} />
        {(Object.keys(ZONES) as ZoneId[]).map(z => (
          <Zone key={z} id={z} segmented={segmented} />
        ))}
        {FLOWS.map(f => {
          const lit = stride?.flows.includes(flowKey(f)) ?? false;
          return (
            <Line
              key={flowKey(f)}
              points={[NODES[f.from].pos, NODES[f.to].pos]}
              color={lit ? SCENE_COLORS.warning : f.cred ? SCENE_COLORS.violet : SCENE_COLORS.muted}
              lineWidth={lit ? 2.6 : 1}
              dashed={f.cred}
              dashSize={0.1}
              gapSize={0.08}
              transparent
              opacity={lit ? 1 : 0.55}
            />
          );
        })}
        {reach.map(r => (
          <DelayedLine
            key={`${stamp}-${r.node}`}
            from={NODES[r.via].pos}
            to={NODES[r.node].pos}
            delay={r.depth * STEP_S - 0.25}
            clock={clock}
            reducedMotion={reducedMotion}
          />
        ))}
        {NODE_IDS.map(id => {
          const { tone, delay } = toneOf(id);
          return (
            <NodeBox
              key={id}
              id={id}
              tone={tone}
              delay={delay}
              clock={clock}
              reducedMotion={reducedMotion}
            />
          );
        })}
      </SceneCanvas>
      <SceneControls>
        <span className="w-14 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
          STRIDE
        </span>
        {STRIDE_KEYS.map(s => (
          <SceneButton
            key={s}
            active={mode.kind === 'stride' && mode.s === s}
            onClick={() => select({ kind: 'stride', s })}
          >
            <span className="font-bold">{s}</span>
            {STRIDE[s].name}
          </SceneButton>
        ))}
        <span className="basis-full" />
        <span className="w-14 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
          Breach
        </span>
        {BREACH_ORIGINS.map(o => (
          <SceneButton
            key={o}
            active={mode.kind === 'breach' && mode.o === o}
            onClick={() => select({ kind: 'breach', o })}
          >
            <Bug className="size-3.5" />
            {NODES[o].label}
          </SceneButton>
        ))}
        <SceneButton
          active={segmented}
          onClick={() => {
            setSegmented(v => !v);
            setStamp(s => s + 1);
          }}
        >
          <Network className="size-3.5" />
          {segmented ? 'Segmented' : 'Flat network'}
        </SceneButton>
        <SceneButton onClick={() => select({ kind: 'idle' })}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <div className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {mode.kind === 'idle' && (
            <p>
              A typical backend split into trust zones. Lines are data flows (dashed violet = a
              deploy credential, not a network path). Pick a STRIDE letter to see where that threat
              lives, or breach a component and compare a flat network with a segmented one.
            </p>
          )}
          {stride && (
            <>
              <p>
                <strong className="text-warning">{stride.name}</strong> violates{' '}
                <strong>{stride.property}</strong>. Where it bites in this system:
              </p>
              <ul className="mt-1.5 grid gap-1 font-mono text-xs sm:grid-cols-2">
                {Object.entries(stride.nodes).map(([n, text]) => (
                  <li key={n}>
                    <span className="text-warning">{NODES[n as NodeId].label}:</span> {text}
                  </li>
                ))}
              </ul>
            </>
          )}
          {mode.kind === 'breach' && (
            <p>
              <span className="mr-2 font-mono text-xs text-danger tabular-nums">
                next-hop reach: {reachedInside}/{INSIDE.length} internal systems
              </span>
              {segmented ? BREACH_TEXT[mode.o].seg : BREACH_TEXT[mode.o].flat}
            </p>
          )}
        </div>
      </SceneControls>
    </>
  );
}
