'use client';

import { Check, Eye, Lightbulb } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import type { Language } from 'prism-react-renderer';
import { useState, useSyncExternalStore } from 'react';

import { CodeBlock } from '@/components/features/learn/code-block';
import {
  getProgressServerSnapshot,
  getProgressSnapshot,
  subscribeProgress,
  toggleLabDone,
} from '@/lib/progress';
import { cn } from '@/lib/utils';

export type Exercise = {
  /** The task, e.g. "Write a query returning each customer's total spend, highest first." */
  prompt: string;
  /** Optional schema / given code the exercise works against */
  setup?: string;
  hint: string;
  /** The full solution (SQL / Python / config) */
  solution: string;
  /** Why the solution works and what mistakes people make */
  explanation: string;
  /** Language for setup/solution code blocks — defaults to sql */
  language?: Language;
};

type Props = {
  title: string;
  intro?: string;
  exercises: Exercise[];
};

function ExerciseCard({ exercise, index }: { exercise: Exercise; index: number }) {
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  return (
    <li className="border-b border-border last:border-0">
      <div className="px-5 py-5 sm:px-6">
        <p className="text-sm leading-relaxed text-foreground">
          <span className="mr-2 font-mono text-xs font-bold text-accent tabular-nums">
            {String(index + 1).padStart(2, '0')}
          </span>
          {exercise.prompt}
        </p>

        {exercise.setup && (
          <CodeBlock
            className="mt-3"
            code={exercise.setup}
            language={exercise.language ?? ('sql' as Language)}
          />
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setShowHint(v => !v)}
            className={cn(
              'flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
              showHint
                ? 'border-accent/50 text-accent'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Lightbulb className="size-3.5" />
            Hint
          </button>
          <button
            type="button"
            onClick={() => setShowSolution(v => !v)}
            className={cn(
              'flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
              showSolution
                ? 'border-warning/50 text-warning'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Eye className="size-3.5" />
            {showSolution ? 'Hide solution' : 'Reveal solution'}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {showHint && !showSolution && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3 overflow-hidden"
            >
              <p className="rounded-r-md border-l-2 border-banner-info-border bg-banner-info-bg px-4 py-2.5 text-sm leading-relaxed text-banner-info-fg">
                {exercise.hint}
              </p>
            </motion.div>
          )}
          {showSolution && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <CodeBlock
                className="mt-3"
                code={exercise.solution}
                language={exercise.language ?? ('sql' as Language)}
              />
              <p className="mt-3 text-sm leading-relaxed text-secondary-foreground">
                {exercise.explanation}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </li>
  );
}

export function PracticeLab({ title, intro, exercises }: Props) {
  const pathname = usePathname();
  const progress = useSyncExternalStore(
    subscribeProgress,
    getProgressSnapshot,
    getProgressServerSnapshot,
  );
  const labKey = `${pathname}#${title}`;
  const done = progress.labsDone.has(labKey);

  return (
    <section className="mt-14 overflow-hidden rounded-xl border border-accent/30">
      <div className="flex items-start justify-between gap-4 border-b border-border bg-accent/5 px-5 py-4 sm:px-6">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-widest text-accent uppercase">
            Practice lab — {title}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {intro ??
              'Solve each one yourself first — in a real psql shell if you can. Reach for the hint before the solution.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => toggleLabDone(labKey)}
          className={cn(
            'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs whitespace-nowrap transition-colors',
            done
              ? 'border-accent/50 bg-accent/10 text-accent'
              : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          <Check className="size-3.5" />
          {done ? 'Marked done' : 'Mark as done'}
        </button>
      </div>
      <ol>
        {exercises.map((ex, i) => (
          <ExerciseCard key={ex.prompt} exercise={ex} index={i} />
        ))}
      </ol>
    </section>
  );
}
