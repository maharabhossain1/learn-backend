'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { flatLessons, lessonPath } from '@/config/curriculum';

export function LessonPager() {
  const pathname = usePathname();
  const lessons = flatLessons().filter(l => l.ready);
  const idx = lessons.findIndex(l => lessonPath(l.section, l.slug) === pathname);
  if (idx === -1) return null;

  const prev = idx > 0 ? lessons[idx - 1] : null;
  const next = idx < lessons.length - 1 ? lessons[idx + 1] : null;

  return (
    <nav className="mt-16 flex gap-4 border-t border-border pt-8" aria-label="Lesson pagination">
      {prev && (
        <Link
          href={lessonPath(prev.section, prev.slug)}
          className="group flex flex-1 flex-col gap-1 rounded-lg border border-border p-4 transition-colors hover:border-accent/50 hover:bg-muted/50"
        >
          <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
            <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
            Previous
          </span>
          <span className="text-sm font-medium">{prev.title}</span>
        </Link>
      )}
      {next && (
        <Link
          href={lessonPath(next.section, next.slug)}
          className="group ml-auto flex flex-1 flex-col items-end gap-1 rounded-lg border border-border p-4 text-right transition-colors hover:border-accent/50 hover:bg-muted/50"
        >
          <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
            Next
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
          <span className="text-sm font-medium">{next.title}</span>
        </Link>
      )}
    </nav>
  );
}
