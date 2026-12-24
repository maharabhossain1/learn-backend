'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { type Group, type InstancedMesh, MathUtils, Object3D } from 'three';

import { Label3D, SCENE_COLORS } from '@/components/features/learn/three/scene-canvas';

export type Vec3 = [number, number, number];
export type NodeId = 'client' | 'resolver' | 'auth' | 'attacker';

export const NODES: Record<NodeId, { pos: Vec3; name: string; sub: string; color: string }> = {
  client: { pos: [-5, -1.7, 0], name: 'Your app', sub: 'asks the resolver', color: SCENE_COLORS.text },
  resolver: {
    pos: [-1.9, -0.2, 0],
    name: 'Recursive resolver',
    sub: 'caches answers for everyone',
    color: SCENE_COLORS.accent,
  },
  auth: {
    pos: [3.9, 1.5, 0],
    name: 'ns1.bank.example',
    sub: 'authoritative',
    color: SCENE_COLORS.success,
  },
  attacker: {
    pos: [3.9, -1.9, 0],
    name: 'Attacker',
    sub: 'off-path: can’t see the query',
    color: SCENE_COLORS.danger,
  },
};

export type Hop = {
  from: NodeId;
  to: NodeId;
  tag: string;
  tone: 'query' | 'legit' | 'forged';
  ms: number;
  /** Attacker sprays forged replies at the resolver during this hop */
  spray?: boolean;
  text: string;
  done?: () => void;
};

export const TONE_COLOR = {
  query: SCENE_COLORS.accent,
  legit: SCENE_COLORS.success,
  forged: SCENE_COLORS.danger,
} as const;

export function ServerBox({ id, flash }: { id: NodeId; flash?: string | null }) {
  const n = NODES[id];
  const color = flash ?? n.color;
  return (
    <mesh position={n.pos}>
      <boxGeometry args={id === 'resolver' ? [1.1, 0.7, 0.7] : [0.8, 0.5, 0.55]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={flash ? 0.9 : 0.2}
        transparent
        opacity={0.4}
        depthWrite={false}
      />
      <Edges color={color} />
    </mesh>
  );
}

export function Packet({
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
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((hop.ms * 0.85) / 1000));
    const a = NODES[hop.from].pos;
    const b = NODES[hop.to].pos;
    g.position.set(
      MathUtils.lerp(a[0], b[0], p.t),
      MathUtils.lerp(a[1], b[1], p.t) + 0.05,
      0.4,
    );
  });
  if (!hop) return null;
  const color = TONE_COLOR[hop.tone];
  return (
    <group ref={group} position={NODES[hop.from].pos}>
      <mesh>
        <boxGeometry args={[0.3, 0.2, 0.2]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.8}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, 0.2, 0]} align="above">
        <span
          className="block rounded border bg-popover/95 px-1.5 py-0.5 text-[10px]"
          style={{ borderColor: color }}
        >
          {hop.tag}
        </span>
      </Label3D>
    </group>
  );
}

const SPRAY = 28;

/** A stream of forged replies from the attacker to the resolver (instanced). */
export function Spray({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const mesh = useRef<InstancedMesh>(null);
  const clock = useRef(0);
  const [dummy] = useState(() => new Object3D());
  const a = NODES.attacker.pos;
  const b = NODES.resolver.pos;

  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    clock.current += reducedMotion ? 0 : dt;
    for (let i = 0; i < SPRAY; i++) {
      const t = (clock.current * 0.9 + i / SPRAY) % 1;
      // fan the stream out a little so it reads as many packets, not one line
      const spread = Math.sin(i * 2.4) * 0.35 * Math.sin(t * Math.PI);
      dummy.position.set(
        MathUtils.lerp(a[0], b[0] + 0.5, t),
        MathUtils.lerp(a[1], b[1] - 0.2, t) + spread,
        0.3 + Math.cos(i * 1.7) * 0.25,
      );
      dummy.scale.setScalar(active ? (reducedMotion ? 0.8 : 1) : 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, SPRAY]}>
      <boxGeometry args={[0.16, 0.1, 0.1]} />
      <meshStandardMaterial
        color={SCENE_COLORS.danger}
        emissive={SCENE_COLORS.danger}
        emissiveIntensity={1.4}
        toneMapped={false}
      />
    </instancedMesh>
  );
}
