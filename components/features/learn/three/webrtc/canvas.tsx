'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Mesh, Vector3 } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const C = SCENE_COLORS;
const P = {
  a: new Vector3(-4.6, 0, 0),
  natA: new Vector3(-2.6, 0, 0),
  b: new Vector3(4.6, 0, 0),
  natB: new Vector3(2.6, 0, 0),
  signal: new Vector3(0, 2.45, 0),
  stun: new Vector3(0, 0.9, -2.6),
  turn: new Vector3(0, -1.9, 0.4),
  void: new Vector3(-0.6, 0.15, 1.1),
};

type Path = {
  pts: Vector3[];
  color: string;
  fail?: boolean;
  dashed?: boolean;
  label?: string;
  labelAt?: Vector3;
};

/** Shift a path sideways (z) so parallel candidate pairs don't overlap */
const shift = (pts: Vector3[], z: number) => pts.map(p => p.clone().setZ(p.z + z));

const LAST = 6;

function stepData(step: number, sym: boolean) {
  const host: Path = {
    pts: shift([P.a, P.natA, P.void], 0.35),
    color: C.muted,
    fail: true,
    label: 'host ✗',
    labelAt: P.void,
  };
  const srflx: Path = sym
    ? {
        pts: [P.a, P.natA, P.natB],
        color: C.danger,
        fail: true,
        label: 'srflx ✗',
        labelAt: new Vector3(1.2, 0.25, 0),
      }
    : {
        pts: [P.a, P.natA, P.natB, P.b],
        color: C.success,
        label: 'srflx ✓',
        labelAt: new Vector3(0.9, 0.25, 0),
      };
  const relay: Path = {
    pts: shift([P.a, P.natA, P.turn, P.natB, P.b], -0.2),
    color: C.pink,
    label: 'relay ✓',
    labelAt: new Vector3(1.6, -1.05, 0.2),
  };
  const steps: Array<{ title: string; text: string; paths: Path[]; ice: string }> = [
    {
      title: 'Start',
      text: 'Two browsers, each behind a home router doing NAT. Neither knows an address at which the other can reach it.',
      paths: [],
      ice: 'gathering: new · connection: new',
    },
    {
      title: 'Host candidates',
      text: 'Each browser lists its own LAN address (host candidate). Free to get, but private IPs only work if both peers share a network.',
      paths: [],
      ice: 'gathering: gathering',
    },
    {
      title: 'STUN → srflx',
      text: sym
        ? 'STUN reports the public IP:port it saw (server-reflexive). But symmetric NAT B picks a new port per destination, so B’s :61000 is only valid toward the STUN server.'
        : 'Each browser asks STUN “what address do you see me as?” — the reply is its public IP:port, the server-reflexive (srflx) candidate.',
      paths: [
        { pts: [P.a, P.natA, P.stun], color: C.cyan },
        { pts: [P.b, P.natB, P.stun], color: C.cyan },
      ],
      ice: 'gathering: gathering',
    },
    {
      title: 'TURN allocate',
      text: 'Each browser reserves a relay address on the TURN server (authenticated with short-lived credentials). This is the fallback that works through any NAT.',
      paths: [
        { pts: [P.a, P.natA, P.turn], color: C.pink },
        { pts: [P.b, P.natB, P.turn], color: C.pink },
      ],
      ice: 'gathering: complete',
    },
    {
      title: 'Signaling',
      text: 'SDP offer/answer and the candidates cross your signaling channel (here a WebSocket server). It carries only text — no media ever flows through it.',
      paths: [
        { pts: [P.a, P.natA, P.signal, P.natB, P.b], color: C.accent, dashed: true },
        { pts: [P.b, P.natB, P.signal, P.natA, P.a], color: C.accent, dashed: true },
      ],
      ice: 'offer ⇄ answer exchanged',
    },
    {
      title: 'Connectivity checks',
      text: sym
        ? 'Host pair fails (private IPs don’t route). srflx pair fails: B’s checks leave from a new port (:61001) that NAT A never sent to, and A’s checks to :61000 are dropped — that mapping belongs to the STUN server. Only the relay pair succeeds.'
        : 'Host pair fails (private IPs don’t route). srflx pair succeeds — both NATs reuse the port they showed STUN, so outgoing checks punch matching holes. Relay works too, but ranks lowest.',
      paths: [host, srflx, relay],
      ice: 'connection: checking',
    },
    {
      title: 'Media flows',
      text: sym
        ? 'Selected pair: relay. TURN forwards every media packet in both directions — it always works, but you pay for all of that bandwidth.'
        : 'Selected pair: srflx ↔ srflx. Media flows directly peer-to-peer (DTLS-SRTP). Signaling, STUN and TURN carry 0 media bytes.',
      paths: [sym ? relay : srflx].map(p => ({ ...p, label: undefined })),
      ice: 'connection: connected',
    },
  ];
  return steps[step];
}

function Pulse({ path, reducedMotion }: { path: Path; reducedMotion: boolean }) {
  const ref = useRef<Mesh>(null);
  const start = useRef<number | null>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    if (reducedMotion) {
      m.visible = false;
      return;
    }
    start.current ??= clock.elapsedTime;
    const dur = 0.55 * (path.pts.length - 1);
    const t = ((clock.elapsedTime - start.current) % (dur + 0.6)) / dur;
    m.visible = t <= 1;
    if (t > 1) return;
    const f = t * (path.pts.length - 1);
    const i = Math.min(Math.floor(f), path.pts.length - 2);
    m.position.lerpVectors(path.pts[i], path.pts[i + 1], f - i);
  });
  return (
    <mesh ref={ref} visible={false}>
      <sphereGeometry args={[0.09, 12, 12]} />
      <meshStandardMaterial
        color={path.color}
        emissive={path.color}
        emissiveIntensity={2}
        toneMapped={false}
      />
    </mesh>
  );
}

function Box({
  at,
  size,
  color,
  glow = false,
  children,
}: {
  at: Vector3;
  size: [number, number, number];
  color: string;
  glow?: boolean;
  children: ReactNode;
}) {
  return (
    <group position={at}>
      <mesh>
        <boxGeometry args={size} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={glow ? 0.7 : 0.1}
          transparent
          opacity={glow ? 0.5 : 0.25}
          depthWrite={false}
        />
        <Edges color={color} />
      </mesh>
      {children}
    </group>
  );
}

const tag = 'rounded bg-popover/85 px-1.5 py-0.5 text-[10px]';

export default function WebRtcIceScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sym, setSym] = useState(false);
  const data = stepData(step, sym);

  useEffect(() => {
    if (!playing || !inView) return;
    const t = setTimeout(
      () => {
        if (step >= LAST) setPlaying(false);
        else setStep(s => s + 1);
      },
      reducedMotion ? 3200 : 2600,
    );
    return () => clearTimeout(t);
  }, [playing, inView, step, reducedMotion]);

  const active = (...steps: number[]) => steps.includes(step);
  const relayUsed = step === LAST && sym;

  return (
    <>
      <SceneCanvas camera={{ position: [0, 2.6, 9.2], fov: 46 }} target={[0, 0.1, 0]}>
        {/* home networks */}
        {[-3.6, 3.6].map(x => (
          <mesh key={x} position={[x, -0.45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.6, 1.8]} />
            <meshBasicMaterial color={C.panel} transparent opacity={0.8} />
          </mesh>
        ))}
        <Box at={P.a} size={[0.7, 0.5, 0.5]} color={C.violet} glow={step === LAST}>
          <Label3D position={[0, 0.35, 0]} align="above">
            <span style={{ color: C.violet }}>Peer A</span>
          </Label3D>
          <Label3D position={[0, -0.35, 0]} align="below" hidden={step < 1}>
            <span className={tag}>host 192.168.1.20:5000</span>
          </Label3D>
        </Box>
        <Box at={P.b} size={[0.7, 0.5, 0.5]} color={C.violet} glow={step === LAST}>
          <Label3D position={[0, 0.35, 0]} align="above">
            <span style={{ color: C.violet }}>Peer B</span>
          </Label3D>
          <Label3D position={[0, -0.35, 0]} align="below" hidden={step < 1}>
            <span className={tag}>host 10.0.0.7:5000</span>
          </Label3D>
        </Box>
        <Box at={P.natA} size={[0.35, 0.9, 0.9]} color={C.warning}>
          <Label3D position={[0, 0.55, 0]} align="above">
            <span style={{ color: C.warning }}>NAT A · port-restricted</span>
          </Label3D>
          <Label3D position={[0, -1.05, 0]} align="below" hidden={step < 2}>
            <span className={tag}>srflx 203.0.113.45:49152</span>
          </Label3D>
        </Box>
        <Box at={P.natB} size={[0.35, 0.9, 0.9]} color={sym ? C.danger : C.warning}>
          <Label3D position={[0, 0.55, 0]} align="above">
            <span style={{ color: sym ? C.danger : C.warning }}>
              NAT B · {sym ? 'symmetric' : 'port-restricted'}
            </span>
          </Label3D>
          <Label3D position={[0, -1.05, 0]} align="below" hidden={step < 2}>
            <span className={tag}>
              srflx 198.51.100.9:61000
              {sym && step >= 5 && <span style={{ color: C.danger }}> (to A: :61001)</span>}
            </span>
          </Label3D>
        </Box>
        <Box at={P.signal} size={[1, 0.4, 0.6]} color={C.accent} glow={active(4)}>
          <Label3D position={[0, 0.3, 0]} align="above">
            <span style={{ color: C.accent }}>signaling server · SDP + candidates only</span>
          </Label3D>
        </Box>
        <Box at={P.stun} size={[0.6, 0.6, 0.6]} color={C.cyan} glow={active(2)}>
          <Label3D position={[0.4, 0, 0]}>
            <span className="ml-1 block translate-x-1/2" style={{ color: C.cyan }}>
              STUN
            </span>
          </Label3D>
        </Box>
        <Box at={P.turn} size={[0.9, 0.45, 0.6]} color={C.pink} glow={active(3) || relayUsed}>
          <Label3D position={[0, -0.32, 0]} align="below">
            <span style={{ color: C.pink }}>
              TURN relay{step >= 3 && ' · 192.0.2.10:50000 / :50002'}
              {step === LAST && (relayUsed ? ' · relaying all media' : ' · idle')}
            </span>
          </Label3D>
        </Box>

        {data.paths.map((p, i) => (
          <group key={`${step}-${sym}-${i}`}>
            <Line
              points={p.pts}
              color={p.color}
              lineWidth={step === LAST ? 4 : 2}
              dashed={p.dashed}
              dashSize={0.18}
              gapSize={0.12}
              transparent
              opacity={0.8}
            />
            <Pulse path={p} reducedMotion={reducedMotion} />
            {p.label && (
              <Label3D position={(p.labelAt ?? p.pts[p.pts.length - 1]).toArray()} align="above">
                <span className="font-semibold" style={{ color: p.fail ? C.danger : p.color }}>
                  {p.label}
                </span>
              </Label3D>
            )}
          </group>
        ))}
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (step >= LAST) setStep(0);
            setPlaying(p => !p);
          }}
          active={playing}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {playing ? 'Pause' : 'Run ICE'}
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPlaying(false);
            setStep(s => Math.min(s + 1, LAST));
          }}
          disabled={step >= LAST}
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
        <SceneButton onClick={() => setSym(s => !s)} active={sym}>
          NAT B: {sym ? 'symmetric' : 'port-restricted cone'}
        </SceneButton>
        <p className="min-h-10 w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            {step}/{LAST} {data.title} · {data.ice}
          </span>
          {data.text}
        </p>
      </SceneControls>
    </>
  );
}
