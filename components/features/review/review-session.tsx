'use client';

import { Brain, CheckCircle2, Eye, Orbit, RotateCcw, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';

import { curriculum, flatLessons, lessonPath } from '@/config/curriculum';
import { readyLessons } from '@/lib/curriculum-progress';
import {
  dueCards,
  formatInterval,
  previewDue,
  Rating,
  type ReviewCard,
  reviewCard,
  type ReviewState,
  useReview,
} from '@/lib/review';
import { cn } from '@/lib/utils';

const SESSION_SIZE = 20;

const lessonTitles = new Map(
  flatLessons().map(l => [lessonPath(l.section, l.slug), l.title] as const),
);

/**
 * Order due cards so the same lesson rarely appears twice in a row —
 * interleaving across topics beats blocked practice for retention.
 */
function interleave(cards: ReviewCard[]): string[] {
  const pool = [...cards];
  const out: ReviewCard[] = [];
  while (pool.length > 0) {
    const last = out.at(-1)?.lesson;
    const idx = pool.findIndex(c => c.lesson !== last);
    out.push(...pool.splice(idx === -1 ? 0 : idx, 1));
  }
  return out.map(c => c.id);
}

function shuffled(n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

type Phase = 'recall' | 'choose' | 'graded';

type Tally = { reviewed: number; correct: number; missed: string[] };

function nextDueLabel(state: ReviewState): string | null {
  const upcoming = Object.values(state.cards)
    .map(c => c.card.due)
    .sort((a, b) => a.getTime() - b.getTime())[0];
  return upcoming ? formatInterval(upcoming) : null;
}

function StatPill({ label, value, tone }: { label: string; value: string; tone?: 'warn' }) {
  return (
    <span className="flex items-baseline gap-1.5 rounded-md border border-border bg-card px-3 py-1.5">
      <strong
        className={cn(
          'font-mono text-sm tabular-nums',
          tone === 'warn' ? 'text-warning' : 'text-foreground',
        )}
      >
        {value}
      </strong>
      <span className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
        {label}
      </span>
    </span>
  );
}

export function ReviewSession() {
  const state = useReview();
  const [queue, setQueue] = useState<string[] | null>(null);
  const [requeued, setRequeued] = useState<ReadonlySet<string>>(new Set());
  const [phase, setPhase] = useState<Phase>('recall');
  const [attempt, setAttempt] = useState('');
  const [order, setOrder] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [tally, setTally] = useState<Tally>({ reviewed: 0, correct: 0, missed: [] });

  const total = Object.keys(state.cards).length;
  const due = dueCards(state);

  const start = () => {
    setQueue(interleave(due).slice(0, SESSION_SIZE));
    setRequeued(new Set());
    setTally({ reviewed: 0, correct: 0, missed: [] });
    setPhase('recall');
    setAttempt('');
    setPicked(null);
  };

  // ── Not in a session ──────────────────────────────────────────────
  if (queue === null || queue.length === 0) {
    const finished = queue !== null;
    const firstLesson = readyLessons(curriculum)[0];
    return (
      <section className="mt-10 space-y-6">
        <div className="flex flex-wrap gap-2">
          <StatPill
            label="due now"
            value={String(due.length)}
            tone={due.length ? 'warn' : undefined}
          />
          <StatPill label="cards" value={String(total)} />
          {!due.length && nextDueLabel(state) && (
            <StatPill label="next due" value={`in ${nextDueLabel(state)}`} />
          )}
        </div>

        {finished && (
          <div className="rounded-xl border border-border bg-card p-6">
            <p className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              Session done
            </p>
            <p className="mt-3 font-mono text-4xl font-bold">
              <span className="text-success">{tally.correct}</span>
              <span className="text-muted-foreground">/{tally.reviewed}</span>
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              recalled. Every card is now rescheduled — the ones you knew are pushed further out,
              the misses come back soon.
            </p>
            {tally.missed.length > 0 && (
              <div className="mt-5">
                <p className="text-sm font-medium">Worth a re-read:</p>
                <ul className="mt-2 space-y-1">
                  {[...new Set(tally.missed)].map(href => (
                    <li key={href}>
                      <Link href={href} className="text-sm text-accent hover:underline">
                        {lessonTitles.get(href) ?? href}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {total === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <Brain className="mx-auto size-8 text-accent" aria-hidden />
            <p className="mt-4 font-medium">Nothing to review yet.</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Answer any lesson quiz and its questions land here, scheduled to come back right
              before you&apos;d forget them.
            </p>
            {firstLesson && (
              <Link
                href={firstLesson.href}
                className="mt-5 inline-block rounded-md bg-accent px-5 py-2 font-mono text-xs font-semibold text-accent-foreground hover:opacity-90"
              >
                Start with {firstLesson.lesson.title}
              </Link>
            )}
          </div>
        ) : due.length > 0 ? (
          <button
            type="button"
            onClick={start}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent px-5 py-2.5 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90"
          >
            {finished ? <RotateCcw className="size-3.5" /> : <Brain className="size-3.5" />}
            {finished ? 'Keep going' : 'Start review'} · {Math.min(due.length, SESSION_SIZE)} cards
          </button>
        ) : (
          !finished && (
            <p className="text-sm text-muted-foreground">
              All caught up. Reviewing early doesn&apos;t help much — the spacing is the point.
            </p>
          )
        )}

        {total > 0 && (
          <Link
            href="/map"
            className="flex w-fit items-center gap-2 font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
          >
            <Orbit className="size-3.5" aria-hidden />
            See your memory map in 3D
          </Link>
        )}
      </section>
    );
  }

  // ── In a session ──────────────────────────────────────────────────
  const card = state.cards[queue[0]];
  if (!card) {
    // card vanished (storage cleared in another tab) — skip it
    setQueue(queue.slice(1));
    return null;
  }

  const { q } = card;
  const correct = picked === q.answer;
  const preview = phase === 'graded' && correct ? previewDue(card) : null;

  const reveal = () => {
    setOrder(shuffled(q.options.length));
    setPhase('choose');
  };

  const choose = (i: number) => {
    setPicked(i);
    setPhase('graded');
    if (i !== q.answer) reviewCard(card.id, Rating.Again);
  };

  const advance = (grade?: typeof Rating.Hard | typeof Rating.Good | typeof Rating.Easy) => {
    if (grade !== undefined) reviewCard(card.id, grade);
    const missed = !correct;
    setTally(t => ({
      reviewed: t.reviewed + 1,
      correct: t.correct + (missed ? 0 : 1),
      missed: missed ? [...t.missed, card.lesson] : t.missed,
    }));
    // A miss comes back once more at the end of this session
    const again = missed && !requeued.has(card.id);
    if (again) setRequeued(new Set([...requeued, card.id]));
    setQueue([...queue.slice(1), ...(again ? [card.id] : [])]);
    setPhase('recall');
    setAttempt('');
    setPicked(null);
  };

  return (
    <section className="mt-10 rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border px-6 py-3">
        <Link
          href={card.lesson}
          className="truncate font-mono text-xs text-muted-foreground hover:text-accent"
        >
          {lessonTitles.get(card.lesson) ?? card.lesson}
        </Link>
        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
          {queue.length} left
        </span>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={`${card.id}-${tally.reviewed}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="p-6"
        >
          <p className="text-[15px] leading-relaxed font-medium">{q.question}</p>

          {phase === 'recall' && (
            <div className="mt-5">
              <label
                htmlFor="recall-attempt"
                className="font-mono text-[11px] tracking-widest text-muted-foreground uppercase"
              >
                Recall first — answer in your own words
              </label>
              <textarea
                id="recall-attempt"
                value={attempt}
                onChange={e => setAttempt(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) reveal();
                }}
                rows={3}
                placeholder="Pulling it from memory is the workout. Even a rough guess helps."
                className="mt-2 w-full resize-y rounded-lg border border-input bg-panel px-3 py-2 text-sm placeholder:text-text-muted focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={reveal}
                className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent px-5 py-2 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90"
              >
                <Eye className="size-3.5" aria-hidden />
                {attempt.trim()
                  ? 'Check against the options'
                  : 'I have it in my head — show options'}
              </button>
            </div>
          )}

          {phase !== 'recall' && (
            <div className="mt-5 space-y-2">
              {attempt.trim() && (
                <p className="mb-3 rounded-lg border border-border bg-panel px-3 py-2 text-sm text-muted-foreground">
                  <span className="font-mono text-[10px] tracking-widest uppercase">
                    You said ·{' '}
                  </span>
                  {attempt}
                </p>
              )}
              {order.map((i, pos) => {
                const option = q.options[i];
                const answered = phase === 'graded';
                const isAnswer = i === q.answer;
                const isPicked = picked === i;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={answered}
                    onClick={() => choose(i)}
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
                      {String.fromCharCode(65 + pos)}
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
          )}

          {phase === 'graded' && (
            <div className="mt-4">
              <p
                aria-live="polite"
                className={cn(
                  'rounded-lg border px-4 py-3 text-sm leading-relaxed text-secondary-foreground',
                  correct ? 'border-success/40 bg-success/5' : 'border-danger/40 bg-danger/5',
                )}
              >
                <strong className={correct ? 'text-success' : 'text-danger'}>
                  {correct ? 'Recalled. ' : 'Missed — it comes back at the end of this session. '}
                </strong>
                {q.explanation}
              </p>

              {correct && preview ? (
                <div className="mt-4">
                  <p className="font-mono text-[11px] tracking-widest text-muted-foreground uppercase">
                    How hard was it to recall?
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(
                      [
                        ['Hard', Rating.Hard, preview.hard],
                        ['Good', Rating.Good, preview.good],
                        ['Easy', Rating.Easy, preview.easy],
                      ] as const
                    ).map(([label, grade, dueAt]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => advance(grade)}
                        className="cursor-pointer rounded-md border border-border px-4 py-2 font-mono text-xs transition-colors hover:border-accent/50 hover:text-accent"
                      >
                        {label}{' '}
                        <span className="text-muted-foreground">· {formatInterval(dueAt)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => advance()}
                  className="mt-4 cursor-pointer rounded-md bg-accent px-5 py-2 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90"
                >
                  Next card
                </button>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
