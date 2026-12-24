'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { Color, type InstancedMesh, type Mesh, Object3D } from 'three';

import {
  type Attack,
  ATTACKS,
  type Defenses,
  evaluate,
  type Meter,
  METERS,
  type Verdict,
} from '@/components/features/learn/three/ddos/model';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type V3 = [number, number, number];

const BOTS: V3[] = Array.from({ length: 24 }, (_, i) => [
  -6.2 + (i % 4) * 0.42,
  0.12,
  -2.7 + Math.floor(i / 4) * 0.5,
]);
const USERS: V3[] = [
  [-5.6, 0.2, 1.7],
  [-5.6, 0.2, 2.3],
  [-5.0, 0.2, 2.0],
];
const RESOLVERS: V3[] = [
  [-1.6, 0.3, -3.0],
  [-0.6, 0.3, -3.0],
  [0.4, 0.3, -3.0],
];
const SERVER: V3 = [4.3, 0.55, 0];
const DOOR_X = SERVER[0] - 0.75;
const EDGE_X = 1.9;
const ATTACK_N = 48;
const LEGIT_N = 9;
const METER_KEYS: Meter[] = ['link', 'backlog', 'workers'];
const METER_H = 2.2;

const COL = {
  syn: new Color(SCENE_COLORS.warning),
  query: new Color(SCENE_COLORS.muted),
  reflect: new Color(SCENE_COLORS.pink),
  http: new Color(SCENE_COLORS.violet),
  legit: new Color(SCENE_COLORS.success),
  fail: new Color(SCENE_COLORS.danger),
};

function lerp3(o: Object3D, a: V3, b: V3, t: number, arc: number) {
  o.position.set(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * arc,
    a[2] + (b[2] - a[2]) * t,
  );
}

/** Where an attack packet heading for the origin actually stops. */
function stopX(v: Verdict) {
  return v.stoppedAt === 'edge' ? EDGE_X : DOOR_X;
}

function Particles({ attack, verdict }: { attack: Attack; verdict: Verdict }) {
  const { reducedMotion } = useSceneEnv();
  const bad = useRef<InstancedMesh>(null);
  const good = useRef<InstancedMesh>(null);
  const [o] = useState(() => new Object3D());

  useFrame(({ clock }) => {
    const time = reducedMotion ? 0.35 : clock.elapsedTime;
    const bm = bad.current;
    const gm = good.current;
    if (!bm || !gm) return;

    for (let i = 0; i < ATTACK_N; i++) {
      const bot = BOTS[i % BOTS.length];
      const t = (time * (attack === 'reflect' ? 0.32 : 0.45) + i / ATTACK_N) % 1;
      let color = COL.syn;
      let scale = 0;
      if (attack === 'reflect') {
        const r = RESOLVERS[i % 3];
        if (t < 0.4) {
          lerp3(o, bot, r, t / 0.4, 0.4);
          scale = 0.45;
          color = COL.query;
        } else {
          const u = (t - 0.4) / 0.6;
          const end: V3 = [stopX(verdict), SERVER[1], (i % 5) * 0.2 - 0.4];
          lerp3(o, r, end, u, 0.3);
          scale = 1.9 * (u > 0.85 && verdict.stoppedAt !== 'none' ? (1 - u) / 0.15 : 1);
          color = COL.reflect;
        }
      } else if (attack !== 'none') {
        const end: V3 = [
          verdict.stoppedAt === 'none' ? SERVER[0] - 0.4 : stopX(verdict),
          SERVER[1],
          (i % 5) * 0.2 - 0.4,
        ];
        lerp3(o, bot, end, t, 0.5);
        const fade = t > 0.85 ? (1 - t) / 0.15 : 1;
        scale = (attack === 'http' ? 0.85 : 0.6) * fade;
        color =
          attack === 'http' ? (verdict.stoppedAt === 'server' && t > 0.8 ? COL.fail : COL.http) : COL.syn;
      }
      o.scale.setScalar(scale);
      o.updateMatrix();
      bm.setMatrixAt(i, o.matrix);
      bm.setColorAt(i, color);
    }
    bm.instanceMatrix.needsUpdate = true;
    if (bm.instanceColor) bm.instanceColor.needsUpdate = true;

    for (let i = 0; i < LEGIT_N; i++) {
      const t = (time * 0.3 + i / LEGIT_N) % 1;
      lerp3(o, USERS[i % 3], [SERVER[0] - 0.4, SERVER[1], 0.3], t, 0.6);
      // Failing share of users: their request turns red at the door
      const fails = i / LEGIT_N >= verdict.legitOk;
      o.scale.setScalar(fails && t > 0.8 ? (1 - t) * 5 * 0.7 : 0.7);
      o.updateMatrix();
      gm.setMatrixAt(i, o.matrix);
      gm.setColorAt(i, fails && t > 0.75 ? COL.fail : COL.legit);
    }
    gm.instanceMatrix.needsUpdate = true;
    if (gm.instanceColor) gm.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={bad} args={[undefined, undefined, ATTACK_N]}>
        <boxGeometry args={[0.16, 0.16, 0.16]} />
        <meshStandardMaterial emissiveIntensity={0.6} />
      </instancedMesh>
      <instancedMesh ref={good} args={[undefined, undefined, LEGIT_N]}>
        <sphereGeometry args={[0.13, 10, 10]} />
        <meshStandardMaterial />
      </instancedMesh>
    </>
  );
}

function MeterBar({ m, level, x }: { m: Meter; level: number; x: number }) {
  const ref = useRef<Mesh>(null);
  const cur = useRef(level);
  const { reducedMotion } = useSceneEnv();
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    cur.current = reducedMotion ? level : cur.current + (level - cur.current) * Math.min(1, dt * 2.5);
    const h = Math.max(0.02, cur.current) * METER_H;
    mesh.scale.y = h;
    mesh.position.y = h / 2;
  });
  const color =
    level >= 1 ? SCENE_COLORS.danger : level > 0.6 ? SCENE_COLORS.warning : SCENE_COLORS.success;
  return (
    <group position={[x, 0, 1.6]}>
      <mesh position={[0, METER_H / 2, 0]}>
        <boxGeometry args={[0.36, METER_H, 0.36]} />
        <meshStandardMaterial color={SCENE_COLORS.panel} transparent opacity={0.35} />
        <Edges color={SCENE_COLORS.border} />
      </mesh>
      <mesh ref={ref}>
        <boxGeometry args={[0.3, 1, 0.3]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
      </mesh>
      <Label3D position={[0, 0, 0.3]} align="below">
        <span className="flex flex-col items-center text-[10px]">
          <span className="text-muted-foreground">{METERS[m]}</span>
          <span style={{ color }}>{level >= 1 ? 'FULL' : `${Math.round(level * 100)}%`}</span>
        </span>
      </Label3D>
    </group>
  );
}

function Scene({ attack, d, verdict }: { attack: Attack; d: Defenses; verdict: Verdict }) {
  const reflect = attack === 'reflect';
  const down = verdict.legitOk < 0.5;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[15, 8]} />
        <meshStandardMaterial color={SCENE_COLORS.panel} transparent opacity={0.45} />
      </mesh>

      {BOTS.map((p, i) => (
        <mesh key={i} position={p}>
          <boxGeometry args={[0.26, 0.22, 0.26]} />
          <meshStandardMaterial
            color={attack === 'none' ? SCENE_COLORS.border : SCENE_COLORS.danger}
            transparent
            opacity={attack === 'none' ? 0.4 : 0.9}
          />
        </mesh>
      ))}
      <Label3D position={[-5.6, 0.3, -3.1]} align="above">
        <span className="text-[10px] text-destructive">botnet · 24 hosts</span>
      </Label3D>

      {USERS.map((p, i) => (
        <mesh key={i} position={p}>
          <boxGeometry args={[0.34, 0.4, 0.34]} />
          <meshStandardMaterial color={SCENE_COLORS.success} emissive={SCENE_COLORS.success} emissiveIntensity={0.2} />
        </mesh>
      ))}
      <Label3D position={[-5.4, 0, 2.6]} align="below">
        <span className="text-[10px] text-success">real users</span>
      </Label3D>

      {RESOLVERS.map((p, i) => (
        <mesh key={i} position={p}>
          <cylinderGeometry args={[0.28, 0.32, 0.6, 6]} />
          <meshStandardMaterial
            color={SCENE_COLORS.pink}
            transparent
            opacity={reflect ? 0.9 : 0.15}
            emissive={SCENE_COLORS.pink}
            emissiveIntensity={reflect ? 0.3 : 0}
          />
        </mesh>
      ))}
      <Label3D position={[-0.6, 0.65, -3.0]} align="above" hidden={!reflect}>
        <span className="text-[10px]" style={{ color: SCENE_COLORS.pink }}>
          open DNS resolvers · reply to the spoofed src = you
        </span>
      </Label3D>

      {d.scrubbing && (
        <group position={[EDGE_X, 1.1, -0.2]}>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[6.4, 2.2]} />
            <meshStandardMaterial
              color={SCENE_COLORS.cyan}
              transparent
              opacity={0.12}
              emissive={SCENE_COLORS.cyan}
              emissiveIntensity={0.4}
              depthWrite={false}
            />
          </mesh>
          <Label3D position={[0, 1.15, -2.4]} align="above">
            <span className="text-[10px]" style={{ color: SCENE_COLORS.cyan }}>
              anycast CDN / scrubbing edge
            </span>
          </Label3D>
        </group>
      )}

      <group position={SERVER}>
        <mesh>
          <boxGeometry args={[1.1, 1.1, 1.1]} />
          <meshStandardMaterial
            color={SCENE_COLORS.panel}
            emissive={down ? SCENE_COLORS.danger : SCENE_COLORS.accent}
            emissiveIntensity={0.25}
          />
          <Edges color={down ? SCENE_COLORS.danger : SCENE_COLORS.accent} />
        </mesh>
        <Label3D position={[0, 0.6, 0]} align="above">
          <span className="flex flex-col items-center">
            <span className="font-semibold">your origin</span>
            <span className="text-[10px]" style={{ color: down ? SCENE_COLORS.danger : SCENE_COLORS.success }}>
              real users served {Math.round(verdict.legitOk * 100)}%
            </span>
          </span>
        </Label3D>
      </group>

      {METER_KEYS.map((m, i) => (
        <MeterBar key={m} m={m} level={verdict.levels[m]} x={3.6 + i * 0.95} />
      ))}
    </>
  );
}

const DEFENSES: Array<{ key: keyof Defenses; label: string }> = [
  { key: 'synCookies', label: 'SYN cookies' },
  { key: 'scrubbing', label: 'CDN / scrubbing' },
  { key: 'rateLimit', label: 'Per-IP rate limit' },
];

export default function DdosScene() {
  const [attack, setAttack] = useState<Attack>('none');
  const [d, setD] = useState<Defenses>({ synCookies: false, scrubbing: false, rateLimit: false });
  const verdict = evaluate(attack, d);

  return (
    <>
      <SceneCanvas camera={{ position: [-0.6, 5.6, 8.4], fov: 50 }} target={[-0.4, 0.4, 0]}>
        <Scene attack={attack} d={d} verdict={verdict} />
        <Particles attack={attack} verdict={verdict} />
      </SceneCanvas>
      <SceneControls>
        <span className="font-mono text-[11px] text-muted-foreground">attack:</span>
        {(Object.keys(ATTACKS) as Attack[]).map(a => (
          <SceneButton key={a} active={attack === a} onClick={() => setAttack(a)}>
            {ATTACKS[a].label}
          </SceneButton>
        ))}
        <span className="ml-1 font-mono text-[11px] text-muted-foreground">defend:</span>
        {DEFENSES.map(x => (
          <SceneButton key={x.key} active={d[x.key]} onClick={() => setD(s => ({ ...s, [x.key]: !s[x.key] }))}>
            {x.label}
          </SceneButton>
        ))}
        <p className="w-full text-sm text-secondary-foreground" aria-live="polite">
          {attack !== 'none' && (
            <span className="mr-2 font-mono text-xs text-muted-foreground">
              {ATTACKS[attack].klass} · {ATTACKS[attack].packet}
            </span>
          )}
          {verdict.note}
        </p>
        <p className="w-full font-mono text-[11px] text-muted-foreground">
          <span style={{ color: SCENE_COLORS.success }}>●</span> real user ·{' '}
          <span style={{ color: SCENE_COLORS.warning }}>■</span> SYN ·{' '}
          <span style={{ color: SCENE_COLORS.muted }}>■</span> spoofed query ·{' '}
          <span style={{ color: SCENE_COLORS.pink }}>■</span> amplified answer ·{' '}
          <span style={{ color: SCENE_COLORS.violet }}>■</span> HTTP request ·{' '}
          <span style={{ color: SCENE_COLORS.danger }}>■</span> dropped / failed
        </p>
      </SceneControls>
    </>
  );
}
