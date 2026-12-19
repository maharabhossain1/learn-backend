'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Plus, RotateCcw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type InstancedMesh, Object3D, Vector3 } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Mode = 'l4' | 'l7' | 'client';

const MODES: Record<Mode, { label: string; lb: string | null; text: string }> = {
  l4: {
    label: 'L4 load balancer',
    lb: 'L4 LB (TCP)',
    text: 'One HTTP/2 connection, pinned to one pod when it opened. The LB forwards bytes — it never sees individual RPCs, so every RPC rides that connection to the same pod. Adding pods changes nothing.',
  },
  l7: {
    label: 'L7 proxy (Envoy)',
    lb: 'Envoy (L7)',
    text: 'The proxy terminates HTTP/2, reads each RPC (one stream each) and forwards it over its own connection to the next pod — round-robin per RPC. Even load, at the cost of one extra hop.',
  },
  client: {
    label: 'Client-side LB',
    lb: null,
    text: 'The client resolves every pod address (DNS / xDS) and keeps a connection to each, picking a pod per RPC. Even load and no extra hop — but the client must learn about new pods.',
  },
};

const RPCS = 30;
const LAUNCH_GAP = 0.14; // s between RPCs
const TRAVEL = 1.3; // s per RPC
const CLIENT = new Vector3(-3.9, 0, 0);
const LB = new Vector3(-1.1, 0, 0);
const POD_X = 1.5;
const podPos = (i: number, n: number) => new Vector3(POD_X, ((n - 1) / 2 - i) * 0.78, 0);

function pathFor(mode: Mode, pod: number, n: number): Vector3[] {
  return mode === 'client' ? [CLIENT, podPos(pod, n)] : [CLIENT, LB, podPos(pod, n)];
}
const podFor = (mode: Mode, i: number, n: number) => (mode === 'l4' ? 0 : i % n);

function Rpcs({ mode, pods, startedAt }: { mode: Mode; pods: number; startedAt: number }) {
  const ref = useRef<InstancedMesh>(null);
  const [dummy] = useState(() => new Object3D());
  const [a] = useState(() => new Vector3());
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const t = (performance.now() - startedAt) / 1000;
    for (let i = 0; i < RPCS; i++) {
      const p = (t - i * LAUNCH_GAP) / TRAVEL;
      if (p < 0 || p > 1) {
        dummy.scale.setScalar(0);
      } else {
        const path = pathFor(mode, podFor(mode, i, pods), pods);
        const seg = p * (path.length - 1);
        const k = Math.min(Math.floor(seg), path.length - 2);
        a.lerpVectors(path[k], path[k + 1], seg - k);
        dummy.position.copy(a);
        dummy.scale.setScalar(1);
      }
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, RPCS]}>
      <boxGeometry args={[0.13, 0.13, 0.13]} />
      <meshStandardMaterial
        color={SCENE_COLORS.cyan}
        emissive={SCENE_COLORS.cyan}
        emissiveIntensity={1.8}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

function Station({
  position,
  size,
  color,
  label,
  labelSide = 'above',
}: {
  position: Vector3;
  size: [number, number, number];
  color: string;
  label: string;
  labelSide?: 'above' | 'below';
}) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={size} />
        <meshStandardMaterial color={color} transparent opacity={0.28} depthWrite={false} />
        <Edges color={color} />
      </mesh>
      <Label3D
        position={[0, (labelSide === 'above' ? 1 : -1) * (size[1] / 2 + 0.08), 0]}
        align={labelSide}
      >
        <span style={{ color }}>{label}</span>
      </Label3D>
    </group>
  );
}

export default function GrpcLoadBalancingScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [mode, setMode] = useState<Mode>('l4');
  const [pods, setPods] = useState(4);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const total = (RPCS - 1) * LAUNCH_GAP + TRAVEL;
  const running = startedAt !== null && elapsed < total;

  useEffect(() => {
    if (startedAt === null || !inView || reducedMotion) return;
    const id = setInterval(() => {
      const e = (performance.now() - startedAt) / 1000;
      setElapsed(e);
      if (e >= total) clearInterval(id);
    }, 120);
    return () => clearInterval(id);
  }, [startedAt, inView, reducedMotion, total]);

  const counts = Array.from({ length: pods }, () => 0);
  if (startedAt !== null) {
    for (let i = 0; i < RPCS; i++) {
      if (elapsed >= i * LAUNCH_GAP + TRAVEL) counts[podFor(mode, i, pods)]++;
    }
  }
  const arrived = counts.reduce((s, c) => s + c, 0);
  const connections = mode === 'l4' ? 1 : mode === 'l7' ? `1 + ${pods}` : pods;

  function reset(next: Partial<{ mode: Mode; pods: number }>) {
    if (next.mode) setMode(next.mode);
    if (next.pods) setPods(next.pods);
    setStartedAt(null);
    setElapsed(0);
  }

  function send() {
    setStartedAt(performance.now());
    setElapsed(reducedMotion ? Infinity : 0);
  }

  const lbInfo = MODES[mode];
  const podPositions = Array.from({ length: pods }, (_, i) => podPos(i, pods));

  return (
    <>
      <SceneCanvas camera={{ position: [0.3, 2.1, 7.9], fov: 44 }} target={[0.3, -0.1, 0]} bloom>
        <Station
          position={CLIENT}
          size={[1.1, 1.1, 1.1]}
          color={SCENE_COLORS.violet}
          label="client service"
        />
        {lbInfo.lb && (
          <Station
            position={LB}
            size={[0.7, 1.4, 1]}
            color={SCENE_COLORS.warning}
            label={lbInfo.lb}
          />
        )}
        {podPositions.map((p, i) => {
          const share = arrived ? counts[i] / arrived : 0;
          const hot = arrived > 4 && share > 0.6;
          const color = hot
            ? SCENE_COLORS.danger
            : counts[i]
              ? SCENE_COLORS.success
              : SCENE_COLORS.muted;
          return (
            <group key={i} position={p}>
              <mesh>
                <boxGeometry args={[0.55, 0.5, 0.55]} />
                <meshStandardMaterial color={color} transparent opacity={0.35} depthWrite={false} />
                <Edges color={color} />
              </mesh>
              <mesh
                position={[0.45 + (counts[i] / RPCS) * 0.8, 0, 0]}
                scale={[Math.max(counts[i], 0.05) / RPCS, 1, 1]}
              >
                <boxGeometry args={[1.6, 0.22, 0.22]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
              </mesh>
              <Label3D position={[0.55 + (counts[i] / RPCS) * 1.6, 0, 0]}>
                <span className="ml-1 block translate-x-1/2" style={{ color }}>
                  pod-{i + 1} · {counts[i]} RPC{counts[i] === 1 ? '' : 's'}
                </span>
              </Label3D>
            </group>
          );
        })}

        {/* TCP connections (each line = one HTTP/2 connection) */}
        {mode === 'l4' && (
          <Line points={[CLIENT, LB, podPositions[0]]} color={SCENE_COLORS.accent} lineWidth={4} />
        )}
        {mode === 'l7' && (
          <>
            <Line points={[CLIENT, LB]} color={SCENE_COLORS.accent} lineWidth={4} />
            {podPositions.map((p, i) => (
              <Line
                key={i}
                points={[LB, p]}
                color={SCENE_COLORS.accent}
                lineWidth={2}
                transparent
                opacity={0.7}
              />
            ))}
          </>
        )}
        {mode === 'client' &&
          podPositions.map((p, i) => (
            <Line
              key={i}
              points={[CLIENT, p]}
              color={SCENE_COLORS.accent}
              lineWidth={2}
              transparent
              opacity={0.7}
            />
          ))}
        {mode === 'l4' &&
          podPositions
            .slice(1)
            .map((p, i) => (
              <Line
                key={i}
                points={[LB, p]}
                color={SCENE_COLORS.border}
                lineWidth={1}
                dashed
                dashSize={0.12}
                gapSize={0.1}
              />
            ))}
        <Label3D position={[-2.5, -0.95, 0]} align="below">
          <span className="text-muted-foreground">
            TCP connections: <span style={{ color: SCENE_COLORS.accent }}>{connections}</span>
          </span>
        </Label3D>

        {startedAt !== null && !reducedMotion && (
          <Rpcs
            key={`${mode}-${pods}-${startedAt}`}
            mode={mode}
            pods={pods}
            startedAt={startedAt}
          />
        )}
      </SceneCanvas>
      <SceneControls>
        {(Object.keys(MODES) as Mode[]).map(m => (
          <SceneButton key={m} onClick={() => reset({ mode: m })} active={mode === m}>
            {MODES[m].label}
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <SceneButton onClick={send} disabled={running}>
          <Send className="size-3.5" />
          Send {RPCS} RPCs
        </SceneButton>
        <SceneButton onClick={() => reset({ pods: pods === 4 ? 6 : 4 })}>
          {pods === 4 ? <Plus className="size-3.5" /> : <RotateCcw className="size-3.5" />}
          {pods === 4 ? 'Scale to 6 pods' : 'Back to 4 pods'}
        </SceneButton>
        <p className="min-h-10 w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            {arrived}/{RPCS} delivered
          </span>
          {lbInfo.text}
        </p>
      </SceneControls>
    </>
  );
}
