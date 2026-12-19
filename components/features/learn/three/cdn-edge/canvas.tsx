'use client';

import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Clock, RotateCcw, Trash2, Upload } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { type Group, type Mesh, MathUtils, Vector3 } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const R = 2;
const TTL_MIN = 60; // Cache-Control: max-age=3600

type City = { id: string; name: string; lat: number; lon: number };
type PopId = 'FRA' | 'SIN' | 'GRU';
type UserCity = City & { pop: PopId };

const ORIGIN: City = { id: 'IAD', name: 'Origin · Ashburn, VA', lat: 39.04, lon: -77.49 };
const POPS: Record<PopId, City> = {
  FRA: { id: 'FRA', name: 'Frankfurt PoP', lat: 50.11, lon: 8.68 },
  SIN: { id: 'SIN', name: 'Singapore PoP', lat: 1.35, lon: 103.82 },
  GRU: { id: 'GRU', name: 'São Paulo PoP', lat: -23.55, lon: -46.63 },
};
const USERS: UserCity[] = [
  { id: 'lon', name: 'London', lat: 51.51, lon: -0.13, pop: 'FRA' },
  { id: 'dac', name: 'Dhaka', lat: 23.81, lon: 90.41, pop: 'SIN' },
  { id: 'jkt', name: 'Jakarta', lat: -6.2, lon: 106.85, pop: 'SIN' },
  { id: 'eze', name: 'Buenos Aires', lat: -34.6, lon: -58.38, pop: 'GRU' },
];

function toVec(c: City, r = R) {
  const phi = MathUtils.degToRad(90 - c.lat);
  const theta = MathUtils.degToRad(c.lon + 180);
  return new Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

/** Great-circle distance in km */
function km(a: City, b: City) {
  const toRad = MathUtils.degToRad;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
/** Round-trip floor at ~200,000 km/s in fiber: 2·d / 200 km per ms */
const rttMs = (a: City, b: City) => Math.round(km(a, b) / 100);

/** Arc lifted off the surface, higher for longer hops */
function arc(a: City, b: City): Vector3[] {
  const va = toVec(a, 1);
  const vb = toVec(b, 1);
  const angle = va.angleTo(vb);
  const lift = 0.15 + angle * 0.55;
  const pts: Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const s = Math.sin(angle);
    const p = va
      .clone()
      .multiplyScalar(Math.sin((1 - t) * angle) / s)
      .add(vb.clone().multiplyScalar(Math.sin(t * angle) / s));
    pts.push(p.normalize().multiplyScalar(R + 0.04 + lift * Math.sin(Math.PI * t)));
  }
  return pts;
}

type CacheEntry = { version: number; at: number };
type Outcome = {
  user: UserCity;
  kind: 'hit' | 'stale' | 'miss' | 'expired';
  served: number;
  ms: number;
};

const legSeconds = (pts: Vector3[]) => 0.35 + pts[0].distanceTo(pts[pts.length - 1]) * 0.25;

function Packet({ legs, runId }: { legs: Vector3[][]; runId: number }) {
  const ref = useRef<Mesh>(null);
  const start = useRef<number | null>(null);
  const lastRun = useRef(runId);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    if (lastRun.current !== runId || start.current === null) {
      lastRun.current = runId;
      start.current = clock.elapsedTime;
    }
    let t = clock.elapsedTime - start.current;
    for (const pts of legs) {
      const d = legSeconds(pts);
      if (t <= d) {
        const f = (t / d) * (pts.length - 1);
        const i = Math.min(Math.floor(f), pts.length - 2);
        m.position.lerpVectors(pts[i], pts[i + 1], f - i);
        m.visible = true;
        return;
      }
      t -= d;
    }
    m.visible = false;
  });
  return (
    <mesh ref={ref} visible={false}>
      <sphereGeometry args={[0.07, 12, 12]} />
      <meshStandardMaterial
        color={SCENE_COLORS.text}
        emissive={SCENE_COLORS.text}
        emissiveIntensity={2}
        toneMapped={false}
      />
    </mesh>
  );
}

/** Label that rides the rotating globe and hides when its city is on the far side. */
function CityLabel({
  globe,
  city,
  align = 'above',
  children,
}: {
  globe: RefObject<Group | null>;
  city: City;
  align?: 'above' | 'below';
  children: ReactNode;
}) {
  const ref = useRef<Group>(null);
  const [local] = useState(() => toVec(city, R + 0.05));
  const [world] = useState(() => new Vector3());
  useFrame(({ camera }) => {
    const g = ref.current;
    if (!g || !globe.current) return;
    world.copy(local);
    globe.current.localToWorld(world);
    const facing = world.dot(camera.position) - world.lengthSq() > 0.6;
    // Off-side labels are parked behind the camera, where the projector hides them
    if (facing) g.position.copy(world);
    else g.position.copy(camera.position).multiplyScalar(2);
  });
  return (
    <group ref={ref}>
      <Label3D align={align}>{children}</Label3D>
    </group>
  );
}

function Dot({ city, color, size }: { city: City; color: string; size: number }) {
  const [p] = useState(() => toVec(city, R + size * 0.4));
  return (
    <mesh position={p}>
      <boxGeometry args={[size, size, size]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
    </mesh>
  );
}

export default function CdnEdgeScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const globe = useRef<Group>(null);
  const [cache, setCache] = useState<Partial<Record<PopId, CacheEntry>>>({});
  const [now, setNow] = useState(0);
  const [originVersion, setOriginVersion] = useState(1);
  const [flight, setFlight] = useState<Outcome | null>(null);
  const [last, setLast] = useState<Outcome | null>(null);
  const [runId, setRunId] = useState(0);

  const shown = flight ?? last;
  const pop = shown ? POPS[shown.user.pop] : null;
  const toOrigin = shown && shown.kind !== 'hit' && shown.kind !== 'stale';
  const legs =
    shown && pop
      ? toOrigin
        ? [arc(shown.user, pop), arc(pop, ORIGIN), arc(ORIGIN, pop), arc(pop, shown.user)]
        : [arc(shown.user, pop), arc(pop, shown.user)]
      : [];
  const duration = legs.reduce((s, l) => s + legSeconds(l), 0);

  // Focus the globe on the active route (user + PoP, plus origin on a miss)
  const focus = (
    shown ? [shown.user, ...(pop ? [pop] : []), ...(toOrigin ? [ORIGIN] : [])] : [ORIGIN, POPS.FRA]
  )
    .reduce((acc, c) => acc.add(toVec(c, 1)), new Vector3())
    .normalize();
  const focusLat = Math.asin(focus.y);
  const focusLon = Math.atan2(-focus.z, focus.x);
  const targetY = -Math.PI / 2 - focusLon;
  const targetX = focusLat * 0.8;

  useEffect(() => {
    if (!flight || !inView) return;
    const t = setTimeout(
      () => {
        setCache(c =>
          flight.kind === 'hit' || flight.kind === 'stale'
            ? c
            : { ...c, [flight.user.pop]: { version: originVersion, at: now } },
        );
        setLast(flight);
        setFlight(null);
      },
      reducedMotion ? 0 : duration * 1000 + 150,
    );
    return () => clearTimeout(t);
  }, [flight, inView, reducedMotion, duration, originVersion, now]);

  function request(user: UserCity) {
    const p = POPS[user.pop];
    const entry = cache[user.pop];
    const edge = rttMs(user, p);
    let o: Outcome;
    if (entry && now - entry.at < TTL_MIN) {
      o = {
        user,
        kind: entry.version < originVersion ? 'stale' : 'hit',
        served: entry.version,
        ms: edge,
      };
    } else {
      o = {
        user,
        kind: entry ? 'expired' : 'miss',
        served: originVersion,
        ms: edge + rttMs(p, ORIGIN),
      };
    }
    setFlight(o);
    setRunId(r => r + 1);
  }

  const status = (id: PopId) => {
    const e = cache[id];
    if (!e) return { text: 'empty', color: SCENE_COLORS.muted };
    const age = now - e.at;
    if (age >= TTL_MIN) return { text: `v${e.version} · expired`, color: SCENE_COLORS.warning };
    if (e.version < originVersion)
      return { text: `v${e.version} · STALE`, color: SCENE_COLORS.danger };
    return { text: `v${e.version} · ${age}m old`, color: SCENE_COLORS.success };
  };

  const result = flight
    ? `${flight.user.name} → ${POPS[flight.user.pop].name}…`
    : last
      ? {
          hit: `HIT at ${pop?.id} — served v${last.served} from the edge. RTT floor ≈ ${last.ms} ms.`,
          stale: `HIT, but STALE — ${pop?.id} still serves v${last.served} while origin has v${originVersion}. It stays wrong until the TTL expires or you purge.`,
          miss: `MISS at ${pop?.id} — fetched from origin, stored, served v${last.served}. RTT floor ≈ ${last.ms} ms (edge + origin trip).`,
          expired: `EXPIRED at ${pop?.id} — max-age passed, so the PoP went back to origin and got v${last.served}. ≈ ${last.ms} ms.`,
        }[last.kind]
      : 'Pick a user. Each PoP keeps its own cache — warming one does not warm the others.';

  return (
    <>
      <SceneCanvas camera={{ position: [0, 1.6, 5.9], fov: 42 }} bloom={false}>
        <Globe groupRef={globe} targetX={targetX} targetY={targetY} reducedMotion={reducedMotion}>
          <Dot city={ORIGIN} color={SCENE_COLORS.warning} size={0.2} />
          {Object.values(POPS).map(p => (
            <Dot key={p.id} city={p} color={SCENE_COLORS.success} size={0.14} />
          ))}
          {USERS.map(u => (
            <Dot key={u.id} city={u} color={SCENE_COLORS.cyan} size={0.08} />
          ))}
          {legs.map((pts, i) => (
            <Line
              key={`${runId}-${i}`}
              points={pts}
              color={i === 0 || i === legs.length - 1 ? SCENE_COLORS.cyan : SCENE_COLORS.warning}
              lineWidth={2}
              transparent
              opacity={0.85}
            />
          ))}
          {flight && !reducedMotion && <Packet legs={legs} runId={runId} />}
        </Globe>
        <CityLabel globe={globe} city={ORIGIN}>
          <span
            className="rounded bg-popover/85 px-1.5 py-0.5"
            style={{ color: SCENE_COLORS.warning }}
          >
            ORIGIN v{originVersion}
          </span>
        </CityLabel>
        {(Object.keys(POPS) as PopId[]).map(id => {
          const s = status(id);
          return (
            <CityLabel key={id} globe={globe} city={POPS[id]}>
              <span className="rounded bg-popover/85 px-1.5 py-0.5">
                {id} <span style={{ color: s.color }}>{s.text}</span>
              </span>
            </CityLabel>
          );
        })}
        {USERS.map(u => (
          <CityLabel key={u.id} globe={globe} city={u} align="below">
            <span className="text-[10px]" style={{ color: SCENE_COLORS.cyan }}>
              {u.name}
            </span>
          </CityLabel>
        ))}
      </SceneCanvas>
      <SceneControls>
        {USERS.map(u => (
          <SceneButton key={u.id} onClick={() => request(u)} disabled={!!flight}>
            {u.name}
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <SceneButton onClick={() => setNow(n => n + TTL_MIN + 1)} disabled={!!flight}>
          <Clock className="size-3.5" />
          Wait 1h
        </SceneButton>
        <SceneButton onClick={() => setOriginVersion(v => v + 1)} disabled={!!flight}>
          <Upload className="size-3.5" />
          Deploy v{originVersion + 1}
        </SceneButton>
        <SceneButton onClick={() => setCache({})} disabled={!!flight}>
          <Trash2 className="size-3.5" />
          Purge
        </SceneButton>
        <SceneButton
          onClick={() => {
            setCache({});
            setNow(0);
            setOriginVersion(1);
            setLast(null);
            setFlight(null);
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-h-10 w-full text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground">
            max-age=3600 · t+{now}m
          </span>
          {result}
        </p>
      </SceneControls>
    </>
  );
}

function Globe({
  groupRef,
  targetX,
  targetY,
  reducedMotion,
  children,
}: {
  groupRef: RefObject<Group | null>;
  targetX: number;
  targetY: number;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const tilt = useRef<Group>(null);
  useFrame((_, dt) => {
    const g = groupRef.current;
    const t = tilt.current;
    if (!g || !t) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-3 * dt);
    // shortest way round
    const dy = Math.atan2(Math.sin(targetY - g.rotation.y), Math.cos(targetY - g.rotation.y));
    g.rotation.y += dy * k;
    t.rotation.x = MathUtils.lerp(t.rotation.x, targetX, k);
  });
  return (
    <group ref={tilt}>
      <group ref={groupRef}>
        <mesh>
          <sphereGeometry args={[R * 0.97, 32, 24]} />
          <meshStandardMaterial color="#262c3f" roughness={0.9} />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[R + 0.01, 3]} />
          <meshBasicMaterial color={SCENE_COLORS.accent} wireframe transparent opacity={0.18} />
        </mesh>
        {children}
      </group>
    </group>
  );
}
