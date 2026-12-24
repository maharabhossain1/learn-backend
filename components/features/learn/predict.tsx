'use client';

/**
 * Predict-first checkpoint: the learner commits to a guess *before* the
 * explanation or interactive, then sees the answer. Wrong guesses still prime
 * learning (pretesting effect); committing beats passively watching (PRIMM).
 *
 * Wrap an interactive to hold it behind the prediction (skippable):
 *   <Predict question="…" options={[…]} answer={1} explanation="…">
 *     <TcpScene3D />
 *   </Predict>
 */

import { CheckCircle2, Lightbulb, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useState } from 'react';

import { cn } from '@/lib/utils';

export function Predict({
  question,
  options,
  answer,
  explanation,
  children,
}: {
  question: string;
  options: string[];
  answer: number;
  /** Shown after committing — explain the *why*, and what to watch for next */
  explanation: string;
  children?: ReactNode;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(false);
  const committed = picked !== null;
  const correct = picked === answer;
  const unlocked = committed || skipped;

  return (
    <div className="my-8">
      <section className="rounded-xl border border-accent/30 bg-accent/[0.04] p-5">
        <p className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-widest text-accent uppercase">
          <Lightbulb className="size-3.5" aria-hidden />
          Predict first
        </p>
        <p className="mt-2 text-[15px] leading-relaxed font-medium">{question}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {options.map((option, i) => {
            const isAnswer = i === answer;
            const isPicked = picked === i;
            return (
              <button
                key={option}
                type="button"
                disabled={committed}
                onClick={() => setPicked(i)}
                className={cn(
                  'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-all',
                  !committed && 'cursor-pointer border-border bg-card hover:border-accent/50',
                  committed && isAnswer && 'border-success bg-success/10 text-success',
                  committed && isPicked && !isAnswer && 'border-danger bg-danger/10 text-danger',
                  committed && !isPicked && !isAnswer && 'border-border opacity-50',
                )}
              >
                <span className="mt-px font-mono text-xs text-muted-foreground">
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1">{option}</span>
                {committed && isAnswer && <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
                {committed && isPicked && !isAnswer && (
                  <XCircle className="size-4 shrink-0" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
        {committed && (
          <motion.p
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            aria-live="polite"
            className="mt-4 text-sm leading-relaxed text-secondary-foreground"
          >
            <strong className={correct ? 'text-success' : 'text-warning'}>
              {correct ? 'Good call. ' : 'Interesting guess — '}
            </strong>
            {explanation}
          </motion.p>
        )}
      </section>

      {children && (
        <div className="relative">
          <div
            className={cn(
              'transition-[filter,opacity] duration-300',
              !unlocked && 'pointer-events-none opacity-40 blur-[2px] select-none',
            )}
            aria-hidden={!unlocked}
            inert={!unlocked}
          >
            {children}
          </div>
          {!unlocked && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="rounded-lg border border-border bg-popover/95 px-4 py-3 text-center text-sm shadow-xl">
                Commit to a prediction above to unlock this.
                <button
                  type="button"
                  onClick={() => setSkipped(true)}
                  className="ml-2 cursor-pointer font-mono text-xs text-muted-foreground underline hover:text-foreground"
                >
                  skip
                </button>
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
