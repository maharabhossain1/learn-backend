'use client';

/**
 * Light shell for 3D lesson scenes — imports no three.js.
 *
 * `lazyScene(loader, meta)` returns a component for lesson pages. The heavy
 * scene module (three, r3f, drei) is only downloaded once the frame scrolls
 * near the viewport, and the render loop pauses whenever it is offscreen.
 *
 *   // components/features/learn/three/osi/index.tsx
 *   'use client';
 *   export const OsiScene3D = lazyScene(() => import('@/components/features/learn/three/osi/canvas'), {
 *     title: 'Encapsulation in 3D',
 *     caption: 'Each layer wraps the one above it…',
 *   });
 *
 * The loaded module's default export renders `<SceneCanvas>` (see scene-canvas.tsx)
 * plus any DOM controls, and reads `useSceneEnv()` for inView / reducedMotion.
 */

import { Box } from 'lucide-react';
import {
  Component,
  type ComponentType,
  createContext,
  type ErrorInfo,
  lazy,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { cn } from '@/lib/utils';

export type SceneEnv = { inView: boolean; reducedMotion: boolean };

const SceneEnvContext = createContext<SceneEnv>({ inView: true, reducedMotion: false });

/** inView (pause animation when false) and the user's reduced-motion preference. */
export function useSceneEnv(): SceneEnv {
  return useContext(SceneEnvContext);
}

export type SceneMeta = {
  /** Short heading shown above the canvas */
  title: string;
  /** One or two sentences under the canvas: what to look at / what to try */
  caption?: string;
  /** Canvas height in px (default 380). Controls rendered by the scene sit below it. */
  height?: number;
};

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

const noopSubscribe = () => () => {};

class SceneErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[scene3d]', error, info.componentStack);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Placeholder({ height, label }: { height: number; label: string }) {
  return (
    <div
      className="flex items-center justify-center bg-panel/60 font-mono text-xs text-muted-foreground"
      style={{ height }}
    >
      {label}
    </div>
  );
}

function SceneFrame({
  title,
  caption,
  height = 380,
  children,
}: SceneMeta & { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const [inView, setInView] = useState(false);
  const reducedMotion = useReducedMotion();
  const webgl = useSyncExternalStore(noopSubscribe, hasWebGL, () => true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting) setSeen(true);
      },
      { rootMargin: '200px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const fallback = (
    <Placeholder
      height={height}
      label="3D view unavailable here (WebGL is off) — the text covers everything."
    />
  );

  return (
    <figure
      ref={ref}
      className="not-prose my-8 overflow-hidden rounded-xl border border-border bg-card"
    >
      <figcaption className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <span className="flex items-center gap-2 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          <Box className="size-3.5 text-accent" aria-hidden />
          {title}
        </span>
        <span className="hidden font-mono text-[10px] text-text-muted sm:inline">
          drag to orbit
        </span>
      </figcaption>
      <SceneEnvContext value={{ inView, reducedMotion }}>
        {!webgl ? (
          fallback
        ) : seen ? (
          <SceneErrorBoundary fallback={fallback}>
            <Suspense fallback={<Placeholder height={height} label="Loading 3D…" />}>
              <div style={{ ['--scene-h' as string]: `${height}px` }}>{children}</div>
            </Suspense>
          </SceneErrorBoundary>
        ) : (
          <Placeholder height={height} label="3D scene" />
        )}
      </SceneEnvContext>
      {caption && (
        <p
          className={cn(
            'border-t border-border px-4 py-3 text-sm leading-relaxed text-muted-foreground',
          )}
        >
          {caption}
        </p>
      )}
    </figure>
  );
}

/** Wrap a lazily-loaded 3D scene module into a lesson-ready component. */
export function lazyScene<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
  meta: SceneMeta,
): ComponentType<P> {
  const Lazy = lazy(loader);
  function Scene3D(props: P) {
    return (
      <SceneFrame {...meta}>
        <Lazy {...props} />
      </SceneFrame>
    );
  }
  return Scene3D;
}
