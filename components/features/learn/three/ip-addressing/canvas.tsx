'use client';

import type { ThreeEvent } from '@react-three/fiber';
import { useFrame } from '@react-three/fiber';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Color, type InstancedMesh, Object3D } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

/**
 * 10.0.0.0/22 = four /24 tiles (third octet 0–3) of 16×16 host cubes.
 * The prefix control re-splits the same 1,024 addresses into subnets.
 */
const HOSTS = 1024;
const S = 0.2; // cube pitch
const CUBE = 0.15;
const MIN_P = 22;
const MAX_P = 30;

const blockSize = (p: number) => 2 ** (32 - p);
const ipOf = (h: number) => `10.0.${Math.floor(h / 256)}.${h % 256}`;

function rawTarget(h: number, p: number): [number, number] {
  const B = blockSize(p);
  const tile = Math.floor(h / 256);
  const last = h % 256;
  const r = Math.floor(last / 16);
  const c = last % 16;
  const tileX = (tile % 2) * (16 * S + (p >= 24 ? 0.75 : 0.25));
  const tileZ = Math.floor(tile / 2) * (16 * S + (p >= 23 ? 0.75 : 0.25));
  let gx = 0;
  let gz = 0;
  if (B < 256) {
    if (B >= 16) gz = Math.floor(last / B) * (B >= 64 ? 0.16 : 0.08);
    else {
      gz = r * 0.05;
      gx = Math.floor(c / B) * 0.1;
    }
  }
  return [tileX + c * S + gx, tileZ + r * S + gz];
}

/** Host position, centred on the origin for the current split. */
function hostTarget(h: number, p: number): [number, number, number] {
  const [x, z] = rawTarget(h, p);
  const cx = (rawTarget(0, p)[0] + rawTarget(256 + 15, p)[0]) / 2;
  const cz = (rawTarget(0, p)[1] + rawTarget(1023, p)[1]) / 2;
  return [x - cx, 0, z - cz];
}

const BLOCK_A = new Color(SCENE_COLORS.accent);
const BLOCK_B = new Color(SCENE_COLORS.violet);
const RESERVED = new Color(SCENE_COLORS.danger).multiplyScalar(0.55);
const PICKED = new Color(SCENE_COLORS.warning);

function Hosts({
  prefix,
  picked,
  onPick,
  reducedMotion,
}: {
  prefix: number;
  picked: number;
  onPick: (h: number) => void;
  reducedMotion: boolean;
}) {
  const cubes = useRef<InstancedMesh>(null);
  const slabs = useRef<InstancedMesh>(null);
  const curRef = useRef<Float32Array | null>(null);
  const [dummy] = useState(() => new Object3D());
  const settled = useRef(false);
  const B = blockSize(prefix);
  const pickedBlock = Math.floor(picked / B);

  // colours + slab layout whenever the split or the selection changes
  useEffect(() => {
    const mesh = cubes.current;
    const slab = slabs.current;
    if (!mesh || !slab) return;
    const c = new Color();
    for (let h = 0; h < HOSTS; h++) {
      const block = Math.floor(h / B);
      const pos = h % B;
      if (h === picked) c.copy(PICKED);
      else if (pos === 0 || pos === B - 1) c.copy(RESERVED);
      else {
        c.copy(block % 2 ? BLOCK_B : BLOCK_A);
        c.multiplyScalar(block === pickedBlock ? 1.15 : 0.45);
      }
      mesh.setColorAt(h, c);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    const n = HOSTS / B;
    for (let b = 0; b < n; b++) {
      let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let h = b * B; h < (b + 1) * B; h++) {
        const [x, , z] = hostTarget(h, prefix);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      dummy.position.set((x0 + x1) / 2, -0.13, (z0 + z1) / 2);
      dummy.scale.set(x1 - x0 + 0.17, 0.05, z1 - z0 + 0.17);
      dummy.updateMatrix();
      slab.setMatrixAt(b, dummy.matrix);
      c.copy(b % 2 ? BLOCK_B : BLOCK_A).multiplyScalar(b === pickedBlock ? 0.9 : 0.25);
      slab.setColorAt(b, c);
    }
    slab.count = n;
    slab.instanceMatrix.needsUpdate = true;
    if (slab.instanceColor) slab.instanceColor.needsUpdate = true;
    settled.current = false;
  }, [prefix, picked, B, pickedBlock, dummy]);

  useFrame((_, dt) => {
    const mesh = cubes.current;
    if (!mesh || settled.current) return;
    curRef.current ??= new Float32Array(HOSTS * 3).fill(Number.NaN);
    const cur = curRef.current;
    const k = reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
    let moving = false;
    for (let h = 0; h < HOSTS; h++) {
      const [tx, ty, tz] = hostTarget(h, prefix);
      const lift = h === picked ? 0.22 : ty;
      const i = h * 3;
      if (Number.isNaN(cur[i])) [cur[i], cur[i + 1], cur[i + 2]] = [tx, lift, tz];
      cur[i] += (tx - cur[i]) * k;
      cur[i + 1] += (lift - cur[i + 1]) * k;
      cur[i + 2] += (tz - cur[i + 2]) * k;
      if (Math.abs(tx - cur[i]) + Math.abs(tz - cur[i + 2]) + Math.abs(lift - cur[i + 1]) > 1e-3)
        moving = true;
      dummy.position.set(cur[i], cur[i + 1], cur[i + 2]);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mesh.setMatrixAt(h, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    settled.current = !moving;
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined) onPick(e.instanceId);
  };

  const [px, , pz] = hostTarget(picked, prefix);
  const net = pickedBlock * B;

  return (
    <>
      <instancedMesh
        ref={cubes}
        args={[undefined, undefined, HOSTS]}
        onClick={click}
        onPointerOver={() => (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <boxGeometry args={[CUBE, CUBE, CUBE]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={slabs} args={[undefined, undefined, 256]} raycast={() => null}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      {[0, 1, 2, 3].map(t => {
        const right = t % 2 === 1;
        const [x, , z] = hostTarget(t * 256 + (right ? 15 : 0), prefix);
        return (
          <Label3D key={t} position={[x + (right ? 0.2 : -0.2), 0, z]}>
            <span
              className={`block text-[10px] text-muted-foreground ${right ? 'translate-x-1/2' : '-translate-x-1/2'}`}
            >
              10.0.{t}.x
            </span>
          </Label3D>
        );
      })}
      <Label3D position={[px, 0.32, pz]} align="above">
        <span className="rounded border border-warning/50 bg-popover/90 px-1.5 py-0.5 text-warning">
          {ipOf(picked)} <span className="text-muted-foreground">∈</span>{' '}
          <span className="text-accent">
            {ipOf(net)}/{prefix}
          </span>
        </span>
      </Label3D>
    </>
  );
}

const bits32 = (h: number) =>
  [10, 0, Math.floor(h / 256), h % 256].map(o => o.toString(2).padStart(8, '0')).join('');

/** Insert octet dots into a run of bits that starts at bit `from`. */
const dotted = (b: string, from: number) =>
  [...b].map((ch, i) => ((from + i) % 8 === 0 && from + i > 0 ? `.${ch}` : ch)).join('');

function maskOf(p: number) {
  const m = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
  return [24, 16, 8, 0].map(s => (m >>> s) & 255).join('.');
}

export default function SubnetBlocksScene() {
  const { reducedMotion } = useSceneEnv();
  const [prefix, setPrefix] = useState(24);
  const [picked, setPicked] = useState(130);
  const B = blockSize(prefix);
  const net = Math.floor(picked / B) * B;
  const bits = bits32(picked);
  const pos = picked - net;
  const role =
    pos === 0
      ? 'network address — not assignable'
      : pos === B - 1
        ? 'broadcast — not assignable'
        : 'usable host';

  return (
    <>
      <SceneCanvas
        camera={{ position: [0, 7.6, 6.4], fov: 45 }}
        target={[0, -0.6, 0.1]}
        bloom={false}
      >
        <Hosts prefix={prefix} picked={picked} onPick={setPicked} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => setPrefix(p => Math.max(MIN_P, p - 1))}
          disabled={prefix <= MIN_P}
        >
          <Minus className="size-3.5" />
          bigger
        </SceneButton>
        <span className="font-mono text-sm font-semibold text-accent tabular-nums">/{prefix}</span>
        <SceneButton
          onClick={() => setPrefix(p => Math.min(MAX_P, p + 1))}
          disabled={prefix >= MAX_P}
        >
          <Plus className="size-3.5" />
          split
        </SceneButton>
        <span className="font-mono text-xs text-muted-foreground">mask {maskOf(prefix)}</span>
        <span className="ml-auto font-mono text-xs text-muted-foreground">
          click any cube to pick an address
        </span>
        <div className="w-full space-y-1 font-mono text-xs" aria-live="polite">
          <p className="break-all tracking-tight">
            <span className="text-accent">{dotted(bits.slice(0, prefix), 0)}</span>
            <span className="text-warning">{dotted(bits.slice(prefix), prefix)}</span>
            <span className="ml-2 text-muted-foreground">
              {prefix} network bits · {32 - prefix} host bits
            </span>
          </p>
          <p className="text-secondary-foreground">
            <span className="text-warning">{ipOf(picked)}</span> is a {role} in{' '}
            <span className="text-accent">
              {ipOf(net)}/{prefix}
            </span>{' '}
            ({ipOf(net)} – {ipOf(net + B - 1)}) · {HOSTS / B} subnet{HOSTS / B === 1 ? '' : 's'} of{' '}
            {B} · <strong>{B - 2} usable</strong> each
          </p>
        </div>
      </SceneControls>
    </>
  );
}
