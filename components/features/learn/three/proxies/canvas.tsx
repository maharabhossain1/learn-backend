'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { RotateCcw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, MathUtils } from 'three';

import {
  buildTrace,
  type Hop,
  IP,
  type NodeId,
  SPOOF,
} from '@/components/features/learn/three/proxies/trace';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Vec3 = [number, number, number];

const POS: Record<NodeId, Vec3> = {
  client: [-5.7, 0, 0],
  fwd: [-3.0, 0, 0],
  rev: [1.1, 0, 0],
  app1: [4.3, 1.05, 0],
  app2: [4.3, -1.05, 0],
};
const NAME: Record<NodeId, string> = {
  client: 'Client',
  fwd: 'Forward proxy',
  rev: 'Reverse proxy (Nginx)',
  app1: 'app-1',
  app2: 'app-2',
};
const COLOR: Record<NodeId, string> = {
  client: SCENE_COLORS.text,
  fwd: SCENE_COLORS.pink,
  rev: SCENE_COLORS.cyan,
  app1: SCENE_COLORS.success,
  app2: SCENE_COLORS.success,
};
const HOP_MS = 1300;

function Packet({
  hop,
  hopKey,
  reducedMotion,
}: {
  hop: Hop | null;
  hopKey: number;
  reducedMotion: boolean;
}) {
  const group = useRef<Group>(null);
  const prog = useRef({ key: -1, t: 0 });
  useFrame((_, dt) => {
    const g = group.current;
    if (!g || !hop) return;
    if (prog.current.key !== hopKey) prog.current = { key: hopKey, t: 0 };
    const p = prog.current;
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((HOP_MS * 0.7) / 1000));
    const a = POS[hop.from];
    const b = POS[hop.to];
    g.position.set(MathUtils.lerp(a[0], b[0], p.t), MathUtils.lerp(a[1], b[1], p.t) + 0.55, 0.3);
  });
  if (!hop) return null;
  return (
    <group ref={group} position={[POS[hop.from][0], POS[hop.from][1] + 0.55, 0.3]}>
      <mesh>
        <boxGeometry args={[0.26, 0.18, 0.18]} />
        <meshStandardMaterial
          color={SCENE_COLORS.warning}
          emissive={SCENE_COLORS.warning}
          emissiveIntensity={1.8}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, 0.2, 0]} align="above">
        <span className="block rounded border border-warning/50 bg-popover/95 px-1.5 py-0.5 text-[10px]">
          {hop.src} → {hop.dst}
          {hop.xff && <span className="block text-warning">X-Forwarded-For: {hop.xff}</span>}
        </span>
      </Label3D>
    </group>
  );
}

export default function ProxiesScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [fwd, setFwd] = useState(false);
  const [rev, setRev] = useState(true);
  const [spoof, setSpoof] = useState(false);
  const [backend, setBackend] = useState<'app1' | 'app2'>('app1');
  const [hopIndex, setHopIndex] = useState(-1); // -1 = idle, hops.length = finished
  const [runId, setRunId] = useState(0);
  const trace = buildTrace(fwd, rev, spoof, backend);
  const running = hopIndex >= 0 && hopIndex < trace.hops.length;
  const hop = running ? trace.hops[hopIndex] : null;
  const finished = hopIndex >= trace.hops.length;

  useEffect(() => {
    if (!running || !inView) return;
    const t = setTimeout(() => setHopIndex(i => i + 1), reducedMotion ? HOP_MS * 1.3 : HOP_MS);
    return () => clearTimeout(t);
  }, [running, hopIndex, inView, reducedMotion]);

  // A node shows what it saw once the request has reached it.
  const reached = new Set<NodeId>(['client']);
  trace.hops.forEach((h, i) => {
    if (finished || i < hopIndex) reached.add(h.to);
  });

  const reconfigure = (fn: () => void) => {
    fn();
    setHopIndex(-1);
  };

  const visible = (id: NodeId) => (id === 'fwd' ? fwd : id === 'app2' ? rev : true);
  const route = [
    'client',
    ...(fwd ? ['fwd'] : []),
    ...(rev ? ['rev'] : []),
    rev ? backend : 'app1',
  ] as NodeId[];

  return (
    <>
      <SceneCanvas camera={{ position: [-0.4, 1.0, 9.6], fov: 45 }} target={[-0.4, 0.1, 0]}>
        {/* zones */}
        <mesh position={[-4.35, 0, -0.6]}>
          <boxGeometry args={[3.9, 3.4, 0.05]} />
          <meshStandardMaterial
            color={SCENE_COLORS.pink}
            transparent
            opacity={0.04}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
        <mesh position={[3.05, 0, -0.6]}>
          <boxGeometry args={[4.4, 3.4, 0.05]} />
          <meshStandardMaterial
            color={SCENE_COLORS.success}
            transparent
            opacity={0.04}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
        <Label3D position={[-4.35, -1.75, 0]} align="below">
          <span className="text-muted-foreground">client side</span>
        </Label3D>
        <Label3D position={[-0.8, -1.75, 0]} align="below">
          <span className="text-muted-foreground/70">internet</span>
        </Label3D>
        <Label3D position={[3.05, -1.75, 0]} align="below">
          <span className="text-muted-foreground">your infrastructure · 10.0.0.0/24</span>
        </Label3D>
        <Line
          points={route.map(id => POS[id])}
          color={SCENE_COLORS.warning}
          lineWidth={1.5}
          dashed
          dashSize={0.12}
          gapSize={0.1}
          transparent
          opacity={0.45}
        />
        {(Object.keys(POS) as NodeId[]).filter(visible).map(id => {
          const view = reached.has(id) ? trace.views[id] : undefined;
          const ip = id === 'app1' && !rev ? IP.rev : IP[id];
          const top = id === 'app1' && rev;
          return (
            <group key={id}>
              <mesh position={POS[id]}>
                <boxGeometry args={id === 'rev' ? [0.6, 1.3, 0.8] : [0.75, 0.5, 0.6]} />
                <meshStandardMaterial
                  color={COLOR[id]}
                  emissive={COLOR[id]}
                  emissiveIntensity={hop?.to === id ? 0.9 : 0.2}
                  transparent
                  opacity={0.4}
                  depthWrite={false}
                />
                <Edges color={COLOR[id]} />
              </mesh>
              <Label3D
                position={[POS[id][0], POS[id][1] + (top ? 0.4 : id === 'rev' ? -0.75 : -0.4), 0]}
                align={top ? 'above' : 'below'}
              >
                <span className="block text-center">
                  <span style={{ color: COLOR[id] }}>{NAME[id]}</span>
                  <span className="ml-1 text-[10px] text-muted-foreground">{ip}</span>
                  {view?.map(line => (
                    <span
                      key={line}
                      className={`block text-[10px] ${line.startsWith('trust') ? 'text-success' : spoof && line.includes(SPOOF) ? 'text-danger' : 'text-secondary-foreground'}`}
                    >
                      {line}
                    </span>
                  ))}
                </span>
              </Label3D>
            </group>
          );
        })}
        <Packet hop={hop} hopKey={runId * 10 + hopIndex} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (finished && rev) setBackend(b => (b === 'app1' ? 'app2' : 'app1'));
            setHopIndex(0);
            setRunId(r => r + 1);
          }}
          disabled={running}
        >
          <Send className="size-3.5" />
          Send request
        </SceneButton>
        <SceneButton
          onClick={() => reconfigure(() => setFwd(v => !v))}
          active={fwd}
          disabled={running}
        >
          Forward proxy
        </SceneButton>
        <SceneButton
          onClick={() => reconfigure(() => setRev(v => !v))}
          active={rev}
          disabled={running}
        >
          Reverse proxy
        </SceneButton>
        <SceneButton
          onClick={() => reconfigure(() => setSpoof(v => !v))}
          active={spoof}
          disabled={running}
        >
          Client fakes XFF
        </SceneButton>
        <SceneButton onClick={() => reconfigure(() => setBackend('app1'))} disabled={running}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {hop
            ? hop.text
            : finished
              ? trace.summary
              : 'Toggle which proxies exist, then send a request. Each box shows what it can see once the request reaches it.'}
        </p>
      </SceneControls>
    </>
  );
}
