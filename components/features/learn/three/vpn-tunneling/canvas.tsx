'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Play, RotateCcw, StepForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, MathUtils } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type V3 = [number, number, number];
type Mode = 'none' | 'split' | 'full';
type Dest = 'corp' | 'web';
type Hop = {
  p: V3;
  text: string;
  inner: string;
  outer?: string;
  result?: 'ok' | 'fail';
};

const LAPTOP: V3 = [-4.8, 0, 0];
const WIFI: V3 = [-2.6, 0, 0];
const ISP: V3 = [-0.5, 0, 0];
const GW: V3 = [1.9, 0, 0];
const DB: V3 = [4.5, -0.5, 0];
const WEB: V3 = [0.7, 2.3, -0.4];
const WEB_ARRIVE: V3 = [1.5, 1.45, 0];

const MY_IP = '203.0.113.50';
const GW_IP = '198.51.100.10';
const TUN_IP = '10.99.0.2';
const DEST: Record<Dest, { ip: string; name: string }> = {
  corp: { ip: '10.20.0.14:5432', name: 'corp Postgres' },
  web: { ip: '140.82.112.3:443', name: 'github.com' },
};
const OUTER = `${MY_IP} → ${GW_IP} · UDP 51820`;

const ROUTES: Record<Mode, string[]> = {
  none: ['0.0.0.0/0 via wlan0'],
  split: ['10.20.0.0/16 via tun0', '0.0.0.0/0 via wlan0'],
  full: ['0.0.0.0/0 via tun0'],
};

function viaTunnel(mode: Mode, dest: Dest) {
  return mode === 'full' || (mode === 'split' && dest === 'corp');
}

function hops(mode: Mode, dest: Dest): Hop[] {
  const d = DEST[dest];
  if (!viaTunnel(mode, dest)) {
    const inner = `${MY_IP} → ${d.ip}`;
    const start: Hop[] = [
      { p: LAPTOP, inner, text: `The app builds a normal packet to ${d.ip}.` },
      {
        p: LAPTOP,
        inner,
        text: `Route lookup: only the default route matches (0.0.0.0/0 via wlan0) — no tunnel.`,
      },
      {
        p: WIFI,
        inner,
        text:
          dest === 'corp'
            ? 'Hotel Wi-Fi sees exactly where you are going: 10.20.0.14:5432, unencrypted headers.'
            : 'Hotel Wi-Fi sees you → 140.82.112.3:443. TLS hides the content, not the destination.',
      },
    ];
    if (dest === 'corp')
      return [
        ...start,
        {
          p: ISP,
          inner,
          result: 'fail',
          text: '10.20.0.14 is a private address — no router on the internet has a route to it. Dropped.',
        },
      ];
    return [
      ...start,
      { p: WEB_ARRIVE, inner, result: 'ok', text: `GitHub sees your own IP, ${MY_IP}.` },
    ];
  }
  const inner = `${TUN_IP} → ${d.ip}`;
  const route = mode === 'full' ? '0.0.0.0/0 via tun0' : '10.20.0.0/16 via tun0';
  const end: Hop =
    dest === 'corp'
      ? {
          p: DB,
          inner,
          result: 'ok',
          text: 'Delivered onto the corporate LAN unchanged — as if your laptop were in the office.',
        }
      : {
          p: WEB_ARRIVE,
          inner: `${GW_IP} → ${d.ip}`,
          result: 'ok',
          text: `Full tunnel: the gateway NATs it out to the internet. GitHub sees ${GW_IP}, not you.`,
        };
  return [
    {
      p: LAPTOP,
      inner,
      text: `The app builds a normal packet to ${d.ip} (source: tunnel IP ${TUN_IP}).`,
    },
    {
      p: LAPTOP,
      inner,
      text: `Route lookup: ${route} matches → handed to tun0, the WireGuard interface.`,
    },
    {
      p: [LAPTOP[0] + 1, 0, 0],
      inner,
      outer: OUTER,
      text: 'WireGuard encrypts the WHOLE packet — headers too — and wraps it in a new UDP packet to the gateway.',
    },
    {
      p: WIFI,
      inner,
      outer: OUTER,
      text: `Hotel Wi-Fi sees only UDP to ${GW_IP}:51820 and ciphertext. ${d.ip} is hidden inside.`,
    },
    {
      p: ISP,
      inner,
      outer: OUTER,
      text: 'Internet routers forward it normally — the outer destination is a real public IP.',
    },
    {
      p: GW,
      inner,
      text: 'Gateway decrypts, checks the source against your key’s AllowedIPs, and recovers the original packet.',
    },
    end,
  ];
}

function Node({
  pos,
  name,
  sub,
  color,
  shape = 'box',
  above = false,
}: {
  pos: V3;
  name: string;
  sub?: string;
  color: string;
  shape?: 'box' | 'ico' | 'cyl';
  above?: boolean;
}) {
  return (
    <group position={pos}>
      <mesh>
        {shape === 'box' && <boxGeometry args={[0.9, 0.6, 0.7]} />}
        {shape === 'ico' && <icosahedronGeometry args={[0.4, 0]} />}
        {shape === 'cyl' && <cylinderGeometry args={[0.3, 0.3, 0.3, 10]} />}
        <meshStandardMaterial
          color={SCENE_COLORS.panel}
          emissive={color}
          emissiveIntensity={0.15}
          flatShading
        />
        <Edges color={color} />
      </mesh>
      <Label3D position={[0, above ? 0.45 : -0.45, 0]} align={above ? 'above' : 'below'}>
        <span className="flex flex-col items-center">
          <span style={{ color }}>{name}</span>
          {sub && <span className="text-[10px] text-muted-foreground">{sub}</span>}
        </span>
      </Label3D>
    </group>
  );
}

function Packet({ hop, reducedMotion }: { hop: Hop; reducedMotion: boolean }) {
  const ref = useRef<Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-5 * dt);
    g.position.x = MathUtils.lerp(g.position.x, hop.p[0], k);
    g.position.y = MathUtils.lerp(g.position.y, hop.p[1] + 0.55, k);
  });
  const wrapped = !!hop.outer;
  const innerColor =
    hop.result === 'fail' ? SCENE_COLORS.danger : wrapped ? SCENE_COLORS.violet : SCENE_COLORS.cyan;
  return (
    <group ref={ref} position={[hop.p[0], hop.p[1] + 0.55, 0.4]}>
      <mesh>
        <boxGeometry args={[0.24, 0.24, 0.24]} />
        <meshStandardMaterial
          color={innerColor}
          emissive={innerColor}
          emissiveIntensity={wrapped ? 0.6 : 2}
          toneMapped={wrapped}
        />
      </mesh>
      {wrapped && (
        <mesh>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
          <meshStandardMaterial
            color={SCENE_COLORS.warning}
            emissive={SCENE_COLORS.warning}
            emissiveIntensity={1.6}
            transparent
            opacity={0.25}
            toneMapped={false}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.warning} />
        </mesh>
      )}
      <Label3D position={[0, 0.35, 0]} align="above">
        <span className="flex flex-col items-center gap-0.5 rounded border border-border bg-popover/90 px-1.5 py-1 text-[10px]">
          {wrapped && <span style={{ color: SCENE_COLORS.warning }}>outer: {hop.outer}</span>}
          <span style={{ color: wrapped ? SCENE_COLORS.violet : innerColor }}>
            {wrapped ? `inner, encrypted: ⟨${hop.inner}⟩` : hop.inner}
          </span>
        </span>
      </Label3D>
    </group>
  );
}

export default function VpnEncapsulationScene() {
  const { inView, reducedMotion } = useSceneEnv();
  const [mode, setMode] = useState<Mode>('split');
  const [dest, setDest] = useState<Dest>('corp');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const path = hops(mode, dest);
  const last = path.length - 1;
  const hop = path[Math.min(step, last)];
  const tunnel = viaTunnel(mode, dest);

  useEffect(() => {
    if (!playing || !inView) return;
    const t = setTimeout(() => {
      if (step >= last) setPlaying(false);
      else setStep(s => s + 1);
    }, 1600);
    return () => clearTimeout(t);
  }, [playing, inView, step, last]);

  const reset = () => {
    setStep(0);
    setPlaying(false);
  };
  const matched = tunnel
    ? mode === 'full'
      ? '0.0.0.0/0 via tun0'
      : '10.20.0.0/16 via tun0'
    : '0.0.0.0/0 via wlan0';

  return (
    <>
      <SceneCanvas camera={{ position: [0, 1.5, 7.8], fov: 46 }} target={[0, 0.45, 0]}>
        <Node pos={LAPTOP} name="laptop" sub={MY_IP} color={SCENE_COLORS.success} />
        <Label3D position={[LAPTOP[0] + 0.2, 1.6, 0]} align="above">
          <span className="flex flex-col rounded border border-border bg-popover/80 px-1.5 py-1 text-[10px]">
            <span className="text-muted-foreground">route table</span>
            {ROUTES[mode].map(r => (
              <span
                key={r}
                style={{
                  color: step >= 1 && r === matched ? SCENE_COLORS.warning : SCENE_COLORS.muted,
                }}
              >
                {r}
              </span>
            ))}
          </span>
        </Label3D>
        <Node
          pos={WIFI}
          name="hotel Wi-Fi"
          sub="sees every packet"
          color={SCENE_COLORS.pink}
          shape="cyl"
        />
        <Node pos={ISP} name="internet routers" color={SCENE_COLORS.muted} shape="ico" />
        <Node pos={GW} name="VPN gateway" sub={GW_IP} color={SCENE_COLORS.warning} />
        <Node pos={DB} name="10.20.0.14" sub="corp Postgres" color={SCENE_COLORS.accent} />
        <Node
          pos={WEB}
          name="github.com"
          sub="140.82.112.3"
          color={SCENE_COLORS.text}
          shape="ico"
          above
        />
        {/* corporate LAN */}
        <mesh position={[3.4, -0.25, -0.2]}>
          <boxGeometry args={[3.6, 2.2, 1.4]} />
          <meshStandardMaterial
            color={SCENE_COLORS.accent}
            transparent
            opacity={0.06}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
        <Label3D position={[5.1, 0.85, 0]}>
          <span className="block -translate-x-1/2 text-[10px] text-muted-foreground">
            corp LAN 10.20.0.0/16
          </span>
        </Label3D>
        <Line points={[LAPTOP, WIFI, ISP, GW, DB]} color={SCENE_COLORS.border} lineWidth={1.5} />
        <Line
          points={[ISP, WEB, GW]}
          color={SCENE_COLORS.border}
          lineWidth={1}
          dashed
          dashSize={0.12}
          gapSize={0.08}
        />
        {tunnel && (
          <mesh position={[(LAPTOP[0] + GW[0]) / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.32, 0.32, GW[0] - LAPTOP[0], 20, 1, true]} />
            <meshStandardMaterial
              color={SCENE_COLORS.warning}
              emissive={SCENE_COLORS.warning}
              emissiveIntensity={0.1}
              transparent
              opacity={0.07}
              depthWrite={false}
            />
          </mesh>
        )}
        <Packet hop={hop} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (step >= last) setStep(0);
            setPlaying(true);
          }}
          active={playing}
        >
          <Play className="size-3.5" />
          Send
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPlaying(false);
            setStep(s => Math.min(s + 1, last));
          }}
          disabled={step >= last}
        >
          <StepForward className="size-3.5" />
          Step
        </SceneButton>
        <SceneButton onClick={reset}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(['none', 'split', 'full'] as Mode[]).map(m => (
          <SceneButton
            key={m}
            active={mode === m}
            onClick={() => {
              setMode(m);
              reset();
            }}
          >
            {m === 'none' ? 'No VPN' : m === 'split' ? 'Split tunnel' : 'Full tunnel'}
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(['corp', 'web'] as Dest[]).map(d => (
          <SceneButton
            key={d}
            active={dest === d}
            onClick={() => {
              setDest(d);
              reset();
            }}
          >
            → {DEST[d].name}
          </SceneButton>
        ))}
        <p className="w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            {Math.min(step, last) + 1}/{last + 1}
          </span>
          {hop.text}
        </p>
      </SceneControls>
    </>
  );
}
