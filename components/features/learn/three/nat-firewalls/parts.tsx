'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { type Group, MathUtils } from 'three';

import { Label3D, SCENE_COLORS } from '@/components/features/learn/three/scene-canvas';

export type Vec3 = [number, number, number];
export type HostId = 'A' | 'B';

export const PUBLIC_IP = '203.0.113.5';
export const SERVER = '93.184.216.34:443';
export const STRANGER = '198.51.100.66:40000';
export const HOSTS: Record<HostId | 'dev', { pos: Vec3; ip: string; name: string }> = {
  A: { pos: [-5, 1.0, 0], ip: '192.168.1.7', name: 'Laptop A' },
  B: { pos: [-5, -0.25, 0], ip: '192.168.1.9', name: 'Laptop B' },
  dev: { pos: [-5, -1.5, 0], ip: '192.168.1.20', name: 'Dev box (:3000)' },
};
export const ROUTER: Vec3 = [-0.9, -0.25, 0];
export const SERVER_POS: Vec3 = [4.4, 1.0, 0];
export const STRANGER_POS: Vec3 = [4.4, -1.5, 0];
export const TABLE_Y = 1.95;
export const TABLE_X = 0.7;
export const SRC_PORT = 51234; // both laptops happen to pick the same ephemeral port
export const HOP_MS = 1000;

export type Row = { key: string; inside: string; pub: string; fwd?: boolean };
export type Hop = {
  from: Vec3;
  to: Vec3;
  src: string;
  dst: string;
  tone: 'out' | 'in' | 'rewrite' | 'drop';
  text: string;
  done?: () => void;
};

export const TONE_COLOR = {
  out: SCENE_COLORS.accent,
  in: SCENE_COLORS.cyan,
  rewrite: SCENE_COLORS.warning,
  drop: SCENE_COLORS.danger,
} as const;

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
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((HOP_MS * 0.8) / 1000));
    g.position.set(
      MathUtils.lerp(hop.from[0], hop.to[0], p.t),
      MathUtils.lerp(hop.from[1], hop.to[1], p.t) + 0.05,
      0.3,
    );
    g.rotation.y = hop.tone === 'rewrite' && !reducedMotion ? p.t * Math.PI * 2 : 0;
  });
  if (!hop) return null;
  const color = TONE_COLOR[hop.tone];
  return (
    <group ref={group} position={[hop.from[0], hop.from[1], 0.3]}>
      <mesh>
        <boxGeometry args={[0.3, 0.2, 0.2]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.8}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, -0.2, 0]} align="below">
        <span
          className="block rounded border bg-popover/95 px-1.5 py-0.5 text-[10px]"
          style={{ borderColor: color }}
        >
          <span className="text-muted-foreground">src </span>
          {hop.src}
          <br />
          <span className="text-muted-foreground">dst </span>
          {hop.dst}
          {hop.tone === 'drop' && <span className="block text-danger">no mapping → dropped</span>}
        </span>
      </Label3D>
    </group>
  );
}

export function Device({
  pos,
  color,
  size = [0.7, 0.45, 0.5],
}: {
  pos: Vec3;
  color: string;
  size?: Vec3;
}) {
  return (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.2}
        transparent
        opacity={0.4}
        depthWrite={false}
      />
      <Edges color={color} />
    </mesh>
  );
}
