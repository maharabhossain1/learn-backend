'use client';

/**
 * Spaced review, persisted in localStorage.
 *
 * Every lesson-quiz question a learner answers becomes a review card. Cards are
 * scheduled with FSRS (ts-fsrs): a wrong answer comes back soon, a right one
 * comes back later, and the gap grows each time it's recalled. The scheduler
 * also gives each card a retrievability — the estimated chance you'd still
 * recall it at a given moment — which the memory map renders as brightness.
 *
 * Cards snapshot the question text, so review works without loading the lesson.
 * Same module-level external-store shape as `lib/progress.ts`.
 */

import { useSyncExternalStore } from 'react';
import { type Card, createEmptyCard, fsrs, type Grade, Rating, State } from 'ts-fsrs';

const STORAGE_KEY = 'lb-review-v1';
// Day-level scheduling only: no minute-long learning steps (a just-taken quiz
// shouldn't flood the queue 10 minutes later), plus fuzz so cards answered
// together don't all fall due on the same day.
const scheduler = fsrs({ enable_short_term: false, enable_fuzz: true });

export { Rating };

export type ReviewQuestion = {
  question: string;
  options: string[];
  answer: number;
  explanation: string;
};

export type ReviewCard = {
  /** `${lessonPath}::${hash(question)}` */
  id: string;
  /** lesson path, e.g. /learn/databases/indexing */
  lesson: string;
  q: ReviewQuestion;
  card: Card;
};

export type ReviewState = {
  cards: Readonly<Record<string, ReviewCard>>;
};

const EMPTY: ReviewState = { cards: {} };

type StoredCard = Omit<ReviewCard, 'card'> & {
  card: Omit<Card, 'due' | 'last_review'> & { due: string; last_review?: string };
};

let cache: ReviewState | null = null;
const listeners = new Set<() => void>();

function hash(text: string): string {
  // djb2 — stable short id for a question's text
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function cardId(lesson: string, question: string): string {
  return `${lesson}::${hash(question)}`;
}

function revive(stored: StoredCard): ReviewCard {
  return {
    ...stored,
    card: {
      ...stored.card,
      due: new Date(stored.card.due),
      last_review: stored.card.last_review ? new Date(stored.card.last_review) : undefined,
    },
  };
}

function load(): ReviewState {
  if (cache) return cache;
  const cards: Record<string, ReviewCard> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      for (const stored of JSON.parse(raw) as StoredCard[]) cards[stored.id] = revive(stored);
    }
  } catch {
    // corrupted storage — start fresh
  }
  cache = { cards };
  return cache;
}

function persist(next: ReviewState) {
  cache = next;
  const stored: StoredCard[] = Object.values(next.cards).map(c => ({
    ...c,
    card: {
      ...c.card,
      due: c.card.due.toISOString(),
      last_review: c.card.last_review?.toISOString(),
    },
  }));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // quota exceeded / private mode — keep the in-memory state
  }
  listeners.forEach(l => l());
}

export function getReviewSnapshot(): ReviewState {
  return load();
}

export function getReviewServerSnapshot(): ReviewState {
  return EMPTY;
}

export function subscribeReview(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useReview(): ReviewState {
  return useSyncExternalStore(subscribeReview, getReviewSnapshot, getReviewServerSnapshot);
}

function schedule(c: ReviewCard, grade: Grade, now: Date): ReviewCard {
  return { ...c, card: scheduler.next(c.card, now, grade).card };
}

/**
 * Called by the lesson quiz on every answer.
 * - New question → enrolled and given its first rating.
 * - Already enrolled and due → counts as a review.
 * - Already enrolled, not due → a miss still counts as a lapse; a hit is ignored,
 *   so re-taking a quiz the same day can't inflate the interval (cramming).
 */
export function recordQuizAnswer(lesson: string, q: ReviewQuestion, correct: boolean) {
  const now = new Date();
  const state = load();
  const id = cardId(lesson, q.question);
  const existing = state.cards[id];
  const grade = correct ? Rating.Good : Rating.Again;

  let next: ReviewCard;
  if (!existing) {
    next = schedule({ id, lesson, q, card: createEmptyCard(now) }, grade, now);
  } else if (existing.card.due <= now || !correct) {
    next = schedule({ ...existing, q }, grade, now);
  } else {
    return;
  }
  persist({ cards: { ...state.cards, [id]: next } });
}

/** Grade a card from the review session. */
export function reviewCard(id: string, grade: Grade) {
  const state = load();
  const existing = state.cards[id];
  if (!existing) return;
  persist({ cards: { ...state.cards, [id]: schedule(existing, grade, new Date()) } });
}

/** Cards due at `at`, most overdue first. */
export function dueCards(state: ReviewState, at: Date = new Date()): ReviewCard[] {
  return Object.values(state.cards)
    .filter(c => c.card.due <= at)
    .sort((a, b) => a.card.due.getTime() - b.card.due.getTime());
}

/** Estimated chance (0–1) of recalling this card at `at`. */
export function retrievability(c: ReviewCard, at: Date = new Date()): number {
  if (c.card.state === State.New) return 0;
  return scheduler.retrievability(c.card, at);
}

export type LessonMemory = {
  cards: number;
  due: number;
  /** mean retrievability across the lesson's cards; 0 when it has none */
  strength: number;
};

/** Per-lesson memory summary at `at`, keyed by lesson path. */
export function memoryByLesson(
  state: ReviewState,
  at: Date = new Date(),
): Record<string, LessonMemory> {
  const out: Record<string, LessonMemory> = {};
  for (const c of Object.values(state.cards)) {
    const m = (out[c.lesson] ??= { cards: 0, due: 0, strength: 0 });
    m.cards += 1;
    if (c.card.due <= at) m.due += 1;
    m.strength += retrievability(c, at);
  }
  for (const m of Object.values(out)) m.strength /= m.cards;
  return out;
}

/** When the card would next be due for each passing grade, if graded now. */
export function previewDue(
  c: ReviewCard,
  now: Date = new Date(),
): Record<'hard' | 'good' | 'easy', Date> {
  const preview = scheduler.repeat(c.card, now);
  return {
    hard: preview[Rating.Hard].card.due,
    good: preview[Rating.Good].card.due,
    easy: preview[Rating.Easy].card.due,
  };
}

/** "10m", "3h", "4d", "2mo" — compact distance from `now` to `due`. */
export function formatInterval(due: Date, now: Date = new Date()): string {
  const mins = Math.max(1, Math.round((due.getTime() - now.getTime()) / 60_000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;
  return `${Math.round(days / 30)}mo`;
}
