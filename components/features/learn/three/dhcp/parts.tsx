'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { type Group, type InstancedMesh, type Mesh, MathUtils, Object3D } from 'three';

import { Label3D, SCENE_COLORS } from '@/components/features/learn/three/scene-canvas';

export type Vec3 = [number, number, number];
export type NodeId = 'client' | 'peer' | 'server' | 'rogue';

export const HOP_MS = 1150;
export const POOL_SIZE = 100;
export const SWITCH: Vec3 = [0, -0.2, 0];
export const NODES: Record<NodeId, { pos: Vec3; ip: string }> = {
  client: { pos: [-4.6, -0.2, 0], ip: '0.0.0.0' },
  peer: { pos: [-2.3, 2.0, 0], ip: '192.168.1.20' },
  server: { pos: [3.9, 1.6, 0], ip: '192.168.1.1' },
  rogue: { pos: [3.9, -2.0, 0], ip: '192.168.1.66' },
};

export type Shot = {
  from: Vec3;
  to: Vec3;
  color: string;
  tag?: string;
  /** Stops at `to` and turns red: the switch discarded it */
  drop?: boolean;
  /** >1 arrives sooner */
  speed?: number;
};

export type Hop = {
  shots: Shot[];
  text: string;
  /** Show the DISCOVER flood stream (starvation attack) during this hop */
  stream?: boolean;
  done?: () => void;
};

export type ClientCfg = { kind: 'ok' | 'rogue' | 'apipa'; ip: string; gw: string; dns: string };

export const MSG_COLOR = {
  discover: SCENE_COLORS.accent,
  offer: SCENE_COLORS.success,
  request: SCENE_COLORS.cyan,
  ack: SCENE_COLORS.violet,
  rogue: SCENE_COLORS.danger,
} as const;

export function Packet({
  shot,
  hopKey,
  reducedMotion,
}: {
  shot: Shot;
  hopKey: number;
  reducedMotion: boolean;
}) {
  const group = useRef<Group>(null);
  const prog = useRef({ key: -1, t: 0 });
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (prog.current.key !== hopKey) prog.current = { key: hopKey, t: 0 };
    const p = prog.current;
    const dur = (HOP_MS * 0.8) / 1000 / (shot.speed ?? 1);
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / dur);
    g.position.set(
      MathUtils.lerp(shot.from[0], shot.to[0], p.t),
      MathUtils.lerp(shot.from[1], shot.to[1], p.t) + 0.05,
      0.3,
    );
  });
  const color = shot.drop ? SCENE_COLORS.danger : shot.color;
  return (
    <group ref={group} position={[shot.from[0], shot.from[1], 0.3]}>
      <mesh>
        <boxGeometry args={[0.26, 0.18, 0.18]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.8}
          toneMapped={false}
        />
      </mesh>
      {shot.tag && (
        <Label3D position={[0, 0.16, 0]} align="above">
          <span
            className="block rounded border bg-popover/95 px-1.5 py-0.5 text-[10px]"
            style={{ borderColor: color }}
          >
            {shot.tag}
            {shot.drop && <span className="block text-danger">untrusted port → dropped</span>}
          </span>
        </Label3D>
      )}
    </group>
  );
}

/** Starvation flood: many DISCOVERs with fake MACs streaming attacker → switch → server. */
export function DiscoverFlood({
  blocked,
  reducedMotion,
}: {
  blocked: boolean;
  reducedMotion: boolean;
}) {
  const COUNT = 36;
  const mesh = useRef<InstancedMesh>(null);
  const [dummy] = useState(() => new Object3D());
  const a = NODES.rogue.pos;
  const b = SWITCH;
  const c = NODES.server.pos;
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const time = reducedMotion ? 0.35 : clock.elapsedTime;
    for (let i = 0; i < COUNT; i++) {
      const t = (time * 0.7 + i / COUNT) % 1;
      // first half of the path: attacker → switch, second half: switch → server
      const [p, q, k] = t < 0.5 ? [a, b, t * 2] : [b, c, (t - 0.5) * 2];
      const passes = !blocked || i % 9 === 0; // rate limit lets a trickle through
      const visible = t < 0.5 || passes;
      dummy.position.set(
        MathUtils.lerp(p[0], q[0], k),
        MathUtils.lerp(p[1], q[1], k) + ((i % 5) - 2) * 0.05,
        0.3 + ((i % 3) - 1) * 0.08,
      );
      dummy.scale.setScalar(visible ? 1 : 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]}>
      <boxGeometry args={[0.12, 0.09, 0.09]} />
      <meshStandardMaterial
        color={SCENE_COLORS.danger}
        emissive={SCENE_COLORS.danger}
        emissiveIntensity={1.4}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/** Free-lease gauge above the DHCP server; eases toward `free / POOL_SIZE`. */
export function PoolGauge({ free }: { free: number }) {
  const bar = useRef<Mesh>(null);
  const [x, y] = NODES.server.pos;
  const W = 1.6;
  useFrame((_, dt) => {
    const m = bar.current;
    if (!m) return;
    const target = Math.max(0.001, free / POOL_SIZE);
    m.scale.x = MathUtils.damp(m.scale.x, target, 6, dt);
    m.position.x = -W / 2 + (W * m.scale.x) / 2;
  });
  const color = free === 0 ? SCENE_COLORS.danger : SCENE_COLORS.success;
  return (
    <group position={[x, y + 0.75, 0]}>
      <mesh>
        <boxGeometry args={[W, 0.14, 0.14]} />
        <meshStandardMaterial color={SCENE_COLORS.border} transparent opacity={0.5} />
      </mesh>
      <mesh ref={bar}>
        <boxGeometry args={[W, 0.16, 0.16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
      </mesh>
      <Label3D position={[0, 0.12, 0]} align="above">
        <span className="text-[10px] text-muted-foreground">
          free leases{' '}
          <span className={free === 0 ? 'text-danger' : 'text-success'}>
            {free}/{POOL_SIZE}
          </span>
        </span>
      </Label3D>
    </group>
  );
}

export function Device({
  pos,
  color,
  size = [0.75, 0.45, 0.5],
  dim = false,
}: {
  pos: Vec3;
  color: string;
  size?: Vec3;
  dim?: boolean;
}) {
  return (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={dim ? 0.02 : 0.25}
        transparent
        opacity={dim ? 0.12 : 0.4}
        depthWrite={false}
      />
      <Edges color={dim ? SCENE_COLORS.border : color} />
    </mesh>
  );
}
