'use client';

import { Line, OrbitControls, Stars } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useRef, useState } from 'react';
import { type Mesh, type MeshStandardMaterial, Vector3 } from 'three';

import { type MapNode, type MapTrack, STATUS_LABEL } from '@/components/features/map/map-model';

/** Mirrors the theme tokens in globals.css (WebGL can't read CSS variables). */
const COLORS = {
  untouched: '#4a506b',
  visited: '#7c9eff',
  learned: '#4ade80',
  due: '#fbbf24',
  line: '#383f57',
} as const;

const TRACK_RADIUS = 13;
const RING_RADIUS = 3.4;
const RING_GAP = 2.2;
/** lessons spread over this fraction of the ring, leaving a gap where a section starts */
const ARC = 0.86;

type Vec3 = [number, number, number];

type PlacedNode = MapNode & { position: Vec3 };

type PlacedTrack = {
  key: string;
  title: string;
  centre: Vec3;
  labelY: number;
  nodes: PlacedNode[];
};

function layout(tracks: MapTrack[]): PlacedTrack[] {
  return tracks.map((t, ti) => {
    const angle = (ti / tracks.length) * Math.PI * 2;
    const centre: Vec3 = [Math.cos(angle) * TRACK_RADIUS, 0, Math.sin(angle) * TRACK_RADIUS];
    const offset = ((t.sections - 1) / 2) * RING_GAP;
    const nodes = t.nodes.map(n => {
      const a = (n.lessonIndex / Math.max(n.sectionSize, 1)) * Math.PI * 2 * ARC + ti;
      const y = offset - n.sectionIndex * RING_GAP;
      const position: Vec3 = [
        centre[0] + Math.cos(a) * RING_RADIUS,
        y,
        centre[2] + Math.sin(a) * RING_RADIUS,
      ];
      return { ...n, position };
    });
    return { key: t.track.slug, title: t.track.title, centre, labelY: offset + 2.2, nodes };
  });
}

function nodeLook(n: MapNode) {
  switch (n.status) {
    case 'learned':
      // brightness and size track memory strength; never fully dark once learned
      return {
        color: COLORS.learned,
        size: 0.22 + 0.18 * n.strength,
        glow: 0.4 + 2.6 * n.strength,
      };
    case 'due':
      return { color: COLORS.due, size: 0.3, glow: 1.8 };
    case 'visited':
      return { color: COLORS.visited, size: 0.2, glow: 0.9 };
    default:
      return { color: COLORS.untouched, size: 0.16, glow: 0.15 };
  }
}

function LessonNode({
  node,
  hovered,
  reducedMotion,
  onHover,
  onSelect,
}: {
  node: PlacedNode;
  hovered: boolean;
  reducedMotion: boolean;
  onHover: (node: PlacedNode | null) => void;
  onSelect: (href: string) => void;
}) {
  const mesh = useRef<Mesh>(null);
  const look = nodeLook(node);
  const scale = look.size * (hovered ? 1.6 : 1);

  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const material = m.material as MeshStandardMaterial;
    if (node.status === 'due' && !reducedMotion) {
      const pulse = (Math.sin(clock.elapsedTime * 3) + 1) / 2;
      material.emissiveIntensity = look.glow * (0.6 + 0.8 * pulse);
      m.scale.setScalar(scale * (1 + 0.15 * pulse));
    } else {
      material.emissiveIntensity = look.glow;
      m.scale.setScalar(scale);
    }
  });

  return (
    <mesh
      ref={mesh}
      position={node.position}
      scale={scale}
      onPointerOver={e => {
        e.stopPropagation();
        onHover(node);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = '';
      }}
      onClick={e => {
        e.stopPropagation();
        document.body.style.cursor = '';
        onSelect(node.href);
      }}
    >
      <sphereGeometry args={[1, 24, 24]} />
      <meshStandardMaterial
        color={look.color}
        emissive={look.color}
        emissiveIntensity={look.glow}
        roughness={0.4}
        toneMapped={false}
      />
    </mesh>
  );
}

function TrackCluster({
  track,
  hoveredHref,
  reducedMotion,
  onHover,
  onSelect,
}: {
  track: PlacedTrack;
  hoveredHref: string | null;
  reducedMotion: boolean;
  onHover: (node: PlacedNode | null) => void;
  onSelect: (href: string) => void;
}) {
  // one continuous path through the track's lessons, in curriculum order
  const path = track.nodes.map(n => n.position);

  return (
    <group>
      {path.length > 1 && (
        <Line points={path} color={COLORS.line} lineWidth={1} transparent opacity={0.7} />
      )}
      {track.nodes.map(n => (
        <LessonNode
          key={n.href}
          node={n}
          hovered={hoveredHref === n.href}
          reducedMotion={reducedMotion}
          onHover={onHover}
          onSelect={onSelect}
        />
      ))}
    </group>
  );
}

type Anchor = { key: string; position: Vec3 };

/**
 * Projects 3D anchors to screen space every frame and moves the matching DOM
 * overlay elements directly (no React state per frame). Replaces drei <Html>,
 * whose per-label React roots unmount synchronously and clash with React 19.
 */
function OverlayProjector({
  anchors,
  elements,
}: {
  anchors: Anchor[];
  elements: Map<string, HTMLElement>;
}) {
  const v = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    for (const anchor of anchors) {
      const el = elements.get(anchor.key);
      if (!el) continue;
      v.current.set(...anchor.position).project(camera);
      const behind = v.current.z > 1;
      const x = ((v.current.x + 1) / 2) * size.width;
      const y = ((1 - v.current.y) / 2) * size.height;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      el.style.visibility = behind ? 'hidden' : 'visible';
    }
  });
  return null;
}

export default function MemoryScene({
  tracks,
  reducedMotion,
  onSelect,
}: {
  tracks: MapTrack[];
  reducedMotion: boolean;
  onSelect: (href: string) => void;
}) {
  // ~80 nodes — cheap enough to lay out on every slider change
  const placed = layout(tracks);
  const [hovered, setHovered] = useState<PlacedNode | null>(null);
  // the live hovered node (status/strength change with the slider)
  const hoveredNode = hovered
    ? (placed.flatMap(t => t.nodes).find(n => n.href === hovered.href) ?? null)
    : null;
  // stable registry of overlay elements, mutated by callback refs (not render state)
  const [overlay] = useState(() => new Map<string, HTMLElement>());
  const bind = (key: string) => (el: HTMLElement | null) => {
    if (el) overlay.set(key, el);
    else overlay.delete(key);
  };

  const anchors: Anchor[] = placed.map(t => ({
    key: `track:${t.key}`,
    position: [t.centre[0], t.labelY, t.centre[2]],
  }));
  if (hoveredNode) {
    const [x, y, z] = hoveredNode.position;
    anchors.push({ key: 'tooltip', position: [x, y + 0.6, z] });
  }
  const hoveredLook = hoveredNode ? nodeLook(hoveredNode) : null;

  return (
    <div className="relative h-full w-full">
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 20, 34], fov: 50 }}
        onPointerMissed={() => {
          document.body.style.cursor = '';
        }}
      >
        <color attach="background" args={['#12141c']} />
        <ambientLight intensity={0.35} />
        <pointLight position={[0, 20, 0]} intensity={60} />
        <Stars
          radius={90}
          depth={40}
          count={2500}
          factor={3}
          fade
          speed={reducedMotion ? 0 : 0.5}
        />

        {placed.map(t => (
          <TrackCluster
            key={t.key}
            track={t}
            hoveredHref={hoveredNode?.href ?? null}
            reducedMotion={reducedMotion}
            onHover={setHovered}
            onSelect={onSelect}
          />
        ))}

        <OverlayProjector anchors={anchors} elements={overlay} />

        <OrbitControls
          enableDamping
          dampingFactor={0.08}
          autoRotate={!reducedMotion}
          autoRotateSpeed={0.35}
          minDistance={8}
          maxDistance={70}
        />
        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={1} intensity={0.9} radius={0.7} />
        </EffectComposer>
      </Canvas>

      {/* DOM overlay — positioned by OverlayProjector, never intercepts pointer */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {placed.map(t => (
          <span
            key={t.key}
            ref={bind(`track:${t.key}`)}
            className="absolute top-0 left-0 will-change-transform"
            style={{ visibility: 'hidden' }}
          >
            <span className="block -translate-x-1/2 -translate-y-1/2 font-mono text-xs font-semibold tracking-widest whitespace-nowrap text-muted-foreground uppercase">
              {t.title}
            </span>
          </span>
        ))}
        {hoveredNode && hoveredLook && (
          <div
            ref={bind('tooltip')}
            className="absolute top-0 left-0 z-10 will-change-transform"
            style={{ visibility: 'hidden' }}
          >
            <div className="w-56 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-popover/95 px-3 py-2 text-left shadow-xl">
              <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                {hoveredNode.sectionTitle}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">{hoveredNode.title}</p>
              <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                <span style={{ color: hoveredLook.color }}>{STATUS_LABEL[hoveredNode.status]}</span>
                {hoveredNode.cards > 0 && (
                  <>
                    {' · '}
                    {Math.round(hoveredNode.strength * 100)}% recall
                    {hoveredNode.due > 0 && ` · ${hoveredNode.due} due`}
                  </>
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
