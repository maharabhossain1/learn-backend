'use client';

import { ChevronLeft, ChevronRight, Play, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

export type SequenceStep = {
  from: 'left' | 'right';
  label: string;
  detail: string;
  /**
   * default — plain, unremarkable step.
   * accent (or unset) — the critical-path step; colored by direction (see
   *   resolveTone) so a request leg and its response leg read as visually
   *   distinct, not one flat blue diagram.
   * warn — worth noticing, not necessarily bad (amber).
   * danger — an actual failure/crash/error event (red).
   * aside — a parenthetical, not part of the critical path (dashed, no fill).
   */
  tone?: 'default' | 'accent' | 'warn' | 'danger' | 'aside';
};

type Props = {
  title: string;
  leftActor: string;
  rightActor: string;
  steps: SequenceStep[];
  autoPlayMs?: number;
};

type ResolvedTone = 'default' | 'left' | 'right' | 'warn' | 'danger' | 'aside';

/**
 * 'accent'/unset resolves by direction (left = request, right = response) so
 * request/response legs get distinct colors automatically, without every
 * lesson page having to hand-tag each step.
 */
function resolveTone(step: SequenceStep): ResolvedTone {
  if (
    step.tone === 'default' ||
    step.tone === 'warn' ||
    step.tone === 'danger' ||
    step.tone === 'aside'
  ) {
    return step.tone;
  }
  return step.from === 'left' ? 'left' : 'right';
}

const toneStyles: Record<
  ResolvedTone,
  { chip: string; line: string; arrow: string; glow: string }
> = {
  default: {
    chip: 'border-secondary bg-secondary/40 text-foreground',
    line: 'bg-muted-foreground',
    arrow: 'text-muted-foreground',
    glow: '',
  },
  left: {
    chip: 'border-accent/60 bg-accent/10 text-accent',
    line: 'bg-accent',
    arrow: 'text-accent',
    glow: 'shadow-[0_0_16px_-4px] shadow-accent/40',
  },
  right: {
    chip: 'border-flow-active/60 bg-flow-active/10 text-flow-active',
    line: 'bg-flow-active',
    arrow: 'text-flow-active',
    glow: 'shadow-[0_0_16px_-4px] shadow-flow-active/40',
  },
  warn: {
    chip: 'border-warning/60 bg-warning/10 text-warning',
    line: 'bg-warning',
    arrow: 'text-warning',
    glow: 'shadow-[0_0_16px_-4px] shadow-warning/40',
  },
  danger: {
    chip: 'border-danger/60 bg-danger/10 text-danger',
    line: 'bg-danger',
    arrow: 'text-danger',
    glow: 'shadow-[0_0_16px_-4px] shadow-danger/40',
  },
  aside: {
    chip: 'border-dashed border-border bg-transparent text-muted-foreground',
    line: 'bg-border',
    arrow: 'text-muted-foreground',
    glow: '',
  },
};

export function SequencePlayer({ title, leftActor, rightActor, steps, autoPlayMs = 1400 }: Props) {
  // current = number of revealed steps; steps[current - 1] is the active one
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => {
      setCurrent(c => {
        if (c >= steps.length) {
          stop();
          return c;
        }
        return c + 1;
      });
    }, autoPlayMs);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing, steps.length, autoPlayMs, stop]);

  const active = current > 0 ? steps[current - 1] : null;

  return (
    <figure className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          {title}
        </span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {current}/{steps.length}
        </span>
      </figcaption>

      <div className="px-5 pt-5 sm:px-8">
        {/* Actors */}
        <div className="mb-2 flex justify-between">
          {[leftActor, rightActor].map(actor => (
            <div
              key={actor}
              className="rounded-lg border border-border bg-muted px-4 py-2 font-mono text-xs font-semibold"
            >
              {actor}
            </div>
          ))}
        </div>

        {/* Lifelines + messages */}
        <div className="relative min-h-[60px] py-3">
          <div className="absolute inset-y-0 left-10 w-px bg-border" aria-hidden />
          <div className="absolute inset-y-0 right-10 w-px bg-border" aria-hidden />
          <ol className="relative space-y-3">
            <AnimatePresence initial={false}>
              {steps.slice(0, current).map((step, i) => {
                const isActive = i === current - 1;
                const fromLeft = step.from === 'left';
                const style = toneStyles[resolveTone(step)];
                return (
                  <motion.li
                    key={`${i}-${step.label}`}
                    initial={{ opacity: 0, x: fromLeft ? -24 : 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, ease: 'easeOut' }}
                    className="relative mx-10 flex items-center"
                  >
                    <div
                      className={cn(
                        'flex w-full items-center gap-2',
                        fromLeft ? 'flex-row' : 'flex-row-reverse',
                      )}
                    >
                      <div
                        className={cn(
                          'h-px flex-1 transition-colors',
                          isActive ? style.line : 'bg-border',
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          'rounded-md border px-3 py-1.5 font-mono text-xs whitespace-nowrap transition-all',
                          style.chip,
                          isActive && style.glow,
                        )}
                      >
                        {step.label}
                      </span>
                      <div
                        className={cn(
                          'h-px flex-1 transition-colors',
                          isActive ? style.line : 'bg-border',
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          'text-xs transition-colors',
                          isActive ? style.arrow : 'text-muted-foreground',
                          fromLeft ? '' : 'rotate-180',
                        )}
                        aria-hidden
                      >
                        ▶
                      </span>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ol>
          {current === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Press play — or step through packet by packet.
            </p>
          )}
        </div>
      </div>

      {/* Detail panel */}
      <div className="min-h-[72px] border-t border-border bg-muted/40 px-5 py-4 sm:px-8">
        <AnimatePresence mode="wait">
          <motion.p
            key={current}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="text-sm leading-relaxed text-secondary-foreground"
            aria-live="polite"
          >
            {active ? active.detail : 'Each arrow is one packet crossing the network.'}
          </motion.p>
        </AnimatePresence>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2 border-t border-border px-5 py-3 sm:px-8">
        <button
          type="button"
          onClick={() => {
            stop();
            setCurrent(0);
          }}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Reset"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            stop();
            setCurrent(c => Math.max(0, c - 1));
          }}
          disabled={current === 0}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-40"
          aria-label="Previous step"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            stop();
            setCurrent(c => Math.min(steps.length, c + 1));
          }}
          disabled={current >= steps.length}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-40"
          aria-label="Next step"
        >
          <ChevronRight className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (playing) {
              stop();
            } else {
              if (current >= steps.length) setCurrent(0);
              setPlaying(true);
            }
          }}
          className="ml-auto flex h-9 cursor-pointer items-center gap-2 rounded-md bg-accent px-4 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90"
        >
          <Play className="size-3.5" />
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
    </figure>
  );
}
