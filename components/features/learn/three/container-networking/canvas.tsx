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
type Hop = { p: V3; text: string; header: string; nat?: boolean; result?: 'ok' | 'fail' };
type ScenarioId = 'c2c' | 'lo' | 'egress' | 'ingress';

const DJANGO: V3 = [-3.7, 1.15, 0];
const POSTGRES: V3 = [-1.1, 1.15, 0];
const DJANGO_ETH: V3 = [-3.7, 0.5, 0];
const DJANGO_LO: V3 = [-4.35, 1.05, 0.3];
const PG_ETH: V3 = [-1.1, 0.5, 0];
const BRIDGE_Y = -0.55;
const NAT: V3 = [1.15, BRIDGE_Y, 0];
const HOST_ETH: V3 = [2.7, BRIDGE_Y, 0];
const INTERNET: V3 = [4.7, 1.1, 0];
const LAN: V3 = [4.7, -1.6, 0];
const at = (x: number): V3 => [x, BRIDGE_Y, 0];

function scenario(id: ScenarioId, bindLoopback: boolean): { label: string; hops: Hop[] } {
  switch (id) {
    case 'c2c': {
      const h = '172.20.0.3 → 172.20.0.4:5432';
      return {
        label: 'django → postgres:5432',
        hops: [
          {
            p: DJANGO,
            header: h,
            text: 'Embedded DNS (127.0.0.11) answers "postgres" → 172.20.0.4.',
          },
          {
            p: DJANGO_ETH,
            header: h,
            text: 'Same subnet as django, so it goes straight out eth0.',
          },
          {
            p: at(DJANGO[0]),
            header: h,
            text: 'Down the veth pair onto the bridge — a virtual switch.',
          },
          {
            p: at(POSTGRES[0]),
            header: h,
            text: "The bridge switches it to postgres's veth port.",
          },
          {
            p: PG_ETH,
            header: h,
            text: "Up postgres's veth pair into its namespace, arriving on its eth0.",
          },
          {
            p: POSTGRES,
            header: h,
            result: 'ok',
            text: 'Delivered with both IPs unchanged: no NAT, no published port needed.',
          },
        ],
      };
    }
    case 'lo': {
      const h = '127.0.0.1 → 127.0.0.1:5432';
      return {
        label: 'django → localhost:5432',
        hops: [
          { p: DJANGO, header: h, text: 'DATABASE_HOST=localhost resolves to 127.0.0.1.' },
          {
            p: DJANGO_LO,
            header: h,
            text: "127.0.0.1 is routed to lo — django's OWN loopback. It never reaches eth0.",
          },
          {
            p: DJANGO,
            header: h,
            result: 'fail',
            text: 'Nothing in django’s namespace listens on 5432 → connection refused.',
          },
        ],
      };
    }
    case 'egress': {
      const before = '172.20.0.3 → api.github.com:443';
      const after = '192.168.1.20 → api.github.com:443';
      return {
        label: 'django → api.github.com',
        hops: [
          {
            p: DJANGO,
            header: before,
            text: 'Destination is outside 172.20.0.0/16 → use the default gateway.',
          },
          {
            p: DJANGO_ETH,
            header: before,
            text: 'Out eth0 toward the gateway 172.20.0.1 (the bridge).',
          },
          {
            p: at(DJANGO[0]),
            header: before,
            text: 'Onto the bridge; the host kernel routes it onward.',
          },
          {
            p: NAT,
            header: after,
            nat: true,
            text: 'MASQUERADE (SNAT): source 172.20.0.3 rewritten to the host IP; conntrack remembers it.',
          },
          {
            p: HOST_ETH,
            header: after,
            text: "Leaves through the host's eth0 like any host traffic.",
          },
          {
            p: INTERNET,
            header: after,
            result: 'ok',
            text: 'GitHub sees the host IP. The reply is un-NATed back to 172.20.0.3.',
          },
        ],
      };
    }
    case 'ingress': {
      const before = '192.168.1.50 → 192.168.1.20:8000';
      const after = '192.168.1.50 → 172.20.0.3:8000';
      return {
        label: 'LAN → host:8000 (ports "8000:8000")',
        hops: [
          { p: LAN, header: before, text: 'A browser on the LAN hits the HOST IP on port 8000.' },
          { p: HOST_ETH, header: before, text: "Arrives on the host's eth0." },
          {
            p: NAT,
            header: after,
            nat: true,
            text: 'The DNAT rule from ports: "8000:8000" rewrites the destination to 172.20.0.3:8000.',
          },
          {
            p: at(DJANGO[0]),
            header: after,
            text: 'Routed onto the bridge, down the veth to django.',
          },
          { p: DJANGO_ETH, header: after, text: "Enters django's namespace on eth0 — not on lo." },
          bindLoopback
            ? {
                p: DJANGO,
                header: after,
                result: 'fail',
                text: 'gunicorn bound to 127.0.0.1 only accepts loopback → connection refused.',
              }
            : {
                p: DJANGO,
                header: after,
                result: 'ok',
                text: 'gunicorn bound to 0.0.0.0:8000 accepts it on eth0. 200 OK.',
              },
        ],
      };
    }
  }
}

const IDS: ScenarioId[] = ['c2c', 'lo', 'egress', 'ingress'];

function Container({ pos, name, ip }: { pos: V3; name: string; ip: string }) {
  return (
    <group position={pos}>
      <mesh>
        <boxGeometry args={[2, 1.05, 1.2]} />
        <meshStandardMaterial
          color={SCENE_COLORS.accent}
          transparent
          opacity={0.12}
          depthWrite={false}
        />
        <Edges color={SCENE_COLORS.accent} />
      </mesh>
      <Label3D position={[0.95, 0.38, 0.6]}>
        <span className="block -translate-x-1/2 text-foreground">{name}</span>
      </Label3D>
      <Label3D position={[0.12, -0.62, 0.6]} align="below">
        <span className="block translate-x-1/2 text-[10px] text-muted-foreground">eth0 {ip}</span>
      </Label3D>
    </group>
  );
}

function Packet({ hop, reducedMotion }: { hop: Hop; reducedMotion: boolean }) {
  const ref = useRef<Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-6 * dt);
    g.position.x = MathUtils.lerp(g.position.x, hop.p[0], k);
    g.position.y = MathUtils.lerp(g.position.y, hop.p[1], k);
    g.position.z = MathUtils.lerp(g.position.z, 0.75, k);
  });
  const color =
    hop.result === 'fail'
      ? SCENE_COLORS.danger
      : hop.nat
        ? SCENE_COLORS.warning
        : SCENE_COLORS.cyan;
  return (
    <group ref={ref} position={[hop.p[0], hop.p[1], 0.75]}>
      <mesh>
        <boxGeometry args={[0.26, 0.26, 0.26]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={2}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, 0.25, 0]} align="above">
        <span
          className="rounded border bg-popover/90 px-1.5 py-0.5 text-[10px]"
          style={{ borderColor: color, color }}
        >
          {hop.header}
        </span>
      </Label3D>
    </group>
  );
}

export default function ContainerNetworkingScene() {
  const { inView, reducedMotion } = useSceneEnv();
  const [id, setId] = useState<ScenarioId>('c2c');
  const [bindLoopback, setBindLoopback] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const sc = scenario(id, bindLoopback);
  const last = sc.hops.length - 1;
  const hop = sc.hops[Math.min(step, last)];

  useEffect(() => {
    if (!playing || !inView) return;
    const t = setTimeout(() => {
      if (step >= last) setPlaying(false);
      else setStep(s => s + 1);
    }, 1500);
    return () => clearTimeout(t);
  }, [playing, inView, step, last]);

  const choose = (next: ScenarioId) => {
    setId(next);
    setStep(0);
    setPlaying(false);
  };

  const natActive = hop.nat === true;

  return (
    <>
      <SceneCanvas camera={{ position: [-0.1, 1.3, 8], fov: 46 }} target={[-0.1, 0.15, 0]}>
        {/* the host machine */}
        <mesh position={[-1.1, 0.25, 0]}>
          <boxGeometry args={[8, 3.6, 2]} />
          <meshStandardMaterial
            color={SCENE_COLORS.panel}
            transparent
            opacity={0.18}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.border} />
        </mesh>
        <Label3D position={[-4.9, 1.95, 1]}>
          <span className="block translate-x-1/2 text-muted-foreground">HOST · 192.168.1.20</span>
        </Label3D>
        <Container pos={DJANGO} name="django ns" ip="172.20.0.3" />
        <Container pos={POSTGRES} name="postgres ns" ip="172.20.0.4" />
        <mesh position={DJANGO_LO}>
          <torusGeometry args={[0.14, 0.04, 8, 20]} />
          <meshStandardMaterial color={SCENE_COLORS.violet} />
        </mesh>
        <Label3D position={[DJANGO_LO[0], DJANGO_LO[1] - 0.28, 0.3]}>
          <span className="text-[10px]" style={{ color: SCENE_COLORS.violet }}>
            lo
          </span>
        </Label3D>
        {/* bridge */}
        <mesh position={[-2.4, BRIDGE_Y, 0]}>
          <boxGeometry args={[3.6, 0.22, 0.5]} />
          <meshStandardMaterial color={SCENE_COLORS.success} transparent opacity={0.5} />
        </mesh>
        <Label3D position={[-2.4, BRIDGE_Y - 0.35, 0.3]} align="below">
          <span style={{ color: SCENE_COLORS.success }}>bridge 172.20.0.1 (virtual switch)</span>
        </Label3D>
        {[DJANGO, POSTGRES].map(c => (
          <Line
            key={c[0]}
            points={[
              [c[0], c[1] - 0.53, 0],
              [c[0], BRIDGE_Y + 0.11, 0],
            ]}
            color={SCENE_COLORS.accent}
            lineWidth={3}
          />
        ))}
        <Label3D position={[POSTGRES[0] + 0.1, -0.22, 0]}>
          <span className="block translate-x-1/2 text-[10px] text-muted-foreground">veth pair</span>
        </Label3D>
        {/* iptables + host NIC */}
        <Line points={[at(-0.6), NAT]} color={SCENE_COLORS.border} lineWidth={2} />
        <mesh position={NAT}>
          <boxGeometry args={[1.1, 0.7, 0.7]} />
          <meshStandardMaterial
            color={SCENE_COLORS.warning}
            emissive={SCENE_COLORS.warning}
            emissiveIntensity={natActive ? 1.8 : 0.1}
            toneMapped={!natActive}
            transparent
            opacity={natActive ? 0.7 : 0.3}
          />
        </mesh>
        <Label3D position={[NAT[0], NAT[1] + 0.45, 0]} align="above">
          <span style={{ color: SCENE_COLORS.warning }}>iptables nat</span>
        </Label3D>
        <Line points={[NAT, HOST_ETH]} color={SCENE_COLORS.border} lineWidth={2} />
        <mesh position={HOST_ETH}>
          <boxGeometry args={[0.3, 0.6, 0.6]} />
          <meshStandardMaterial color={SCENE_COLORS.text} />
        </mesh>
        <Label3D position={[HOST_ETH[0], HOST_ETH[1] - 0.45, 0]} align="below">
          <span className="text-muted-foreground">host eth0</span>
        </Label3D>
        {/* outside */}
        <Line
          points={[HOST_ETH, INTERNET]}
          color={SCENE_COLORS.border}
          lineWidth={1.5}
          dashed
          dashSize={0.15}
          gapSize={0.1}
        />
        <Line
          points={[HOST_ETH, LAN]}
          color={SCENE_COLORS.border}
          lineWidth={1.5}
          dashed
          dashSize={0.15}
          gapSize={0.1}
        />
        <mesh position={INTERNET}>
          <icosahedronGeometry args={[0.4, 0]} />
          <meshStandardMaterial color={SCENE_COLORS.muted} flatShading />
        </mesh>
        <Label3D position={[INTERNET[0], INTERNET[1] + 0.5, 0]} align="above">
          <span className="text-muted-foreground">internet</span>
        </Label3D>
        <mesh position={LAN}>
          <boxGeometry args={[0.7, 0.45, 0.4]} />
          <meshStandardMaterial color={SCENE_COLORS.muted} />
        </mesh>
        <Label3D position={[LAN[0], LAN[1] - 0.35, 0]} align="below">
          <span className="text-muted-foreground">LAN browser 192.168.1.50</span>
        </Label3D>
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
        <SceneButton
          onClick={() => {
            setPlaying(false);
            setStep(0);
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {IDS.map(s => (
          <SceneButton key={s} active={id === s} onClick={() => choose(s)}>
            {scenario(s, bindLoopback).label}
          </SceneButton>
        ))}
        <SceneButton
          active={bindLoopback}
          onClick={() => {
            setBindLoopback(b => !b);
            setStep(0);
            setPlaying(false);
          }}
        >
          gunicorn binds {bindLoopback ? '127.0.0.1' : '0.0.0.0'}
        </SceneButton>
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
