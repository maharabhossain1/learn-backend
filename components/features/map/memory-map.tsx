'use client';

import { ArrowLeft, Brain, Sprout } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Component, type ReactNode, useState, useSyncExternalStore } from 'react';

import { buildMap, type MapTrack, STATUS_LABEL } from '@/components/features/map/map-model';
import { curriculum } from '@/config/curriculum';
import { nextLesson, useProgress } from '@/lib/curriculum-progress';
import { dueCards, memoryByLesson, useReview } from '@/lib/review';
import { cn } from '@/lib/utils';

const MemoryScene = dynamic(() => import('@/components/features/map/memory-scene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center font-mono text-xs text-muted-foreground">
      Loading memory map…
    </div>
  ),
});

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 60;

const LEGEND = [
  { label: 'Not started', className: 'bg-text-disabled' },
  { label: 'Visited', className: 'bg-accent' },
  {
    label: 'Learned · brightness = recall %',
    className: 'bg-success shadow-[0_0_8px_var(--success)]',
  },
  { label: 'Due for review', className: 'bg-warning animate-pulse motion-reduce:animate-none' },
];

// ── environment probes (stable snapshots for useSyncExternalStore) ──────────

let webglSupported: boolean | null = null;
function detectWebgl(): boolean {
  if (webglSupported === null) {
    try {
      const canvas = document.createElement('canvas');
      webglSupported = !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
      webglSupported = false;
    }
  }
  return webglSupported;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

const noopSubscribe = () => () => {};

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// ── text alternative to the canvas ───────────────────────────────────────────

function LessonList({ tracks }: { tracks: MapTrack[] }) {
  return (
    <div className="space-y-6">
      {tracks.map(t => (
        <section key={t.track.slug}>
          <h2 className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            {t.track.title}
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {t.nodes.map(n => (
              <li key={n.href}>
                <Link href={n.href} className="hover:text-accent">
                  {n.title}
                </Link>
                <span className="ml-2 font-mono text-xs text-muted-foreground">
                  {STATUS_LABEL[n.status]}
                  {n.cards > 0 && ` · ${Math.round(n.strength * 100)}% recall`}
                  {n.due > 0 && ` · ${n.due} due`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function MemoryMap() {
  const router = useRouter();
  const progress = useProgress();
  const review = useReview();
  const [days, setDays] = useState(0);
  const [now] = useState(() => Date.now());

  const webgl = useSyncExternalStore(noopSubscribe, detectWebgl, () => true);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );

  const at = new Date(now + days * DAY_MS);
  const memory = memoryByLesson(review, at);
  const tracks = buildMap(progress, memory);

  const allNodes = tracks.flatMap(t => t.nodes);
  const learned = allNodes.filter(n => n.status === 'learned' || n.status === 'due').length;
  const totalCards = Object.keys(review.cards).length;
  const dueNow = dueCards(review, new Date(now)).length;
  const withCards = Object.values(memory);
  const avgStrength =
    withCards.length > 0 ? withCards.reduce((sum, m) => sum + m.strength, 0) / withCards.length : 0;
  const start = nextLesson(curriculum, progress);

  const list = <LessonList tracks={tracks} />;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      <header className="z-10 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Home
        </Link>
        <h1 className="flex items-center gap-2 font-mono text-sm font-semibold">
          <Brain className="size-4 text-accent" aria-hidden />
          Memory map
        </h1>
        <Link
          href="/learn/review"
          className={cn(
            'ml-auto inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
            dueNow > 0
              ? 'border-warning/50 bg-warning/10 text-warning hover:bg-warning/20'
              : 'border-border text-muted-foreground hover:border-accent/40 hover:text-accent',
          )}
        >
          Review · {dueNow} due
        </Link>
      </header>

      <main className="relative min-h-0 flex-1">
        {webgl ? (
          <SceneBoundary fallback={<div className="h-full overflow-y-auto px-6 py-8">{list}</div>}>
            <div className="absolute inset-0" aria-hidden>
              <MemoryScene
                tracks={tracks}
                reducedMotion={reducedMotion}
                onSelect={href => router.push(href)}
              />
            </div>
            <div className="sr-only">{list}</div>
          </SceneBoundary>
        ) : (
          <div className="h-full overflow-y-auto px-6 py-8">
            <p className="mb-6 text-sm text-muted-foreground">
              3D view needs WebGL, which this browser doesn&apos;t support. Here is the same map as
              a list.
            </p>
            {list}
          </div>
        )}

        {totalCards === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="pointer-events-auto max-w-sm rounded-xl border border-border bg-card/95 p-6 text-center shadow-2xl backdrop-blur">
              <Sprout className="mx-auto size-6 text-success" aria-hidden />
              <p className="mt-3 font-semibold">No memories yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Answer a lesson quiz to plant your first memories. Each question becomes a card that
                glows here and fades as you forget it.
              </p>
              {start && (
                <Link
                  href={start.href}
                  className="mt-4 inline-block rounded-md bg-accent px-4 py-2 font-mono text-xs font-semibold text-accent-foreground hover:opacity-90"
                >
                  Start: {start.lesson.title}
                </Link>
              )}
            </div>
          </div>
        )}

        {/* bottom panel: time travel + stats + legend */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4">
          <div className="pointer-events-auto mx-auto flex max-w-4xl flex-col gap-3 rounded-xl border border-border bg-card/90 p-4 backdrop-blur md:flex-row md:items-end md:gap-6">
            <div className="flex-1">
              <label
                htmlFor="time-travel"
                className="flex items-baseline justify-between font-mono text-xs text-muted-foreground"
              >
                <span className="tracking-widest uppercase">Time travel</span>
                <span className="text-foreground tabular-nums">
                  {days === 0 ? 'Today' : `+${days}d`}
                </span>
              </label>
              <input
                id="time-travel"
                type="range"
                min={0}
                max={MAX_DAYS}
                step={1}
                value={days}
                onChange={e => setDays(Number(e.target.value))}
                className="mt-2 w-full cursor-pointer accent-[var(--accent)]"
                aria-valuetext={days === 0 ? 'Today' : `${days} days from now`}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Drag forward to see the forgetting curve: without review, recall decays — each
                review flattens the curve and pushes the next one further out.
              </p>
            </div>
            <dl className="grid grid-cols-4 gap-4 font-mono text-xs md:w-80">
              {[
                ['Learned', learned],
                ['Cards', totalCards],
                ['Due now', dueNow],
                ['Recall', `${Math.round(avgStrength * 100)}%`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[10px] tracking-widest text-muted-foreground uppercase">
                    {label}
                  </dt>
                  <dd className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <ul className="pointer-events-auto mx-auto mt-2 flex max-w-4xl flex-wrap gap-x-5 gap-y-1 px-1 font-mono text-[11px] text-muted-foreground">
            {LEGEND.map(item => (
              <li key={item.label} className="flex items-center gap-1.5">
                <span className={cn('size-2 rounded-full', item.className)} aria-hidden />
                {item.label}
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
