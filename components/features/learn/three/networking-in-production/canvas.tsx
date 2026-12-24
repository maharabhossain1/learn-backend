'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Send } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Mesh, type MeshStandardMaterial, Vector3 } from 'three';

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
  user: new Vector3(-4.6, 0, 0),
  lb: new Vector3(-2.3, 0, 0),
  app: new Vector3(0, 0, 0),
  pay: new Vector3(2.7, 1.3, 0),
  ghost: new Vector3(2.4, 2.1, -1.6),
  db: new Vector3(2.9, -1.45, 0),
  pool: new Vector3(1.45, -0.72, 0),
  lbApp: new Vector3(-1.15, 0, 0),
};

type ClockId = 'lb' | 'keepalive' | 'client' | 'pool';
const CLOCKS: Record<ClockId, { at: Vector3; label: string }> = {
  lb: { at: new Vector3(-2.3, 1.15, 0), label: 'ALB idle timeout 60s' },
  keepalive: { at: new Vector3(0, 1.75, 0), label: 'app keepAliveTimeout 5s' },
  client: { at: new Vector3(1.1, 0.9, 0), label: 'HTTP client timeout 3s' },
  pool: { at: new Vector3(0.9, -1.55, 0), label: 'pool checkout timeout 5s' },
};

type Scenario = {
  label: string;
  fwd: Vector3[];
  back: Vector3[];
  ok: boolean;
  fired: ClockId | null;
  hops: string;
  symptom: string;
  fix: string;
};

const SCENARIOS: Record<string, Scenario> = {
  healthy: {
    label: 'Healthy',
    fwd: [P.user, P.lb, P.app, P.pool, P.db, P.app, P.pay],
    back: [P.pay, P.app, P.lb, P.user],
    ok: true,
    fired: null,
    hops: 'TLS + request to ALB 45 ms · ALB → app 1 ms · pool checkout 0 ms + query 8 ms · payments API 120 ms',
    symptom: '200 OK in ~175 ms.',
    fix: 'Every clock is armed; none had to fire.',
  },
  keepalive: {
    label: 'Keep-alive mismatch',
    fwd: [P.user, P.lb, P.lbApp],
    back: [P.lbApp, P.lb, P.user],
    ok: false,
    fired: 'keepalive',
    hops: 'ALB picks an idle socket to the app · app already closed it after 5 s idle · connection reset',
    symptom: '502 Bad Gateway in a few ms — intermittent, worse at low traffic (more idle gaps).',
    fix: 'Set the app’s keepAliveTimeout above the ALB’s 60 s (e.g. 65 s), headersTimeout slightly higher still.',
  },
  pool: {
    label: 'DB pool exhausted',
    fwd: [P.user, P.lb, P.app, P.pool],
    back: [P.pool, P.app, P.lb, P.user],
    ok: false,
    fired: 'pool',
    hops: 'A slow query holds every pool connection · this request waits for a free one · checkout gives up at 5 s',
    symptom: '500 after ~5 s — on every endpoint that touches the DB, not just the slow one.',
    fix: 'Find the slow query, add statement_timeout so it can’t hold a connection forever, size the pool.',
  },
  dns: {
    label: 'Stale DNS after failover',
    fwd: [P.user, P.lb, P.app, P.ghost],
    back: [P.ghost, P.app, P.lb, P.user],
    ok: false,
    fired: 'client',
    hops: 'payments failed over to a new IP · DNS already updated · this process cached the old IP and never re-resolves',
    symptom: '5xx after 3 s on every payment call, until the pod restarts.',
    fix: 'Make the app re-resolve (honour TTLs, re-resolve on connect errors). “Restart the pods” works because it clears this cache.',
  },
  hang: {
    label: 'No client timeout',
    fwd: [P.user, P.lb, P.app, P.pay],
    back: [P.lb, P.user],
    ok: false,
    fired: 'lb',
    hops: 'payments accepts the connection but never answers · the app’s HTTP client has no timeout set, so it waits forever',
    symptom:
      '504 Gateway Timeout after 60 s — from the ALB, while the app is still waiting and holding resources.',
    fix: 'Always set an explicit outbound timeout (axios, requests and fetch have none by default).',
  },
};
type ScenarioId = keyof typeof SCENARIOS;
// Clocks that don't exist in a scenario (no client timeout configured)
const disabledClock = (id: ScenarioId): ClockId | null => (id === 'hang' ? 'client' : null);

function Packet({ s, reducedMotion }: { s: Scenario; reducedMotion: boolean }) {
  const ref = useRef<Mesh>(null);
  const start = useRef<number | null>(null);
  const legs = [
    ...s.fwd.slice(1).map((p, i) => ({ a: s.fwd[i], b: p, back: false })),
    ...s.back.slice(1).map((p, i) => ({ a: s.back[i], b: p, back: true })),
  ];
  const LEG = 0.42;
  const PAUSE = s.ok ? 0 : 0.9; // the stall before the clock fires
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    start.current ??= clock.elapsedTime;
    let t = reducedMotion ? Infinity : clock.elapsedTime - start.current;
    const fwdLegs = s.fwd.length - 1;
    for (let i = 0; i < legs.length; i++) {
      if (i === fwdLegs) t -= PAUSE;
      if (t < 0) t = 0;
      if (t <= LEG) {
        m.position.lerpVectors(legs[i].a, legs[i].b, t / LEG);
        setColor(m, legs[i].back ? (s.ok ? C.success : C.danger) : C.cyan);
        return;
      }
      t -= LEG;
    }
    m.position.copy(P.user);
    setColor(m, s.ok ? C.success : C.danger);
  });
  return (
    <mesh ref={ref} position={P.user}>
      <sphereGeometry args={[0.12, 14, 14]} />
      <meshStandardMaterial
        color={C.cyan}
        emissive={C.cyan}
        emissiveIntensity={2}
        toneMapped={false}
      />
    </mesh>
  );
}

function setColor(m: Mesh, color: string) {
  const mat = m.material as MeshStandardMaterial;
  mat.color.set(color);
  mat.emissive.set(color);
}

function Box({
  at,
  size,
  color,
  dim = false,
  children,
}: {
  at: Vector3;
  size: [number, number, number];
  color: string;
  dim?: boolean;
  children?: ReactNode;
}) {
  return (
    <group position={at}>
      <mesh>
        <boxGeometry args={size} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={dim ? 0.08 : 0.28}
          depthWrite={false}
        />
        <Edges color={color} />
      </mesh>
      {children}
    </group>
  );
}

function ClockRing({ id, state }: { id: ClockId; state: 'armed' | 'fired' | 'off' }) {
  const c = CLOCKS[id];
  const color = state === 'fired' ? C.danger : state === 'off' ? C.border : C.muted;
  return (
    <group position={c.at}>
      <mesh>
        <torusGeometry args={[0.16, 0.035, 8, 28]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={state === 'fired' ? 2.5 : 0.2}
          toneMapped={state !== 'fired'}
        />
      </mesh>
      <Label3D
        position={[0, id === 'pool' ? -0.22 : 0.22, 0]}
        align={id === 'pool' ? 'below' : 'above'}
      >
        <span
          className={
            state === 'fired' ? 'rounded bg-popover/90 px-1.5 py-0.5 font-semibold' : 'text-[10px]'
          }
          style={{ color: state === 'fired' ? C.danger : C.muted }}
        >
          {state === 'off' ? 'no client timeout set' : c.label}
          {state === 'fired' && ' — fired'}
        </span>
      </Label3D>
    </group>
  );
}

export default function ProductionRequestScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [id, setId] = useState<ScenarioId>('healthy');
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  const s = SCENARIOS[id];
  const legsCount = s.fwd.length + s.back.length - 2;
  const total = legsCount * 0.42 + (s.ok ? 0 : 0.9);

  useEffect(() => {
    if (run === 0 || !inView) return;
    const t = setTimeout(() => setDone(true), reducedMotion ? 0 : total * 1000);
    return () => clearTimeout(t);
  }, [run, inView, reducedMotion, total]);

  const showResult = run > 0 && done;
  const poolFull = id === 'pool' && run > 0;

  return (
    <>
      <SceneCanvas camera={{ position: [-0.4, 1.8, 8.4], fov: 46 }} target={[-0.4, 0, 0]}>
        <Box at={P.user} size={[0.7, 0.5, 0.5]} color={C.violet}>
          <Label3D position={[0, -0.35, 0]} align="below">
            <span style={{ color: C.violet }}>browser</span>
          </Label3D>
        </Box>
        <Box at={P.lb} size={[0.45, 1.2, 0.9]} color={C.warning}>
          <Label3D position={[0, -0.7, 0]} align="below">
            <span className="text-center" style={{ color: C.warning }}>
              ALB · TLS ends here
            </span>
          </Label3D>
        </Box>
        <Box at={P.app} size={[1, 0.9, 0.9]} color={C.accent}>
          <Label3D position={[0, -0.55, 0]} align="below">
            <span style={{ color: C.accent }}>Node app</span>
          </Label3D>
        </Box>
        <Box at={P.pay} size={[0.8, 0.5, 0.6]} color={C.cyan}>
          <Label3D position={[0.5, 0, 0]}>
            <span className="ml-1 block translate-x-1/2" style={{ color: C.cyan }}>
              payments API · 10.0.3.15
            </span>
          </Label3D>
        </Box>
        {id === 'dns' && (
          <Box at={P.ghost} size={[0.8, 0.5, 0.6]} color={C.danger} dim>
            <Label3D position={[0, 0.3, 0]} align="above">
              <span style={{ color: C.danger }}>old IP 10.0.2.8 · dead</span>
            </Label3D>
          </Box>
        )}
        <Box at={P.db} size={[0.8, 0.6, 0.8]} color={C.success}>
          <Label3D position={[0.5, 0, 0]}>
            <span className="ml-1 block translate-x-1/2" style={{ color: C.success }}>
              Postgres
            </span>
          </Label3D>
        </Box>
        {/* connection pool: 8 slots */}
        {Array.from({ length: 8 }, (_, i) => (
          <mesh
            key={i}
            position={[P.pool.x - 0.42 + (i % 4) * 0.28, P.pool.y + (i < 4 ? 0.12 : -0.12), 0]}
          >
            <boxGeometry args={[0.2, 0.18, 0.2]} />
            <meshStandardMaterial
              color={poolFull ? C.danger : C.success}
              emissive={poolFull ? C.danger : C.success}
              emissiveIntensity={0.4}
            />
          </mesh>
        ))}

        <Line points={[P.user, P.lb]} color={C.violet} lineWidth={2} />
        <Line points={[P.lb, P.app]} color={C.border} lineWidth={2} />
        <Line points={[P.app, P.pay]} color={C.border} lineWidth={2} />
        <Line points={[P.app, P.pool, P.db]} color={C.border} lineWidth={2} />
        {id === 'dns' && (
          <Line
            points={[P.app, P.ghost]}
            color={C.danger}
            lineWidth={1.5}
            dashed
            dashSize={0.15}
            gapSize={0.1}
          />
        )}
        <Label3D position={[-3.45, 0.12, 0]} align="above">
          <span className="text-[10px]" style={{ color: C.violet }}>
            HTTPS
          </span>
        </Label3D>
        <Label3D position={[-1.0, -0.12, 0]} align="below">
          <span className="text-[10px] text-muted-foreground">HTTP + X-Forwarded-Proto</span>
        </Label3D>

        {(Object.keys(CLOCKS) as ClockId[]).map(c => (
          <ClockRing
            key={c}
            id={c}
            state={
              disabledClock(id) === c ? 'off' : showResult && s.fired === c ? 'fired' : 'armed'
            }
          />
        ))}
        {run > 0 && <Packet key={`${id}-${run}`} s={s} reducedMotion={reducedMotion} />}
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            setDone(false);
            setRun(r => r + 1);
          }}
        >
          <Send className="size-3.5" />
          Send request
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(Object.keys(SCENARIOS) as ScenarioId[]).map(k => (
          <SceneButton
            key={k}
            active={id === k}
            onClick={() => {
              setId(k);
              setRun(0);
              setDone(false);
            }}
          >
            {SCENARIOS[k].label}
          </SceneButton>
        ))}
        <div
          className="min-h-16 w-full space-y-1 text-sm text-secondary-foreground"
          aria-live="polite"
        >
          <p className="font-mono text-xs text-muted-foreground">{s.hops}</p>
          {showResult ? (
            <p>
              <span className="font-semibold" style={{ color: s.ok ? C.success : C.danger }}>
                User sees: {s.symptom}
              </span>{' '}
              {s.fix}
            </p>
          ) : (
            <p className="text-muted-foreground">
              {run > 0
                ? 'Request in flight…'
                : 'Pick a failure, predict which clock fires, then send a request.'}
            </p>
          )}
        </div>
      </SceneControls>
    </>
  );
}
