'use client';

import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { isPassed, PASS_RATIO, recordQuizResult } from '@/lib/progress';
import { recordQuizAnswer } from '@/lib/review';
import { cn } from '@/lib/utils';

export type QuizQuestion = {
  question: string;
  options: string[];
  answer: number;
  explanation: string;
};

export function Quiz({ questions }: { questions: QuizQuestion[] }) {
  const pathname = usePathname();
  const [current, setCurrent] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  const q = questions[current];
  const answered = picked !== null;
  const correct = picked === q.answer;

  const next = () => {
    if (current + 1 >= questions.length) {
      // `score` is already final — it was incremented when the answer was picked
      recordQuizResult(pathname, score, questions.length);
      setDone(true);
    } else {
      setCurrent(c => c + 1);
      setPicked(null);
    }
  };

  const reset = () => {
    setCurrent(0);
    setPicked(null);
    setScore(0);
    setDone(false);
  };

  if (done) {
    const perfect = score === questions.length;
    const passed = isPassed({ score, total: questions.length });
    return (
      <section className="mt-14 rounded-xl border border-border bg-card p-8 text-center">
        <p className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Check yourself — result
        </p>
        <p className="mt-4 font-mono text-5xl font-bold">
          <span className={perfect ? 'text-success' : 'text-foreground'}>{score}</span>
          <span className="text-muted-foreground">/{questions.length}</span>
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          {perfect
            ? 'Perfect. You actually understand this — move on.'
            : passed
              ? 'Solid. Re-read the sections you missed, then retry for a perfect run.'
              : 'Worth another pass through the lesson before moving on.'}
        </p>
        <p
          className={cn(
            'mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px]',
            passed
              ? 'border-success/50 bg-success/10 text-success'
              : 'border-border text-muted-foreground',
          )}
        >
          {passed ? (
            <>
              <CheckCircle2 className="size-3.5" aria-hidden />
              Lesson marked complete
            </>
          ) : (
            <>Score {Math.round(PASS_RATIO * 100)}%+ to mark this lesson complete</>
          )}
        </p>
        <p className="mt-4 text-xs text-muted-foreground">
          These questions are now in your{' '}
          <Link href="/learn/review" className="text-accent hover:underline">
            review queue
          </Link>{' '}
          — they come back just before you&apos;d forget them.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-4 py-2 font-mono text-xs font-semibold text-secondary-foreground transition-colors hover:border-accent/50 hover:text-accent"
        >
          <RotateCcw className="size-3.5" />
          Retry quiz
        </button>
      </section>
    );
  }

  return (
    <section className="mt-14 rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Check yourself
        </span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {current + 1}/{questions.length}
        </span>
      </div>

      <div className="p-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={current}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <p className="mb-5 text-[15px] leading-relaxed font-medium">{q.question}</p>
            <div className="space-y-2">
              {q.options.map((option, i) => {
                const isPicked = picked === i;
                const isAnswer = i === q.answer;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={answered}
                    onClick={() => {
                      setPicked(i);
                      if (i === q.answer) setScore(s => s + 1);
                      recordQuizAnswer(pathname, q, i === q.answer);
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-all',
                      !answered &&
                        'cursor-pointer border-border hover:border-accent/50 hover:bg-muted/50',
                      answered && isAnswer && 'border-success bg-success/10 text-success',
                      answered && isPicked && !isAnswer && 'border-danger bg-danger/10 text-danger',
                      answered && !isPicked && !isAnswer && 'border-border opacity-50',
                    )}
                  >
                    <span className="font-mono text-xs text-muted-foreground">
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1">{option}</span>
                    {answered && isAnswer && (
                      <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                    )}
                    {answered && isPicked && !isAnswer && (
                      <XCircle className="size-4 shrink-0" aria-hidden />
                    )}
                  </button>
                );
              })}
            </div>

            {answered && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="mt-4"
              >
                <p
                  className={cn(
                    'rounded-lg border px-4 py-3 text-sm leading-relaxed',
                    correct
                      ? 'border-success/40 bg-success/5 text-secondary-foreground'
                      : 'border-danger/40 bg-danger/5 text-secondary-foreground',
                  )}
                  aria-live="polite"
                >
                  <strong className={correct ? 'text-success' : 'text-danger'}>
                    {correct ? 'Correct. ' : 'Not quite. '}
                  </strong>
                  {q.explanation}
                </p>
                <button
                  type="button"
                  onClick={next}
                  className="mt-4 cursor-pointer rounded-md bg-accent px-5 py-2 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90"
                >
                  {current + 1 >= questions.length ? 'See result' : 'Next question'}
                </button>
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
