'use client';

import { Play, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

export type QueryVariant = {
  /** Tab label, e.g. "Naive loop" */
  name: string;
  /** The application code shown above the query log */
  code: string;
  /** Queries fired, in order. Repeated shapes make the N+1 visible. */
  queries: string[];
  /** Verdict shown when the run completes */
  note: string;
  tone: 'good' | 'bad';
};

type Props = {
  title: string;
  variants: QueryVariant[];
};

export function QueryCounter({ title, variants }: Props) {
  const [variantIdx, setVariantIdx] = useState(0);
  const [fired, setFired] = useState(0);
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const variant = variants[variantIdx];
  const done = fired >= variant.queries.length;

  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(() => {
      setFired(f => {
        if (f >= variant.queries.length) {
          setRunning(false);
          return f;
        }
        return f + 1;
      });
    }, 220);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [running, variant.queries.length]);

  const switchVariant = (i: number) => {
    if (timer.current) clearInterval(timer.current);
    setRunning(false);
    setVariantIdx(i);
    setFired(0);
  };

  return (
    <figure className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          {title}
        </span>
        <span
          className={cn(
            'font-mono text-xs font-bold tabular-nums',
            done && (variant.tone === 'bad' ? 'text-destructive' : 'text-accent'),
            !done && 'text-muted-foreground',
          )}
        >
          {fired} {fired === 1 ? 'query' : 'queries'}
        </span>
      </figcaption>

      {/* Variant tabs */}
      <div className="flex gap-2 border-b border-border px-5 py-3">
        {variants.map((v, i) => (
          <button
            key={v.name}
            type="button"
            onClick={() => switchVariant(i)}
            className={cn(
              'cursor-pointer rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
              variantIdx === i
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {v.name}
          </button>
        ))}
      </div>

      {/* Code */}
      <pre className="overflow-x-auto border-b border-border bg-muted/40 px-5 py-4 font-mono text-xs leading-relaxed text-secondary-foreground">
        {variant.code}
      </pre>

      {/* Query log */}
      <div className="max-h-64 min-h-[120px] overflow-y-auto px-5 py-3">
        <ol className="space-y-1">
          <AnimatePresence initial={false}>
            {variant.queries.slice(0, fired).map((q, i) => (
              <motion.li
                key={`${variantIdx}-${i}`}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.15 }}
                className="font-mono text-xs leading-relaxed"
              >
                <span className="text-muted-foreground select-none tabular-nums">
                  {String(i + 1).padStart(3, ' ')}·{' '}
                </span>
                <span
                  className={cn(
                    i > 0 && variant.tone === 'bad'
                      ? 'text-destructive/90'
                      : 'text-secondary-foreground',
                  )}
                >
                  {q}
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
        {fired === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Run it and watch the SQL log.
          </p>
        )}
      </div>

      {/* Verdict */}
      <div className="min-h-[56px] border-t border-border bg-muted/40 px-5 py-3.5">
        <AnimatePresence mode="wait">
          {done && (
            <motion.p
              key={variantIdx}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={cn(
                'text-sm leading-relaxed',
                variant.tone === 'bad' ? 'text-destructive' : 'text-accent',
              )}
              aria-live="polite"
            >
              {variant.note}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setFired(0);
          }}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Reset"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (done) setFired(0);
            setRunning(true);
          }}
          disabled={running}
          className="ml-auto flex h-9 cursor-pointer items-center gap-2 rounded-md bg-accent px-4 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          <Play className="size-3.5" />
          Run request
        </button>
      </div>
    </figure>
  );
}
