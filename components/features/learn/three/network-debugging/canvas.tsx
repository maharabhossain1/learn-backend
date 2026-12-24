'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { RotateCcw, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, MathUtils } from 'three';

import {
  type Hop,
  LAYERS,
  NODE_POS,
  type NodeId,
  type Symptom,
  SYMPTOMS,
} from '@/components/features/learn/three/network-debugging/symptoms';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const HOP_MS = 720;
const STACK_X = 5.25;
const KIND_COLOR = {
  dns: SCENE_COLORS.cyan,
  tcp: SCENE_COLORS.accent,
  tls: SCENE_COLORS.violet,
  http: SCENE_COLORS.success,
  err: SCENE_COLORS.danger,
} as const;

const NODE_INFO: Record<NodeId, { name: string; sub: string; size: [number, number, number] }> = {
  client: { name: 'your laptop', sub: 'curl', size: [0.75, 0.45, 0.5] },
  dns: { name: 'DNS resolver', sub: '10.0.0.2', size: [0.6, 0.4, 0.45] },
  net: { name: 'routers', sub: 'ISP · internet', size: [0.5, 0.35, 0.5] },
  fw: { name: 'security group', sub: 'stateful firewall', size: [0.14, 1.5, 1.1] },
  edge: { name: 'nginx :443', sub: 'TLS terminates', size: [0.8, 0.55, 0.6] },
  app: { name: 'app :8000', sub: 'upstream', size: [0.75, 0.5, 0.55] },
};

function Packet({ hop, hopKey, reducedMotion }: { hop: Hop; hopKey: number; reducedMotion: boolean }) {
  const group = useRef<Group>(null);
  const prog = useRef({ key: -1, t: 0 });
  const a = NODE_POS[hop.from];
  const b = NODE_POS[hop.to];
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (prog.current.key !== hopKey) prog.current = { key: hopKey, t: 0 };
    const p = prog.current;
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((HOP_MS * 0.8) / 1000));
    // returning packets travel on a lower lane so they don't overlap outgoing ones
    const lane = a[0] > b[0] ? -0.32 : 0.12;
    g.position.set(
      MathUtils.lerp(a[0], b[0], p.t),
      MathUtils.lerp(a[1], b[1], p.t) + lane,
      0.4,
    );
  });
  const color = KIND_COLOR[hop.kind];
  return (
    <group ref={group} position={[a[0], a[1], 0.4]}>
      <mesh>
        <boxGeometry args={[0.26, 0.18, 0.18]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
      <Label3D position={[0, hop.from === 'dns' || hop.to === 'dns' ? 0.18 : -0.16, 0]} align={hop.from === 'dns' || hop.to === 'dns' ? 'above' : 'below'}>
        <span
          className="block rounded border bg-popover/95 px-1.5 py-0.5 text-[10px]"
          style={{ borderColor: color }}
        >
          {hop.tag}
          {hop.drop && <span className="block text-danger">dropped · no reply ever comes</span>}
        </span>
      </Label3D>
    </group>
  );
}

function Node({ id, state }: { id: NodeId; state: 'idle' | 'ok' | 'fault' }) {
  const info = NODE_INFO[id];
  const pos = NODE_POS[id];
  const color =
    state === 'fault' ? SCENE_COLORS.danger : id === 'fw' ? SCENE_COLORS.warning : SCENE_COLORS.text;
  const below = id !== 'dns';
  return (
    <group position={pos}>
      <mesh>
        <boxGeometry args={info.size} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={state === 'fault' ? 0.9 : 0.15}
          transparent
          opacity={state === 'fault' ? 0.6 : 0.3}
          depthWrite={false}
        />
        <Edges color={state === 'ok' ? SCENE_COLORS.success : color} />
      </mesh>
      <Label3D
        position={[0, below ? -info.size[1] / 2 - 0.08 : info.size[1] / 2 + 0.08, 0.3]}
        align={below ? 'below' : 'above'}
      >
        <span className={`block text-center ${state === 'fault' ? 'text-danger' : ''}`}>
          {info.name}
          <span className="block text-[10px] text-muted-foreground">{info.sub}</span>
        </span>
      </Label3D>
    </group>
  );
}

export default function DebugPathScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [symptom, setSymptom] = useState<Symptom | null>(null);
  const [hopIndex, setHopIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (!running || !symptom || !inView) return;
    const t = setTimeout(
      () => {
        if (hopIndex < symptom.hops.length - 1) setHopIndex(i => i + 1);
        else setRunning(false);
      },
      reducedMotion ? HOP_MS * 1.5 : HOP_MS,
    );
    return () => clearTimeout(t);
  }, [running, symptom, hopIndex, inView, reducedMotion]);

  const pick = (s: Symptom) => {
    setSymptom(s);
    setHopIndex(0);
    setRunning(true);
    setRunId(r => r + 1);
  };

  const done = symptom !== null && !running;
  const hop = symptom?.hops[hopIndex] ?? null;
  // the packet stays parked on its last hop once the run is over (drop / error stays visible)
  const visited = new Set<NodeId>();
  symptom?.hops.slice(0, hopIndex + 1).forEach(h => {
    visited.add(h.from);
    if (!h.drop) visited.add(h.to);
  });
  const nodeState = (id: NodeId): 'idle' | 'ok' | 'fault' =>
    done && symptom.node === id ? 'fault' : visited.has(id) ? 'ok' : 'idle';
  const faultLayer = done ? symptom.layer : null;
  const faultIdx = LAYERS.findIndex(l => l.id === faultLayer);

  return (
    <>
      <SceneCanvas camera={{ position: [0.1, 0.9, 10.6], fov: 45 }} target={[0.1, 0.3, 0]}>
        {/* the path */}
        <Line
          points={[NODE_POS.client, NODE_POS.net, NODE_POS.fw, NODE_POS.edge, NODE_POS.app]}
          color={SCENE_COLORS.border}
          lineWidth={1}
        />
        <Line points={[NODE_POS.client, NODE_POS.dns]} color={SCENE_COLORS.border} lineWidth={1} dashed dashSize={0.1} gapSize={0.1} />
        {/* server box: nginx + app share one host */}
        <mesh position={[2.05, -0.7, 0]}>
          <boxGeometry args={[3.2, 1.5, 1.2]} />
          <meshStandardMaterial color={SCENE_COLORS.accent} transparent opacity={0.04} depthWrite={false} />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
        <Label3D position={[2.05, 0.08, 0.6]} align="above">
          <span className="text-[10px] text-muted-foreground">server 203.0.113.10</span>
        </Label3D>
        {(Object.keys(NODE_POS) as NodeId[]).map(id => (
          <Node key={id} id={id} state={nodeState(id)} />
        ))}

        {/* the layer ladder */}
        {LAYERS.map((l, i) => {
          const isFault = i === faultIdx;
          // layers below the fault worked; on a healthy run all of them did
          const passed = done && (symptom.layer === null || i > faultIdx);
          const color = isFault ? SCENE_COLORS.danger : passed ? SCENE_COLORS.success : SCENE_COLORS.muted;
          return (
            <group key={l.id} position={[STACK_X, 1.9 - i * 0.62, 0]}>
              <mesh>
                <boxGeometry args={[2.3, 0.5, 0.5]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={isFault ? 0.8 : passed ? 0.3 : 0.05}
                  transparent
                  opacity={isFault ? 0.55 : 0.2}
                  depthWrite={false}
                />
                <Edges color={color} />
              </mesh>
              <Label3D position={[0, 0, 0.3]}>
                <span className={`block text-center text-[10px] ${isFault ? 'text-danger' : passed ? 'text-success' : 'text-muted-foreground'}`}>
                  {l.label}
                  <span className="block text-muted-foreground">{l.tool}</span>
                </span>
              </Label3D>
            </group>
          );
        })}
        <Label3D position={[STACK_X, 2.3, 0]} align="above">
          <span className="text-[10px] text-muted-foreground">check bottom-up</span>
        </Label3D>

        {hop && (
          <Packet key={`${runId}-${hopIndex}`} hop={hop} hopKey={runId * 100 + hopIndex} reducedMotion={reducedMotion} />
        )}
      </SceneCanvas>
      <SceneControls>
        <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
          <Search className="size-3.5" />
          symptom:
        </span>
        {SYMPTOMS.map(s => (
          <SceneButton key={s.id} onClick={() => pick(s)} active={symptom?.id === s.id} disabled={running}>
            {s.button}
          </SceneButton>
        ))}
        <SceneButton onClick={() => { setSymptom(null); setRunning(false); }} disabled={running}>
          <RotateCcw className="size-3.5" />
        </SceneButton>
        <div className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {!symptom && 'Pick a symptom. Before the packet moves, guess which box and which layer will light up red.'}
          {symptom && running && `Tracing… ${hop?.tag ?? ''}`}
          {done && <p>{symptom.verdict}</p>}
          {done && (
            <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-background/70 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
              {symptom.evidence}
            </pre>
          )}
        </div>
      </SceneControls>
    </>
  );
}
