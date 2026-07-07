'use client';

import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

export type TxnStep = {
  session: 'A' | 'B';
  sql: string;
  result?: string;
  note: string;
  tone?: 'default' | 'accent' | 'warn';
};

type Props = {
  title: string;
  sessionA: string;
  sessionB: string;
  /** One line describing the starting table state, e.g. "accounts: id=1 balance=100" */
  initialState: string;
  steps: TxnStep[];
};

const toneText: Record<NonNullable<TxnStep['tone']>, string> = {
  default: 'text-foreground',
  accent: 'text-accent',
  warn: 'text-destructive',
};

export function TxnLab({ title, sessionA, sessionB, initialState, steps }: Props) {
  // current = number of executed steps; steps[current - 1] is the latest
  const [current, setCurrent] = useState(0);
  const active = current > 0 ? steps[current - 1] : null;

  const sessions: Array<{ key: 'A' | 'B'; label: string }> = [
    { key: 'A', label: sessionA },
    { key: 'B', label: sessionB },
  ];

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

      <div className="border-b border-border bg-muted/40 px-5 py-2.5 font-mono text-xs text-muted-foreground">
        {initialState}
      </div>

      {/* Two terminals */}
      <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {sessions.map(({ key, label }) => (
          <div key={key} className="min-h-[180px]">
            <div className="border-b border-border/60 bg-muted/60 px-4 py-2 font-mono text-xs font-semibold">
              {label}
            </div>
            <ol className="space-y-1.5 p-4">
              <AnimatePresence initial={false}>
                {steps.slice(0, current).map((step, i) => {
                  if (step.session !== key) return null;
                  const isActive = i === current - 1;
                  return (
                    <motion.li
                      key={`${i}-${step.sql}`}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, ease: 'easeOut' }}
                      className={cn(
                        'rounded-md px-2 py-1 font-mono text-xs leading-relaxed transition-colors',
                        isActive && 'bg-accent/10',
                      )}
                    >
                      <span className={cn(toneText[step.tone ?? 'default'])}>
                        <span className="text-muted-foreground select-none">=# </span>
                        {step.sql}
                      </span>
                      {step.result && (
                        <span className="block pl-5 text-muted-foreground">{step.result}</span>
                      )}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ol>
          </div>
        ))}
      </div>

      {/* Commentary */}
      <div className="min-h-[72px] border-t border-border bg-muted/40 px-5 py-4">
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
            {active
              ? active.note
              : 'Two psql sessions race against the same rows. Step through and predict each result before revealing it.'}
          </motion.p>
        </AnimatePresence>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={() => setCurrent(0)}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Reset"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setCurrent(c => Math.max(0, c - 1))}
          disabled={current === 0}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-40"
          aria-label="Previous step"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setCurrent(c => Math.min(steps.length, c + 1))}
          disabled={current >= steps.length}
          className="ml-auto flex h-9 cursor-pointer items-center gap-2 rounded-md bg-accent px-4 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          Next statement
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </figure>
  );
}
