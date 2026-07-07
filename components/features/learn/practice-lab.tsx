'use client';

import { Eye, Lightbulb } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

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
          <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed text-secondary-foreground">
            {exercise.setup}
          </pre>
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
                ? 'border-accent/50 text-accent'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Eye className="size-3.5" />
            {showSolution ? 'Hide solution' : 'Reveal solution'}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {showHint && !showSolution && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3 overflow-hidden text-sm leading-relaxed text-muted-foreground italic"
            >
              {exercise.hint}
            </motion.p>
          )}
          {showSolution && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <pre className="mt-3 overflow-x-auto rounded-md border border-accent/30 bg-accent/5 px-4 py-3 font-mono text-xs leading-relaxed text-secondary-foreground">
                {exercise.solution}
              </pre>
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
  return (
    <section className="mt-14 overflow-hidden rounded-xl border border-accent/30">
      <div className="border-b border-border bg-accent/5 px-5 py-4 sm:px-6">
        <h2 className="font-mono text-sm font-semibold tracking-widest text-accent uppercase">
          Practice lab — {title}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {intro ??
            'Solve each one yourself first — in a real psql shell if you can. Reach for the hint before the solution.'}
        </p>
      </div>
      <ol>
        {exercises.map((ex, i) => (
          <ExerciseCard key={ex.prompt} exercise={ex} index={i} />
        ))}
      </ol>
    </section>
  );
}
