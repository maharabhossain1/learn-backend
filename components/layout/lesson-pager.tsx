'use client';

import { ArrowLeft, ArrowRight, LayoutGrid } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { trackForPath, trackSections } from '@/config/curriculum';
import { readyLessons } from '@/lib/curriculum-progress';

export function LessonPager() {
  const pathname = usePathname();
  // Prev/next stay inside the current track; the last lesson links back to all tracks
  const track = trackForPath(pathname);
  const lessons = readyLessons(trackSections(track));
  const idx = lessons.findIndex(l => l.href === pathname);
  if (idx === -1) return null;

  const prev = idx > 0 ? lessons[idx - 1] : null;
  const next = idx < lessons.length - 1 ? lessons[idx + 1] : null;

  return (
    <nav className="mt-16 flex gap-4 border-t border-border pt-8" aria-label="Lesson pagination">
      {prev && (
        <Link
          href={prev.href}
          className="group flex flex-1 flex-col gap-1 rounded-lg border border-border p-4 transition-colors hover:border-accent/50 hover:bg-muted/50"
        >
          <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
            <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
            Previous
          </span>
          <span className="text-sm font-medium">{prev.lesson.title}</span>
        </Link>
      )}
      {next ? (
        <Link
          href={next.href}
          className="group ml-auto flex flex-1 flex-col items-end gap-1 rounded-lg border border-border p-4 text-right transition-colors hover:border-accent/50 hover:bg-muted/50"
        >
          <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
            Next
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
          <span className="text-sm font-medium">{next.lesson.title}</span>
        </Link>
      ) : (
        <Link
          href="/"
          className="group ml-auto flex flex-1 flex-col items-end gap-1 rounded-lg border border-border p-4 text-right transition-colors hover:border-accent/50 hover:bg-muted/50"
        >
          <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
            {track.title} complete
            <LayoutGrid className="size-3.5" />
          </span>
          <span className="text-sm font-medium">Choose your next track</span>
        </Link>
      )}
    </nav>
  );
}
