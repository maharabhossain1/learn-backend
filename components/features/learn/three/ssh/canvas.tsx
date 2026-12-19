'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Play, RotateCcw, Skull, StepForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Mesh, Quaternion, Vector3 } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type V3 = [number, number, number];
type Mode = 'jump' | 'agent';

const LAPTOP: V3 = [-4.6, 0, 0];
const BASTION: V3 = [-0.6, 0, 0];
const WALL_X = 1.6;
const APP: V3 = [4.2, 0.9, 0];
const DB: V3 = [4.2, -1.2, 0];
const LAST = 3;

const STEPS: Record<Mode, string[]> = {
  jump: [
    'ssh -J bastion app.internal — press Connect.',
    'Your laptop opens SSH session #1 to the bastion.',
    'Inside it, the bastion opens a plain TCP pipe to app.internal:22 (a direct-tcpip channel).',
    'Your laptop runs SSH session #2 end-to-end with app.internal through that pipe: key exchange, host-key check and your key signature all happen on the laptop.',
  ],
  agent: [
    'ssh -A bastion, then ssh app.internal from the bastion — press Connect.',
    'Session #1 to the bastion. -A creates a socket on the bastion that relays signing requests to your laptop’s agent.',
    'On the bastion you run ssh app.internal — a second, separate ssh client running ON the bastion.',
    'app.internal asks for a signature; the bastion’s client asks the forwarded socket, your laptop’s agent signs. Session #2 is decrypted on the bastion.',
  ],
};

const BREACH: Record<Mode, string> = {
  jump: 'Root on the bastion sees only encrypted bytes of session #2 and that you connected to app.internal:22. No agent socket, no plaintext, nothing reusable.',
  agent:
    'Root on the bastion points SSH_AUTH_SOCK at your forwarded socket and runs ssh db.internal. Your laptop’s agent signs it — they are in as you, for as long as you stay connected. Your key file was never copied; it didn’t need to be.',
};

const UP = new Vector3(0, 1, 0);

function Tube({
  from,
  to,
  radius,
  color,
  opacity = 0.35,
}: {
  from: V3;
  to: V3;
  radius: number;
  color: string;
  opacity?: number;
}) {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const dir = b.clone().sub(a);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const q = new Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  return (
    <mesh position={mid} quaternion={q}>
      <cylinderGeometry args={[radius, radius, dir.length(), 16, 1, true]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.5}
        transparent
        opacity={opacity}
        depthWrite={false}
      />
    </mesh>
  );
}

function Host({
  pos,
  name,
  sub,
  color,
  danger = false,
}: {
  pos: V3;
  name: string;
  sub?: string;
  color: string;
  danger?: boolean;
}) {
  const c = danger ? SCENE_COLORS.danger : color;
  return (
    <group position={pos}>
      <mesh>
        <boxGeometry args={[1.1, 0.75, 0.9]} />
        <meshStandardMaterial
          color={SCENE_COLORS.panel}
          emissive={c}
          emissiveIntensity={danger ? 0.5 : 0.05}
        />
        <Edges color={c} />
      </mesh>
      <Label3D position={[0, 0.45, 0]} align="above">
        <span className="flex flex-col items-center">
          <span style={{ color: c }}>{name}</span>
          {sub && <span className="text-[10px] text-muted-foreground">{sub}</span>}
        </span>
      </Label3D>
    </group>
  );
}

/** A glowing dot looping along a polyline — the bytes of the active session. */
function Pulse({ path, color }: { path: V3[]; color: string }) {
  const ref = useRef<Mesh>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    t.current = (t.current + dt * 0.45) % 1;
    const segs = path.length - 1;
    const f = t.current * segs;
    const i = Math.min(Math.floor(f), segs - 1);
    const k = f - i;
    const [a, b] = [path[i], path[i + 1]];
    m.position.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
  });
  return (
    <mesh ref={ref} position={path[0]}>
      <sphereGeometry args={[0.09, 12, 12]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={2.5}
        toneMapped={false}
      />
    </mesh>
  );
}

export default function SshTrustScene() {
  const { inView, reducedMotion } = useSceneEnv();
  const [mode, setMode] = useState<Mode>('jump');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [breached, setBreached] = useState(false);

  useEffect(() => {
    if (!playing || !inView) return;
    const t = setTimeout(() => {
      if (step >= LAST) setPlaying(false);
      else setStep(s => s + 1);
    }, 1400);
    return () => clearTimeout(t);
  }, [playing, inView, step]);

  const jump = mode === 'jump';
  const connected = step >= LAST;
  const stolen = breached && !jump && connected;
  const text = breached && connected ? BREACH[mode] : STEPS[mode][step];

  const kexWith = jump ? 'your laptop' : 'the bastion';
  const decrypted = !jump && step >= LAST;
  const bastionSub = breached
    ? decrypted
      ? 'attacker has root · reads session #2'
      : 'attacker has root'
    : decrypted
      ? 'session #2 decrypted here'
      : 'public subnet';

  return (
    <>
      <SceneCanvas camera={{ position: [0, 1.9, 8.1], fov: 46 }} target={[0, 0, 0]}>
        <Host
          pos={LAPTOP}
          name="your laptop"
          sub="agent holds id_ed25519"
          color={SCENE_COLORS.success}
        />
        <Host
          pos={BASTION}
          name="bastion"
          sub={bastionSub}
          color={SCENE_COLORS.accent}
          danger={breached}
        />
        <Host
          pos={APP}
          name="app.internal"
          sub={step >= LAST ? `kex + auth with ${kexWith}` : undefined}
          color={SCENE_COLORS.cyan}
        />
        <Host
          pos={DB}
          name="db.internal"
          sub="also trusts your key"
          color={SCENE_COLORS.muted}
          danger={stolen}
        />

        {/* private subnet boundary */}
        <mesh position={[WALL_X, -0.15, 0]}>
          <boxGeometry args={[0.08, 3, 2.4]} />
          <meshStandardMaterial
            color={SCENE_COLORS.warning}
            transparent
            opacity={0.12}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.warning} />
        </mesh>
        <Label3D position={[WALL_X + 1.3, -1.95, 0]} align="below">
          <span className="text-[10px]" style={{ color: SCENE_COLORS.warning }}>
            private subnet · :22 only from bastion
          </span>
        </Label3D>

        {/* session #1: laptop → bastion (both modes) */}
        {step >= 1 && (
          <Tube
            from={LAPTOP}
            to={BASTION}
            radius={0.3}
            color={SCENE_COLORS.accent}
            opacity={0.22}
          />
        )}
        {step >= 1 && (
          <Label3D position={[(LAPTOP[0] + BASTION[0]) / 2, -0.45, 0]} align="below">
            <span className="text-[10px]" style={{ color: SCENE_COLORS.accent }}>
              session #1 (encrypted)
            </span>
          </Label3D>
        )}

        {/* ProxyJump: TCP pipe from bastion, inner session laptop → app end-to-end */}
        {jump && step >= 2 && (
          <Line
            points={[BASTION, APP]}
            color={SCENE_COLORS.muted}
            lineWidth={1.5}
            dashed
            dashSize={0.12}
            gapSize={0.08}
          />
        )}
        {jump && step >= 3 && (
          <>
            <Tube
              from={LAPTOP}
              to={BASTION}
              radius={0.1}
              color={SCENE_COLORS.success}
              opacity={0.75}
            />
            <Tube
              from={BASTION}
              to={APP}
              radius={0.1}
              color={SCENE_COLORS.success}
              opacity={0.75}
            />
            <Label3D position={[(LAPTOP[0] + BASTION[0]) / 2, 0.4, 0]} align="above">
              <span className="text-[10px]" style={{ color: SCENE_COLORS.success }}>
                session #2 laptop ⇄ app (bastion can’t read it)
              </span>
            </Label3D>
          </>
        )}

        {/* Agent forwarding: separate session #2 starts on the bastion */}
        {!jump && step >= 2 && (
          <Tube from={BASTION} to={APP} radius={0.22} color={SCENE_COLORS.accent} opacity={0.3} />
        )}
        {!jump && step >= 1 && (
          <>
            <Line
              points={[
                [BASTION[0], 0.12, 0],
                [LAPTOP[0], 0.12, 0],
              ]}
              color={SCENE_COLORS.pink}
              lineWidth={2}
              dashed
              dashSize={0.1}
              gapSize={0.08}
            />
            <Label3D position={[(LAPTOP[0] + BASTION[0]) / 2, -0.8, 0]} align="below">
              <span className="text-[10px]" style={{ color: SCENE_COLORS.pink }}>
                - - forwarded agent socket → laptop’s agent
              </span>
            </Label3D>
          </>
        )}
        {stolen && (
          <Tube from={BASTION} to={DB} radius={0.16} color={SCENE_COLORS.danger} opacity={0.6} />
        )}

        {connected && !reducedMotion && (
          <Pulse
            path={stolen ? [BASTION, LAPTOP, BASTION, DB] : [LAPTOP, BASTION, APP]}
            color={stolen ? SCENE_COLORS.danger : jump ? SCENE_COLORS.success : SCENE_COLORS.accent}
          />
        )}
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (step >= LAST) setStep(0);
            setPlaying(true);
          }}
          active={playing}
        >
          <Play className="size-3.5" />
          Connect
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
            setBreached(false);
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <SceneButton
          active={jump}
          onClick={() => {
            setMode('jump');
            setStep(0);
            setPlaying(false);
          }}
        >
          ProxyJump (-J)
        </SceneButton>
        <SceneButton
          active={!jump}
          onClick={() => {
            setMode('agent');
            setStep(0);
            setPlaying(false);
          }}
        >
          Agent forwarding (-A)
        </SceneButton>
        <SceneButton active={breached} onClick={() => setBreached(b => !b)} disabled={!connected}>
          <Skull className="size-3.5" />
          Root on bastion
        </SceneButton>
        <p className="w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            {step}/{LAST}
          </span>
          {text}
        </p>
      </SceneControls>
    </>
  );
}
