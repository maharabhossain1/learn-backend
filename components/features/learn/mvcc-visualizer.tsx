'use client';

import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

export type Tuple = {
  /** Stable identity across frames, e.g. "v1" */
  id: string;
  /** Rendered row content, e.g. "id=1 balance=100" */
  value: string;
  xmin: number;
  xmax: number | null;
  state: 'live' | 'dead' | 'frozen';
};

export type MvccFrame = {
  label: string;
  description: string;
  tuples: Tuple[];
};

type Props = {
  title: string;
  frames: MvccFrame[];
};

const stateClasses: Record<Tuple['state'], string> = {
  live: 'border-accent/60 bg-accent/10',
  dead: 'border-destructive/40 bg-destructive/5 opacity-60',
  frozen: 'border-border bg-muted/60 opacity-50',
};

const stateLabel: Record<Tuple['state'], string> = {
  live: 'live',
  dead: 'dead',
  frozen: 'reclaimed',
};

export function MvccVisualizer({ title, frames }: Props) {
  const [frame, setFrame] = useState(0);
  const f = frames[frame];

  return (
    <figure className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          {title}
        </span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {frame + 1}/{frames.length}
        </span>
      </figcaption>

      <div className="px-5 py-4">
        <p className="mb-4 font-mono text-xs font-semibold text-accent">{f.label}</p>
        <div className="min-h-[120px] space-y-2" role="list" aria-label="Heap page tuples">
          <AnimatePresence initial={false}>
            {f.tuples.map(t => (
              <motion.div
                key={t.id}
                role="listitem"
                layout
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className={cn(
                  'flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border px-3 py-2 font-mono text-xs',
                  stateClasses[t.state],
                )}
              >
                <span
                  className={cn(
                    'rounded border px-1.5 py-0.5 text-[10px] uppercase',
                    t.state === 'live' && 'border-accent/50 text-accent',
                    t.state === 'dead' && 'border-destructive/50 text-destructive',
                    t.state === 'frozen' && 'border-border text-muted-foreground',
                  )}
                >
                  {stateLabel[t.state]}
                </span>
                <span className="text-foreground">{t.value}</span>
                <span className="ml-auto text-muted-foreground">
                  xmin={t.xmin} xmax={t.xmax ?? '∅'}
                </span>
              </motion.div>
            ))}
          </AnimatePresence>
          {f.tuples.length === 0 && (
            <p className="py-6 text-center font-mono text-xs text-muted-foreground">
              (empty heap page)
            </p>
          )}
        </div>
      </div>

      <div className="min-h-[72px] border-t border-border bg-muted/40 px-5 py-4">
        <AnimatePresence mode="wait">
          <motion.p
            key={frame}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="text-sm leading-relaxed text-secondary-foreground"
            aria-live="polite"
          >
            {f.description}
          </motion.p>
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={() => setFrame(0)}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Reset"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setFrame(v => Math.max(0, v - 1))}
          disabled={frame === 0}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-40"
          aria-label="Previous frame"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setFrame(v => Math.min(frames.length - 1, v + 1))}
          disabled={frame >= frames.length - 1}
          className="ml-auto flex h-9 cursor-pointer items-center gap-2 rounded-md bg-accent px-4 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          Next
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </figure>
  );
}
