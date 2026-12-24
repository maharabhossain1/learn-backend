'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
import { Color, type Mesh, type MeshStandardMaterial } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';
import {
  CERTS,
  type CertKind,
  evaluate,
  INITIAL_SETUP,
  type Outcome,
  type Setup,
} from '@/components/features/learn/three/tls-interception/model';

const CLIENT_X = -4.4;
const SERVER_X = 4.4;
const MID_X = 0;
const Y = 0.35;

const TLS = new Color(SCENE_COLORS.cyan);
const PLAIN = new Color(SCENE_COLORS.warning);
const DEAD = new Color(SCENE_COLORS.danger);

function Node({
  x,
  color,
  title,
  sub,
  dim = false,
}: {
  x: number;
  color: string;
  title: string;
  sub: string;
  dim?: boolean;
}) {
  return (
    <group position={[x, 0, 0]}>
      <mesh>
        <boxGeometry args={[1.5, 0.7, 1.1]} />
        <meshStandardMaterial
          color={SCENE_COLORS.panel}
          emissive={color}
          emissiveIntensity={dim ? 0 : 0.18}
          transparent
          opacity={dim ? 0.45 : 1}
        />
        <Edges color={color} />
      </mesh>
      <Label3D position={[0, -0.35, 0.6]} align="below">
        <span className="flex flex-col items-center gap-0.5">
          <span className="font-semibold" style={{ color }}>
            {title}
          </span>
          <span className="text-[10px] text-muted-foreground">{sub}</span>
        </span>
      </Label3D>
    </group>
  );
}

function Leg({
  from,
  to,
  mode,
  label,
}: {
  from: number;
  to: number;
  mode: 'tls' | 'plain' | 'dead' | 'idle';
  label?: string;
}) {
  const color =
    mode === 'tls'
      ? SCENE_COLORS.cyan
      : mode === 'plain'
        ? SCENE_COLORS.warning
        : mode === 'dead'
          ? SCENE_COLORS.danger
          : SCENE_COLORS.border;
  const x0 = from + Math.sign(to - from) * 0.78;
  const x1 = to - Math.sign(to - from) * 0.78;
  return (
    <group>
      <Line
        points={[
          [x0, Y, 0],
          [x1, Y, 0],
        ]}
        color={color}
        lineWidth={mode === 'idle' ? 1 : 3}
        dashed={mode !== 'tls'}
        dashSize={0.18}
        gapSize={0.14}
      />
      {label && (
        <Label3D position={[(x0 + x1) / 2, Y + 0.25, 0]} align="above">
          <span className="text-[10px]" style={{ color }}>
            {label}
          </span>
        </Label3D>
      )}
    </group>
  );
}

/** Three request packets. Colour shows what an observer at that point could read. */
function Packets({ outcome, reducedMotion }: { outcome: Outcome; reducedMotion: boolean }) {
  const refs = useRef<Array<Mesh | null>>([]);
  useFrame(({ clock }) => {
    const t = reducedMotion ? 0.3 : clock.elapsedTime * 0.28;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const p = (t + i / 3) % 1;
      const end = outcome.kind === 'abort' ? MID_X - 0.8 : SERVER_X - 0.8;
      const x = CLIENT_X + 0.8 + (end - CLIENT_X - 0.8) * p;
      m.position.set(x, Y, 0);
      const mat = m.material as MeshStandardMaterial;
      let c = TLS;
      if (outcome.kind === 'abort') c = p > 0.8 ? DEAD : TLS;
      else if (outcome.kind === 'strip' && x < MID_X) c = PLAIN;
      else if ((outcome.kind === 'mitm' || outcome.kind === 'strip') && Math.abs(x - MID_X) < 0.9)
        c = PLAIN;
      mat.color.copy(c);
      mat.emissive.copy(c);
      const s = outcome.kind === 'abort' ? Math.max(0.2, 1 - Math.max(0, p - 0.8) * 4) : 1;
      m.scale.setScalar(s);
    });
  });
  return (
    <>
      {[0, 1, 2].map(i => (
        <mesh
          key={i}
          ref={el => {
            refs.current[i] = el;
          }}
        >
          <boxGeometry args={[0.26, 0.26, 0.26]} />
          <meshStandardMaterial emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

function CertCard({ setup, outcome }: { setup: Setup; outcome: Outcome }) {
  const accepted = outcome.kind === 'mitm';
  const color = accepted ? SCENE_COLORS.warning : SCENE_COLORS.danger;
  const cert = CERTS[setup.cert];
  return (
    <group position={[MID_X, 1.55, 0]}>
      <mesh rotation={[0, 0, 0]}>
        <boxGeometry args={[1.25, 0.8, 0.05]} />
        <meshStandardMaterial color={SCENE_COLORS.panel} emissive={color} emissiveIntensity={0.25} />
        <Edges color={color} />
      </mesh>
      <Label3D position={[0, 0.5, 0]} align="above">
        <span className="flex flex-col items-center rounded border border-border bg-background/80 px-1.5 py-0.5">
          <span className="text-[10px] text-muted-foreground">presents</span>
          <span style={{ color }}>{cert.card}</span>
          <span className="text-[10px] text-muted-foreground">{cert.issuer}</span>
          <span className="text-[10px] font-semibold" style={{ color }}>
            {accepted ? 'accepted by client' : 'rejected by client'}
          </span>
        </span>
      </Label3D>
    </group>
  );
}

function Scene({ setup, outcome }: { setup: Setup; outcome: Outcome }) {
  const { reducedMotion } = useSceneEnv();
  const k = outcome.kind;
  const evil = setup.attacker;
  return (
    <>
      <Node
        x={CLIENT_X}
        color={k === 'abort' ? SCENE_COLORS.danger : SCENE_COLORS.accent}
        title="client"
        sub={setup.rootInstalled ? 'trust store + Evil Root CA' : 'trust store: public roots'}
      />
      <Node
        x={MID_X}
        color={evil ? SCENE_COLORS.danger : SCENE_COLORS.muted}
        title={evil ? 'on-path attacker' : 'router (honest)'}
        sub={
          !evil
            ? ''
            : k === 'abort'
              ? 'gets nothing'
              : k === 'strip'
                ? 'reads HTTP · relays over HTTPS'
                : 'decrypts · reads · re-encrypts'
        }
        dim={!evil}
      />
      {evil && (
        <Label3D position={[MID_X, -1.25, 0.6]} align="below">
          <span
            className="block rounded border px-2 py-1 text-center text-[10px]"
            style={{
              borderColor: k === 'abort' ? SCENE_COLORS.border : SCENE_COLORS.warning,
              color: k === 'abort' ? SCENE_COLORS.muted : SCENE_COLORS.warning,
            }}
          >
            attacker sees: {outcome.attackerSees}
          </span>
        </Label3D>
      )}
      {k === 'abort' && (
        <Label3D position={[CLIENT_X, 0.9, 0]} align="above">
          <span className="rounded border border-destructive/60 bg-background/80 px-1.5 py-0.5 text-[10px] text-destructive">
            ✕ certificate rejected
          </span>
        </Label3D>
      )}
      <Node x={SERVER_X} color={SCENE_COLORS.success} title="api.example.com" sub="real cert" />

      {k === 'direct' && (
        <>
          <Leg from={CLIENT_X} to={MID_X} mode="tls" label="one TLS session" />
          <Leg from={MID_X} to={SERVER_X} mode="tls" />
        </>
      )}
      {k === 'mitm' && (
        <>
          <Leg from={CLIENT_X} to={MID_X} mode="tls" label="TLS #1 · keys shared with attacker" />
          <Leg from={MID_X} to={SERVER_X} mode="tls" label="TLS #2 · attacker → server" />
        </>
      )}
      {k === 'strip' && (
        <>
          <Leg from={CLIENT_X} to={MID_X} mode="plain" label="plain HTTP" />
          <Leg from={MID_X} to={SERVER_X} mode="tls" label="TLS · attacker → server" />
        </>
      )}
      {k === 'abort' && (
        <>
          <Leg from={CLIENT_X} to={MID_X} mode="dead" label="handshake aborted" />
          <Leg from={MID_X} to={SERVER_X} mode="idle" />
        </>
      )}

      {evil && k !== 'strip' && <CertCard setup={setup} outcome={outcome} />}
      <Packets outcome={outcome} reducedMotion={reducedMotion} />

      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.36, 0]}>
        <planeGeometry args={[12, 4]} />
        <meshStandardMaterial color={SCENE_COLORS.panel} transparent opacity={0.5} />
      </mesh>
    </>
  );
}

const TOGGLES: Array<{ key: keyof Omit<Setup, 'cert'>; label: string }> = [
  { key: 'attacker', label: 'Attacker on path' },
  { key: 'startsHttp', label: 'User typed http://' },
  { key: 'hsts', label: 'HSTS' },
  { key: 'verifyOff', label: 'verify=False' },
  { key: 'rootInstalled', label: 'Attacker root CA installed' },
];

export default function TlsInterceptionScene() {
  const [setup, setSetup] = useState<Setup>(INITIAL_SETUP);
  const outcome = evaluate(setup);
  const tone =
    outcome.kind === 'abort' || outcome.kind === 'direct'
      ? 'text-success'
      : 'text-destructive';

  return (
    <>
      <SceneCanvas camera={{ position: [0, 2.4, 8], fov: 50 }} target={[0, 0.2, 0]}>
        <Scene setup={setup} outcome={outcome} />
      </SceneCanvas>
      <SceneControls>
        {TOGGLES.map(t => (
          <SceneButton
            key={t.key}
            active={setup[t.key]}
            onClick={() => setSetup(s => ({ ...s, [t.key]: !s[t.key] }))}
          >
            {t.label}
          </SceneButton>
        ))}
        <span className="ml-1 font-mono text-[11px] text-muted-foreground">cert:</span>
        {(Object.keys(CERTS) as CertKind[]).map(c => (
          <SceneButton
            key={c}
            active={setup.cert === c}
            disabled={!setup.attacker}
            onClick={() => setSetup(s => ({ ...s, cert: c }))}
          >
            {CERTS[c].label}
          </SceneButton>
        ))}
        <SceneButton onClick={() => setSetup(INITIAL_SETUP)}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <div className="w-full space-y-1 text-sm text-secondary-foreground" aria-live="polite">
          <p>
            <strong className={tone}>{outcome.verdict}.</strong> {outcome.why}
          </p>
          {outcome.error && (
            <p className="font-mono text-xs text-destructive">client error: {outcome.error}</p>
          )}
        </div>
        <p className="w-full font-mono text-[11px] text-muted-foreground">
          <span style={{ color: SCENE_COLORS.cyan }}>■</span> encrypted ·{' '}
          <span style={{ color: SCENE_COLORS.warning }}>■</span> readable by the attacker ·{' '}
          <span style={{ color: SCENE_COLORS.danger }}>■</span> dropped
        </p>
      </SceneControls>
    </>
  );
}
