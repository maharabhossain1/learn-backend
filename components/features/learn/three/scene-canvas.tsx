'use client';

/**
 * Heavy half of the 3D kit (three / r3f / drei). Import only from a scene
 * module loaded through `lazyScene` — never directly from a lesson page.
 *
 * - `<SceneCanvas>`: Canvas with house lighting, orbit (no zoom/pan, so it never
 *   hijacks page scroll), optional bloom, and a render loop that pauses offscreen.
 * - `<Label3D>`: a DOM label pinned to a point in the scene. It follows its parent
 *   group as it moves. Plain DOM over the canvas — avoids drei <Html>, whose
 *   per-label React roots crash under React 19.
 * - `SCENE_COLORS`: theme tokens mirrored for WebGL (it can't read CSS variables).
 */

import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { type Group, type Object3D, Vector3 } from 'three';

import { useSceneEnv } from '@/components/features/learn/three/scene-frame';
import { cn } from '@/lib/utils';

export const SCENE_COLORS = {
  background: '#171a24',
  panel: '#1e2230',
  border: '#383f57',
  muted: '#6b7189',
  text: '#e4e6ee',
  accent: '#7c9eff',
  success: '#4ade80',
  warning: '#fbbf24',
  danger: '#f87171',
  violet: '#a78bfa',
  cyan: '#22d3ee',
  pink: '#f472b6',
} as const;

// ── Label store ──────────────────────────────────────────────────────

type LabelEntry = {
  anchor: Object3D | null;
  content: ReactNode;
  align: 'center' | 'above' | 'below';
  className?: string;
  hidden: boolean;
};

function createLabelStore() {
  const entries = new Map<string, LabelEntry>();
  const elements = new Map<string, HTMLElement>();
  const listeners = new Set<() => void>();
  // Immutable snapshot for the overlay — a fresh array on every change, so
  // React (and the React Compiler's memoization) sees the update.
  let snapshot: Array<[string, LabelEntry]> = [];
  const notify = () => {
    snapshot = [...entries];
    listeners.forEach(l => l());
  };
  return {
    entries,
    elements,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getSnapshot: () => snapshot,
    set(id: string, entry: LabelEntry) {
      entries.set(id, entry);
      notify();
    },
    remove(id: string) {
      entries.delete(id);
      notify();
    },
  };
}

type LabelStore = ReturnType<typeof createLabelStore>;

const LabelStoreContext = createContext<LabelStore | null>(null);

/**
 * A DOM label pinned to `position` (relative to its parent group).
 * Content can be any JSX and may change freely (e.g. live counters).
 */
export function Label3D({
  position = [0, 0, 0],
  align = 'center',
  className,
  hidden = false,
  children,
}: {
  position?: [number, number, number];
  align?: 'center' | 'above' | 'below';
  className?: string;
  hidden?: boolean;
  children: ReactNode;
}) {
  const store = useContext(LabelStoreContext);
  const id = useId();
  const ref = useRef<Group>(null);

  useLayoutEffect(() => {
    store?.set(id, { anchor: ref.current, content: children, align, className, hidden });
  }, [store, id, children, align, className, hidden]);

  useLayoutEffect(() => () => store?.remove(id), [store, id]);

  return <group ref={ref} position={position} />;
}

function LabelProjector({ store }: { store: LabelStore }) {
  const [v] = useState(() => new Vector3());
  useFrame(({ camera, size }) => {
    for (const [id, entry] of store.entries) {
      const el = store.elements.get(id);
      if (!el || !entry.anchor) continue;
      entry.anchor.getWorldPosition(v);
      v.project(camera);
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      el.style.visibility = entry.hidden || v.z > 1 ? 'hidden' : 'visible';
    }
  });
  return null;
}

const ALIGN = {
  center: '-translate-x-1/2 -translate-y-1/2',
  above: '-translate-x-1/2 -translate-y-full -mt-2',
  below: '-translate-x-1/2 mt-2',
} as const;

function LabelOverlay({ store }: { store: LabelStore }) {
  const labels = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const bind = (id: string) => (el: HTMLElement | null) => {
    if (el) store.elements.set(id, el);
    else store.elements.delete(id);
  };
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {labels.map(([id, entry]) => (
        <div
          key={id}
          ref={bind(id)}
          className="absolute top-0 left-0 will-change-transform"
          style={{ visibility: 'hidden' }}
        >
          <div
            className={cn(
              'w-max font-mono text-[11px] leading-tight whitespace-nowrap text-foreground',
              ALIGN[entry.align],
              entry.className,
            )}
          >
            {entry.content}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Canvas ───────────────────────────────────────────────────────────

export type SceneCanvasProps = {
  children: ReactNode;
  camera?: { position: [number, number, number]; fov?: number };
  /** Point the orbit camera looks at */
  target?: [number, number, number];
  orbit?: boolean;
  /** Slow idle rotation (disabled under reduced motion) */
  autoRotate?: boolean;
  /** Bloom picks up materials with toneMapped={false} and emissive > 1 */
  bloom?: boolean;
  /** Clamp vertical orbit so the scene can't be flipped upside down */
  maxPolarAngle?: number;
};

export function SceneCanvas({
  children,
  camera = { position: [0, 4, 11], fov: 45 },
  target = [0, 0, 0],
  orbit = true,
  autoRotate = false,
  bloom = true,
  maxPolarAngle = Math.PI * 0.55,
}: SceneCanvasProps) {
  const { inView, reducedMotion } = useSceneEnv();
  const [store] = useState(createLabelStore);

  return (
    <LabelStoreContext value={store}>
      <div className="relative w-full" style={{ height: 'var(--scene-h, 380px)' }}>
        <Canvas
          frameloop={inView ? 'always' : 'never'}
          dpr={[1, 2]}
          camera={{ position: camera.position, fov: camera.fov ?? 45 }}
          aria-hidden
        >
          <color attach="background" args={[SCENE_COLORS.background]} />
          <ambientLight intensity={0.55} />
          <directionalLight position={[6, 10, 6]} intensity={1.3} />
          <directionalLight position={[-6, 4, -4]} intensity={0.35} />
          {children}
          <LabelProjector store={store} />
          {orbit && (
            <OrbitControls
              target={target}
              enableZoom={false}
              enablePan={false}
              enableDamping
              dampingFactor={0.08}
              maxPolarAngle={maxPolarAngle}
              autoRotate={autoRotate && !reducedMotion}
              autoRotateSpeed={0.5}
            />
          )}
          {bloom && (
            <EffectComposer>
              <Bloom mipmapBlur luminanceThreshold={1} intensity={0.6} radius={0.6} />
            </EffectComposer>
          )}
        </Canvas>
        <LabelOverlay store={store} />
      </div>
    </LabelStoreContext>
  );
}

/** Small DOM control bar to place under a SceneCanvas. */
export function SceneControls({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border bg-panel/40 px-4 py-3">
      {children}
    </div>
  );
}

export function SceneButton({
  onClick,
  children,
  active = false,
  disabled = false,
}: {
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        active
          ? 'border-accent/60 bg-accent/10 text-accent'
          : 'border-border text-muted-foreground hover:border-accent/40 hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}
