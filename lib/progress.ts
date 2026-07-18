'use client';

/**
 * Lesson progress, persisted in localStorage.
 *
 * - "visited": the lesson page was opened (weak signal — shown as a faint dot)
 * - "completed": the lesson quiz was finished with a passing score (>= PASS_RATIO)
 *   This is the only thing that counts toward section progress.
 *
 * Module-level external store: snapshot-stable reads for useSyncExternalStore,
 * writes notify all subscribers (sidebar updates the moment a quiz is passed).
 */

export const PASS_RATIO = 0.7;

const STORAGE_KEY = 'lb-progress-v1';
const LEGACY_VISITED_KEY = 'lb-visited-lessons';

export type QuizResult = { score: number; total: number };

export type Progress = {
  visited: ReadonlySet<string>;
  /** best quiz result per lesson path */
  results: Readonly<Record<string, QuizResult>>;
  /** practice labs marked done, keyed by `${pathname}#${lab title}` */
  labsDone: ReadonlySet<string>;
};

const EMPTY: Progress = { visited: new Set(), results: {}, labsDone: new Set() };

type Stored = {
  visited: string[];
  results: Record<string, QuizResult>;
  labsDone?: string[];
};

let cache: Progress | null = null;
const listeners = new Set<() => void>();

function load(): Progress {
  if (cache) return cache;
  let stored: Stored = { visited: [], results: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      stored = JSON.parse(raw) as Stored;
    } else {
      // migrate the old visited-only format
      const legacy = localStorage.getItem(LEGACY_VISITED_KEY);
      if (legacy) stored.visited = JSON.parse(legacy) as string[];
    }
  } catch {
    // corrupted storage — start fresh
  }
  cache = {
    visited: new Set(stored.visited),
    results: stored.results ?? {},
    labsDone: new Set(stored.labsDone ?? []),
  };
  return cache;
}

function persist(next: Progress) {
  cache = next;
  const stored: Stored = {
    visited: [...next.visited],
    results: { ...next.results },
    labsDone: [...next.labsDone],
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  listeners.forEach(l => l());
}

export function getProgressSnapshot(): Progress {
  return load();
}

export function getProgressServerSnapshot(): Progress {
  return EMPTY;
}

export function subscribeProgress(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markVisited(path: string) {
  const p = load();
  if (p.visited.has(path)) return;
  persist({ ...p, visited: new Set([...p.visited, path]) });
}

/** Record a finished quiz; keeps the best score per lesson. */
export function recordQuizResult(path: string, score: number, total: number) {
  const p = load();
  const prev = p.results[path];
  if (prev && prev.score / prev.total >= score / total) return;
  persist({ ...p, results: { ...p.results, [path]: { score, total } } });
}

export function isPassed(result: QuizResult | undefined): boolean {
  return !!result && result.total > 0 && result.score / result.total >= PASS_RATIO;
}

export function toggleLabDone(key: string) {
  const p = load();
  const next = new Set(p.labsDone);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  persist({ ...p, labsDone: next });
}
