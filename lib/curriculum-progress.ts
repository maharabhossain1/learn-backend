'use client';

import { useSyncExternalStore } from 'react';

import { type Lesson, lessonPath, type Section } from '@/config/curriculum';
import {
  getProgressServerSnapshot,
  getProgressSnapshot,
  isPassed,
  type Progress,
  subscribeProgress,
} from '@/lib/progress';

export function useProgress(): Progress {
  return useSyncExternalStore(subscribeProgress, getProgressSnapshot, getProgressServerSnapshot);
}

export type LessonRef = { section: Section; lesson: Lesson; href: string };

/** Ready lessons across sections, in order, with their hrefs. */
export function readyLessons(sections: Section[]): LessonRef[] {
  return sections.flatMap(section =>
    section.lessons
      .filter(l => l.ready)
      .map(lesson => ({ section, lesson, href: lessonPath(section.slug, lesson.slug) })),
  );
}

export function passedCount(sections: Section[], progress: Progress): number {
  return readyLessons(sections).filter(r => isPassed(progress.results[r.href])).length;
}

/** First lesson whose quiz isn't passed yet; the first lesson if everything is done. */
export function nextLesson(sections: Section[], progress: Progress): LessonRef | undefined {
  const all = readyLessons(sections);
  return all.find(r => !isPassed(progress.results[r.href])) ?? all[0];
}

export function hasStarted(progress: Progress): boolean {
  return progress.visited.size > 0 || Object.keys(progress.results).length > 0;
}
