'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { RotateCcw, StepBack, StepForward, Syringe } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Color, DoubleSide, type Group, type Mesh, MathUtils } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type V3 = [number, number, number];

const BASE = '#fbbf24';
const SERVER_SECRET = '#8b5cf6';
const CLIENT_CHOICES = [
  ['#ef4444', 'red'],
  ['#3b82f6', 'blue'],
  ['#ec4899', 'pink'],
] as const;

/**
 * Paint mixing as a geometric mean of the ingredients: order-independent like
 * real paint, and blue + yellow comes out greenish rather than grey.
 */
function mix(...paints: string[]) {
  const acc = new Color(1, 1, 1);
  for (const p of paints) {
    const c = new Color(p);
    acc.setRGB(acc.r * c.r, acc.g * c.g, acc.b * c.b);
  }
  const k = 1 / paints.length;
  acc.setRGB(acc.r ** k, acc.g ** k, acc.b ** k);
  return `#${acc.getHexString()}`;
}

const STEPS = [
  'Both sides start from public parameters — here a base paint everyone can see, Eve included. (Real TLS 1.3: a named group such as X25519.)',
  'Each side picks a random private value and never sends it. It is fresh for every connection (“ephemeral”), which gives forward secrecy.',
  'Each mixes its secret into the base to make a public key share. Un-mixing paint is impractical; undoing the real math (a discrete logarithm) is too.',
  'ClientHello carries the client’s share, ServerHello the server’s. Eve, watching the wire, copies both.',
  'Each side mixes its own secret into the share it received: base + a + b on both sides — the same colour, and it never crossed the wire.',
  'Eve tries with what she has: share + share = base + a + base + b. Too much base, and no way to remove it — wrong colour.',
  'The shared secret is turned into AES-GCM keys. Every record is now encrypted and authenticated; Eve sees only sizes and timing. Try tampering.',
];

function Paint({
  color,
  to,
  from,
  label,
  reducedMotion,
  size = 0.26,
  glow = false,
}: {
  color: string;
  to: V3;
  from?: V3;
  label?: ReactNode;
  reducedMotion: boolean;
  size?: number;
  glow?: boolean;
}) {
  const g = useRef<Group>(null);
  useFrame((_, dt) => {
    if (!g.current) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-3.2 * dt);
    g.current.position.x = MathUtils.lerp(g.current.position.x, to[0], k);
    g.current.position.y = MathUtils.lerp(g.current.position.y, to[1], k);
    g.current.position.z = MathUtils.lerp(g.current.position.z, to[2], k);
  });
  return (
    <group ref={g} position={from ?? to}>
      <mesh>
        <sphereGeometry args={[size, 24, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={glow ? 0.6 : 0.25}
        />
      </mesh>
      {label && (
        <Label3D position={[0, -size - 0.06, 0]} align="below">
          <span className="text-[10px] text-muted-foreground">{label}</span>
        </Label3D>
      )}
    </group>
  );
}

function Tunnel({ tampered, reducedMotion }: { tampered: boolean; reducedMotion: boolean }) {
  const recs = useRef<Array<Mesh | null>>([]);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!reducedMotion) t.current += dt * 0.35;
    recs.current.forEach((m, i) => {
      if (!m) return;
      const p = (t.current + i / 3) % 1;
      // tampered: one forged record parks at the server end, the flow stops
      m.position.x = tampered ? 2.6 : MathUtils.lerp(-2.9, 2.9, p);
      m.visible = !tampered || i === 0;
    });
  });
  return (
    <group position={[0, -0.25, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.32, 0.32, 6.4, 24, 1, true]} />
        <meshStandardMaterial
          color={SCENE_COLORS.success}
          transparent
          opacity={0.16}
          depthWrite={false}
          side={DoubleSide}
        />
      </mesh>
      {[0, 1, 2].map(i => (
        <mesh
          key={i}
          ref={el => {
            recs.current[i] = el;
          }}
        >
          <boxGeometry args={[0.32, 0.2, 0.2]} />
          <meshStandardMaterial
            color={tampered && i === 0 ? SCENE_COLORS.danger : SCENE_COLORS.muted}
          />
        </mesh>
      ))}
    </group>
  );
}

export default function TlsKeyExchangeScene() {
  const { reducedMotion } = useSceneEnv();
  const [step, setStep] = useState(0);
  const [secret, setSecret] = useState<string>(CLIENT_CHOICES[0][0]);
  const [tampered, setTampered] = useState(false);

  const go = (n: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, n)));
    setTampered(false);
  };

  const cShare = mix(BASE, secret);
  const sShare = mix(BASE, SERVER_SECRET);
  const shared = mix(BASE, secret, SERVER_SECRET);
  const eve = mix(BASE, secret, BASE, SERVER_SECRET);
  const sent = step >= 3;

  return (
    <>
      <SceneCanvas camera={{ position: [0, 0.6, 9.4], fov: 45 }} target={[0, 0.1, 0]}>
        {/* hosts + wire */}
        {([-1, 1] as const).map(s => (
          <group key={s} position={[s * 4.3, 0.75, 0]}>
            <mesh>
              <boxGeometry args={[0.7, 3.6, 0.7]} />
              <meshStandardMaterial color={SCENE_COLORS.panel} transparent opacity={0.5} />
              <Edges color={SCENE_COLORS.border} />
            </mesh>
            <Label3D position={[0, 2.0, 0]} align="above">
              <span className="text-muted-foreground">{s < 0 ? 'CLIENT' : 'SERVER'}</span>
            </Label3D>
          </group>
        ))}
        <Line
          points={[
            [-3.9, 1.0, 0],
            [3.9, 1.0, 0],
          ]}
          color={SCENE_COLORS.border}
          dashed
          dashSize={0.18}
          gapSize={0.12}
        />
        <Paint color={BASE} to={[0, 2.4, 0]} label="public base" reducedMotion={reducedMotion} />

        {step >= 1 && (
          <>
            <Paint
              color={secret}
              to={[-3.3, 2.1, 0]}
              label="secret a"
              reducedMotion={reducedMotion}
            />
            <Paint
              color={SERVER_SECRET}
              to={[3.3, 2.1, 0]}
              label="secret b"
              reducedMotion={reducedMotion}
            />
          </>
        )}
        {step >= 2 && (
          <>
            <Paint
              color={cShare}
              from={[-3.3, 2.1, 0]}
              to={sent ? [2.4, 1.0, 0] : [-3.3, 1.0, 0]}
              label={sent ? 'client share' : 'base+a'}
              reducedMotion={reducedMotion}
            />
            <Paint
              color={sShare}
              from={[3.3, 2.1, 0]}
              to={sent ? [-2.4, 1.0, 0] : [3.3, 1.0, 0]}
              label={sent ? 'server share' : 'base+b'}
              reducedMotion={reducedMotion}
            />
          </>
        )}
        {sent && (
          <>
            <Paint
              color={cShare}
              from={[0, 1, 0]}
              to={[-0.55, -1.75, 0]}
              size={0.18}
              reducedMotion={reducedMotion}
            />
            <Paint
              color={sShare}
              from={[0, 1, 0]}
              to={[0.55, -1.75, 0]}
              size={0.18}
              reducedMotion={reducedMotion}
            />
            <Label3D position={[0, -1.4, 0]} align="above">
              <span className="text-[10px] text-danger">EVE (on the wire) copies both shares</span>
            </Label3D>
          </>
        )}
        {step >= 4 && (
          <>
            <Paint
              color={shared}
              from={[-2.4, 1, 0]}
              to={[-3.3, -0.25, 0]}
              glow
              reducedMotion={reducedMotion}
              label="shared key"
            />
            <Paint
              color={shared}
              from={[2.4, 1, 0]}
              to={[3.3, -0.25, 0]}
              glow
              reducedMotion={reducedMotion}
              label="shared key"
            />
          </>
        )}
        {step >= 5 && (
          <Paint
            color={eve}
            from={[0, -1.75, 0]}
            to={[0, -2.45, 0]}
            size={0.22}
            reducedMotion={reducedMotion}
            label={<span className="text-danger">Eve’s mix ≠ shared key</span>}
          />
        )}
        {step >= 6 && <Tunnel tampered={tampered} reducedMotion={reducedMotion} />}
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={() => go(step - 1)} disabled={step === 0}>
          <StepBack className="size-3.5" />
          Back
        </SceneButton>
        <SceneButton onClick={() => go(step + 1)} disabled={step === STEPS.length - 1}>
          <StepForward className="size-3.5" />
          Next
        </SceneButton>
        <SceneButton onClick={() => go(0)}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <span className="font-mono text-xs text-muted-foreground">client secret</span>
        {CLIENT_CHOICES.map(([c, name]) => (
          <SceneButton key={c} onClick={() => setSecret(c)} active={secret === c}>
            <span className="size-2.5 rounded-full" style={{ background: c }} aria-hidden />
            {name}
          </SceneButton>
        ))}
        <SceneButton onClick={() => setTampered(true)} disabled={step < 6 || tampered}>
          <Syringe className="size-3.5" />
          Eve flips a bit
        </SceneButton>
        <p className="w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            {step + 1}/{STEPS.length}
          </span>
          {tampered
            ? 'Eve flipped one bit of a record in transit. The server’s AES-GCM tag check fails, so it sends a bad_record_mac alert and closes the connection — tampering is detected, never silently accepted.'
            : STEPS[step]}
        </p>
      </SceneControls>
    </>
  );
}
