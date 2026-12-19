import { type Track, trackSections, tracks } from '@/config/curriculum';
import { readyLessons } from '@/lib/curriculum-progress';
import { isPassed, type Progress } from '@/lib/progress';
import type { LessonMemory } from '@/lib/review';

export type NodeStatus = 'untouched' | 'visited' | 'learned' | 'due';

export type MapNode = {
  href: string;
  title: string;
  sectionTitle: string;
  sectionIndex: number;
  /** index of the lesson inside its section */
  lessonIndex: number;
  sectionSize: number;
  status: NodeStatus;
  /** 0–1 mean recall probability; 0 when the lesson has no review cards */
  strength: number;
  cards: number;
  due: number;
};

export type MapTrack = {
  track: Track;
  sections: number;
  nodes: MapNode[];
};

export const STATUS_LABEL: Record<NodeStatus, string> = {
  untouched: 'Not started',
  visited: 'Visited',
  learned: 'Learned',
  due: 'Due for review',
};

function statusOf(href: string, progress: Progress, memory: LessonMemory | undefined): NodeStatus {
  if (memory && memory.due > 0) return 'due';
  if (memory?.cards || isPassed(progress.results[href])) return 'learned';
  if (progress.visited.has(href)) return 'visited';
  return 'untouched';
}

/** Every track with its ready lessons, annotated with progress and memory at a moment. */
export function buildMap(progress: Progress, memory: Record<string, LessonMemory>): MapTrack[] {
  return tracks.map(track => {
    const sections = trackSections(track);
    const nodes: MapNode[] = [];
    sections.forEach((section, sectionIndex) => {
      const refs = readyLessons([section]);
      refs.forEach((ref, lessonIndex) => {
        const m = memory[ref.href];
        nodes.push({
          href: ref.href,
          title: ref.lesson.title,
          sectionTitle: section.title,
          sectionIndex,
          lessonIndex,
          sectionSize: refs.length,
          status: statusOf(ref.href, progress, m),
          strength: m?.strength ?? 0,
          cards: m?.cards ?? 0,
          due: m?.due ?? 0,
        });
      });
    });
    return { track, sections: sections.length, nodes };
  });
}
