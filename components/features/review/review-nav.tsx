'use client';

import { Brain, Orbit } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { dueCards, useReview } from '@/lib/review';
import { cn } from '@/lib/utils';

/** Sidebar entry points: the daily review queue (with due count) and the 3D memory map. */
export function ReviewNav() {
  const pathname = usePathname();
  const state = useReview();
  const due = dueCards(state).length;
  const active = pathname === '/learn/review';

  return (
    <div className="flex gap-1.5 px-3 pt-2">
      <Link
        href="/learn/review"
        className={cn(
          'flex flex-1 items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors',
          active
            ? 'border-accent/50 text-accent'
            : 'border-border text-muted-foreground hover:border-accent/40 hover:text-foreground',
        )}
      >
        <Brain className="size-3.5" aria-hidden />
        Review
        {due > 0 && (
          <span
            className="ml-auto rounded-full bg-warning/15 px-1.5 text-[10px] font-semibold text-warning tabular-nums"
            aria-label={`${due} cards due`}
          >
            {due}
          </span>
        )}
      </Link>
      <Link
        href="/map"
        className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
        title="3D memory map"
      >
        <Orbit className="size-3.5" aria-hidden />
        Map
      </Link>
    </div>
  );
}
