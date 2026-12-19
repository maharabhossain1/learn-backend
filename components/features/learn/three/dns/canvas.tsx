'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Clock, Pencil, RotateCcw, Search, Timer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, MathUtils } from 'three';

import {
  type CacheEntry,
  coldPath,
  type Hop,
  HOP_MS,
  NEW_IP,
  type NodeId,
  OLD_IP,
  warmPath,
} from '@/components/features/learn/three/dns/steps';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Vec3 = [number, number, number];

const NODES: Record<NodeId, { pos: Vec3; name: string; sub: string; color: string }> = {
  client: {
    pos: [-5.4, -1.7, 0.4],
    name: 'Your laptop',
    sub: 'OS stub resolver',
    color: SCENE_COLORS.text,
  },
  resolver: {
    pos: [-2.4, -1.7, 0.4],
    name: 'Recursive resolver',
    sub: '1.1.1.1',
    color: SCENE_COLORS.accent,
  },
  root: {
    pos: [2.4, 2.3, 0],
    name: 'Root  .',
    sub: 'only delegates',
    color: SCENE_COLORS.violet,
  },
  tld: {
    pos: [1.0, 0.3, 0],
    name: '.com TLD',
    sub: 'holds NS for example.com',
    color: SCENE_COLORS.cyan,
  },
  auth: {
    pos: [1.0, -1.7, 0],
    name: 'ns1.example.com',
    sub: 'authoritative',
    color: SCENE_COLORS.success,
  },
};

// Dim siblings so the hierarchy reads as a tree, not a chain.
const SIBLINGS: Array<{ pos: Vec3; name: string; parent: Vec3 }> = [
  { pos: [3.9, 0.3, 0], name: '.org', parent: NODES.root.pos },
  { pos: [3.2, -1.7, 0], name: 'github.com', parent: NODES.tld.pos },
];

function ServerBox({
  pos,
  color,
  dim = false,
  active = false,
}: {
  pos: Vec3;
  color: string;
  dim?: boolean;
  active?: boolean;
}) {
  return (
    <mesh position={pos}>
      <boxGeometry args={[0.9, 0.55, 0.7]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={active ? 1.4 : dim ? 0.02 : 0.15}
        transparent
        opacity={dim ? 0.12 : 0.35}
        toneMapped={!active}
        depthWrite={false}
      />
      <Edges color={dim ? SCENE_COLORS.border : color} />
    </mesh>
  );
}

function Packet({
  hop,
  hopKey,
  reducedMotion,
}: {
  hop: Hop | null;
  hopKey: number;
  reducedMotion: boolean;
}) {
  const group = useRef<Group>(null);
  const progress = useRef({ key: -1, t: 0 });

  useFrame((_, dt) => {
    const g = group.current;
    if (!g || !hop) return;
    const p = progress.current;
    if (p.key !== hopKey) {
      p.key = hopKey;
      p.t = 0;
    }
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((HOP_MS * 0.8) / 1000));
    const k = p.t < 0.5 ? 2 * p.t * p.t : 1 - (-2 * p.t + 2) ** 2 / 2;
    const a = NODES[hop.from].pos;
    const b = NODES[hop.to].pos;
    g.position.set(
      MathUtils.lerp(a[0], b[0], k),
      MathUtils.lerp(a[1], b[1], k) + 0.45 + Math.sin(k * Math.PI) * 0.5,
      MathUtils.lerp(a[2], b[2], k),
    );
  });

  if (!hop) return null;
  const answer = hop.to === 'client' || (hop.to === 'resolver' && hop.from !== 'client');
  const color = answer ? SCENE_COLORS.warning : SCENE_COLORS.accent;
  return (
    <group
      ref={group}
      position={[NODES[hop.from].pos[0], NODES[hop.from].pos[1] + 0.45, NODES[hop.from].pos[2]]}
    >
      <mesh>
        <sphereGeometry args={[0.13, 16, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={2}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, 0.25, 0]} align="above">
        <span
          className="rounded border border-border bg-popover/90 px-1.5 py-0.5 text-[10px]"
          style={{ color }}
        >
          {hop.msg}
        </span>
      </Label3D>
    </group>
  );
}

export default function DnsResolutionScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [now, setNow] = useState(0); // simulated seconds
  const [ttl, setTtl] = useState(300);
  const [authIp, setAuthIp] = useState(OLD_IP);
  const [cache, setCache] = useState<CacheEntry | null>(null);
  const [path, setPath] = useState<Hop[] | null>(null);
  const [hopIndex, setHopIndex] = useState(0);
  const [lookupId, setLookupId] = useState(0);
  const [lastAnswer, setLastAnswer] = useState<string | null>(null);
  const [status, setStatus] = useState(
    'Press "Look up" to resolve api.example.com with an empty cache.',
  );

  const running = path !== null;
  const hop = path?.[hopIndex] ?? null;
  const left = cache ? Math.max(0, cache.storedAt + cache.ttl - now) : 0;
  const cacheValid = cache !== null && left > 0;

  useEffect(() => {
    if (!path || !inView) return;
    const t = setTimeout(
      () => {
        const current = path[hopIndex];
        if (current.cache) setCache({ ip: authIp, ttl, storedAt: now });
        if (hopIndex >= path.length - 1) {
          setLastAnswer(current.msg.replace('A ', '').replace(' (cached)', ''));
          setStatus(current.text);
          setPath(null);
        } else setHopIndex(i => i + 1);
      },
      reducedMotion ? HOP_MS * 1.5 : HOP_MS,
    );
    return () => clearTimeout(t);
  }, [path, hopIndex, inView, reducedMotion, authIp, ttl, now]);

  const lookup = () => {
    const p = cacheValid && cache ? warmPath(cache, left, authIp) : coldPath(authIp, ttl);
    setLastAnswer(null);
    setPath(p);
    setHopIndex(0);
    setLookupId(id => id + 1);
  };

  const usedEdges = new Set((path ?? []).map(h => (h.from === 'resolver' ? h.to : h.from)));
  const stale = lastAnswer !== null && lastAnswer !== authIp;

  return (
    <>
      <SceneCanvas camera={{ position: [-0.6, 0.5, 9], fov: 46 }} target={[-0.6, 0.2, 0]}>
        {/* tree edges */}
        {[
          [NODES.root.pos, NODES.tld.pos],
          [NODES.tld.pos, NODES.auth.pos],
          ...SIBLINGS.map(s => [s.parent, s.pos]),
        ].map(([a, b], i) => (
          <Line key={i} points={[a, b]} color={SCENE_COLORS.border} lineWidth={1.5} />
        ))}
        {/* query paths */}
        {(['client', 'root', 'tld', 'auth'] as const).map(id => (
          <Line
            key={id}
            points={[NODES.resolver.pos, NODES[id].pos]}
            color={usedEdges.has(id) ? NODES[id].color : SCENE_COLORS.border}
            lineWidth={usedEdges.has(id) ? 2 : 1}
            dashed
            dashSize={0.15}
            gapSize={0.12}
            transparent
            opacity={usedEdges.has(id) ? 0.9 : 0.35}
          />
        ))}
        {(Object.keys(NODES) as NodeId[]).map(id => {
          const n = NODES[id];
          const active = !!hop && (hop.to === id || hop.from === id);
          return (
            <group key={id}>
              <ServerBox pos={n.pos} color={n.color} active={active} />
              <Label3D position={[n.pos[0], n.pos[1] - 0.42, n.pos[2]]} align="below">
                <span
                  className="block text-center"
                  style={{ color: active ? n.color : SCENE_COLORS.text }}
                >
                  {n.name}
                  <span className="block text-[10px] text-muted-foreground">{n.sub}</span>
                </span>
              </Label3D>
            </group>
          );
        })}
        {SIBLINGS.map(s => (
          <group key={s.name}>
            <ServerBox pos={s.pos} color={SCENE_COLORS.muted} dim />
            <Label3D position={[s.pos[0], s.pos[1] - 0.42, s.pos[2]]} align="below">
              <span className="text-muted-foreground/60">{s.name}</span>
            </Label3D>
          </group>
        ))}
        {/* the record the zone owner controls */}
        <Label3D
          position={[NODES.auth.pos[0], NODES.auth.pos[1] + 0.35, NODES.auth.pos[2]]}
          align="above"
        >
          <span className="rounded border border-success/40 bg-popover/90 px-1.5 py-0.5 text-[10px] text-success">
            zone: A {authIp}
          </span>
        </Label3D>
        {/* resolver cache */}
        <Label3D
          position={[
            NODES.resolver.pos[0] - 0.9,
            NODES.resolver.pos[1] + 1.05,
            NODES.resolver.pos[2],
          ]}
          align="above"
        >
          <span className="block w-44 rounded border border-border bg-popover/90 px-2 py-1 text-[10px]">
            <span className="text-muted-foreground">resolver cache</span>
            {cache && cacheValid ? (
              <>
                <span
                  className={cache.ip === authIp ? 'block text-foreground' : 'block text-warning'}
                >
                  api.example.com → {cache.ip}
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded bg-border">
                  <span
                    className="block h-full bg-accent"
                    style={{ width: `${(left / cache.ttl) * 100}%` }}
                  />
                </span>
                <span className="block text-muted-foreground tabular-nums">TTL {left} s left</span>
              </>
            ) : (
              <span className="block text-muted-foreground/70">
                {cache ? '(expired — next lookup walks the tree)' : '(empty)'}
              </span>
            )}
          </span>
        </Label3D>
        {lastAnswer && (
          <Label3D
            position={[NODES.client.pos[0], NODES.client.pos[1] + 0.45, NODES.client.pos[2]]}
            align="above"
          >
            <span
              className={`rounded border bg-popover/90 px-1.5 py-0.5 text-[10px] ${stale ? 'border-warning/60 text-warning' : 'border-success/50 text-success'}`}
            >
              got {lastAnswer}
              {stale ? ' — stale!' : ' ✓'}
            </span>
          </Label3D>
        )}
        <Packet hop={hop} hopKey={lookupId * 100 + hopIndex} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={lookup} disabled={running}>
          <Search className="size-3.5" />
          Look up
        </SceneButton>
        <SceneButton
          onClick={() => {
            setAuthIp(ip => (ip === OLD_IP ? NEW_IP : OLD_IP));
            setStatus(
              'You edited the A record at the authoritative server. Nothing is pushed anywhere — look up again and see what the resolver says.',
            );
          }}
          disabled={running}
        >
          <Pencil className="size-3.5" />
          Change A record
        </SceneButton>
        <SceneButton
          onClick={() => {
            setNow(t => t + 60);
            setStatus('60 seconds pass. Cached entries only ever count down — watch the TTL bar.');
          }}
          disabled={running}
        >
          <Clock className="size-3.5" />
          Wait 60 s
        </SceneButton>
        <SceneButton
          onClick={() => {
            setTtl(t => (t === 300 ? 60 : 300));
            setStatus(
              'TTL changed in the zone. It only applies to answers cached from now on — copies already cached keep their old TTL.',
            );
          }}
          active={ttl === 60}
          disabled={running}
        >
          <Timer className="size-3.5" />
          TTL {ttl} s
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPath(null);
            setCache(null);
            setNow(0);
            setAuthIp(OLD_IP);
            setTtl(300);
            setLastAnswer(null);
            setStatus('Reset: empty cache, original record.');
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {running && (
            <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
              {hopIndex + 1}/{path.length}
            </span>
          )}
          {hop ? hop.text : status}
        </p>
      </SceneControls>
    </>
  );
}
