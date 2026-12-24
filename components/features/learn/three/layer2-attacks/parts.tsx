'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Color, type Group, type InstancedMesh, MathUtils, Object3D } from 'three';

import { Label3D, SCENE_COLORS } from '@/components/features/learn/three/scene-canvas';

export type Vec3 = [number, number, number];
export type HostId = 'victim' | 'hostB' | 'gateway' | 'attacker';

export const SWITCH: Vec3 = [0, 0, 0];
export const HOP_MS = 950;

export const HOSTS: Record<
  HostId,
  { pos: Vec3; name: string; ip: string; mac: string; port: number; color: string }
> = {
  victim: {
    pos: [-4.5, 1.25, 0],
    name: 'Victim laptop',
    ip: '192.168.1.20',
    mac: '…:0a',
    port: 1,
    color: SCENE_COLORS.text,
  },
  hostB: {
    pos: [-4.5, -1.35, 0],
    name: 'Printer',
    ip: '192.168.1.30',
    mac: '…:0b',
    port: 2,
    color: SCENE_COLORS.text,
  },
  gateway: {
    pos: [4.5, 1.25, 0],
    name: 'Gateway → internet',
    ip: '192.168.1.1',
    mac: '…:01',
    port: 4,
    color: SCENE_COLORS.success,
  },
  attacker: {
    pos: [4.5, -1.35, 0],
    name: 'Attacker',
    ip: '192.168.1.66',
    mac: '…:66',
    port: 3,
    color: SCENE_COLORS.danger,
  },
};

export type Tone = 'normal' | 'arp' | 'drop' | 'flood';
export type Hop = {
  from: Vec3;
  /** Several targets = the switch flooding one frame out of many ports */
  to: Vec3[];
  tag: string;
  tone: Tone;
  text: string;
  done?: () => void;
};

const TONE_COLOR: Record<Tone, string> = {
  normal: SCENE_COLORS.accent,
  arp: SCENE_COLORS.danger,
  drop: SCENE_COLORS.warning,
  flood: SCENE_COLORS.violet,
};

export function Device({
  pos,
  color,
  size = [0.8, 0.5, 0.55],
  glow = 0.2,
}: {
  pos: Vec3;
  color: string;
  size?: Vec3;
  glow?: number;
}) {
  return (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={glow}
        transparent
        opacity={0.4}
        depthWrite={false}
      />
      <Edges color={color} />
    </mesh>
  );
}

function Blip({
  from,
  to,
  hopKey,
  color,
  reducedMotion,
  children,
}: {
  from: Vec3;
  to: Vec3;
  hopKey: number;
  color: string;
  reducedMotion: boolean;
  children?: ReactNode;
}) {
  const group = useRef<Group>(null);
  const prog = useRef({ key: -1, t: 0 });
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (prog.current.key !== hopKey) prog.current = { key: hopKey, t: 0 };
    const p = prog.current;
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((HOP_MS * 0.8) / 1000));
    g.position.set(
      MathUtils.lerp(from[0], to[0], p.t),
      MathUtils.lerp(from[1], to[1], p.t) + 0.05,
      0.45,
    );
  });
  return (
    <group ref={group} position={[from[0], from[1], 0.45]}>
      <mesh>
        <boxGeometry args={[0.28, 0.18, 0.18]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.8}
          toneMapped={false}
        />
      </mesh>
      {children}
    </group>
  );
}

/** One frame in flight; several copies when the switch floods. */
export function Frames({
  hop,
  hopKey,
  reducedMotion,
}: {
  hop: Hop | null;
  hopKey: number;
  reducedMotion: boolean;
}) {
  if (!hop) return null;
  const color = TONE_COLOR[hop.tone];
  return (
    <>
      {hop.to.map((to, i) => (
        <Blip
          key={`${hopKey}-${to.join()}`}
          from={hop.from}
          to={to}
          hopKey={hopKey}
          color={color}
          reducedMotion={reducedMotion}
        >
          {i === 0 && (
            <Label3D position={[0, -0.18, 0]} align="below">
              <span
                className="block rounded border bg-popover/95 px-1.5 py-0.5 text-[10px]"
                style={{ borderColor: color }}
              >
                {hop.tag}
              </span>
            </Label3D>
          )}
        </Blip>
      ))}
    </>
  );
}

const CAM_COLS = 12;
const CAM_ROWS = 4;
export const CAM_SLOTS = CAM_COLS * CAM_ROWS;
const LEGIT = 4;

/**
 * The switch's CAM (MAC address) table as a wall of slots behind it.
 * `fill` 0..1 is how many slots are taken; once `flooded`, every slot is a
 * bogus attacker MAC (the legitimate entries have aged out).
 */
export function CamWall({
  fill,
  flooded,
  reducedMotion,
}: {
  fill: number;
  flooded: boolean;
  reducedMotion: boolean;
}) {
  const mesh = useRef<InstancedMesh>(null);
  const shown = useRef(0);
  const [dummy] = useState(() => new Object3D());

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const legit = new Color(SCENE_COLORS.accent);
    const fake = new Color(SCENE_COLORS.danger);
    for (let i = 0; i < CAM_SLOTS; i++) m.setColorAt(i, !flooded && i < LEGIT ? legit : fake);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [flooded]);

  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    const target = fill * CAM_SLOTS;
    shown.current = reducedMotion
      ? target
      : MathUtils.damp(shown.current, target, target > shown.current ? 2.2 : 6, dt);
    for (let i = 0; i < CAM_SLOTS; i++) {
      const col = i % CAM_COLS;
      const row = Math.floor(i / CAM_COLS);
      const s = MathUtils.clamp(shown.current - i, 0, 1);
      dummy.position.set(-1.65 + col * 0.3, 0.5 + row * 0.24, -0.55);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, CAM_SLOTS]}>
      <boxGeometry args={[0.24, 0.18, 0.12]} />
      <meshStandardMaterial emissiveIntensity={0.4} transparent opacity={0.85} />
    </instancedMesh>
  );
}
