import { BookOpen, Brain, GitBranch, Layers, Orbit, SquareTerminal, Terminal } from 'lucide-react';
import Link from 'next/link';

import { ContinueLink, TrackGrid } from '@/components/features/home/track-grid';
import { SearchTrigger } from '@/components/features/search/search-trigger';
import { curriculum, tracks } from '@/config/curriculum';

export default function HomePage() {
  const totalLessons = curriculum.reduce((n, s) => n + s.lessons.filter(l => l.ready).length, 0);

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6 py-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex shrink-0 items-center gap-2.5">
          <Terminal className="size-5 text-accent" aria-hidden />
          <span className="font-mono text-sm font-semibold tracking-tight">learn-backend</span>
        </div>
        <SearchTrigger className="hidden w-full max-w-sm sm:flex" />
        <SearchTrigger variant="icon" className="ml-auto sm:hidden" />
        <Link
          href="/learn/review"
          className="hidden shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent sm:inline-flex"
        >
          <Brain className="size-3.5" aria-hidden />
          Review
        </Link>
        <Link
          href="/map"
          className="hidden shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent sm:inline-flex"
        >
          <Orbit className="size-3.5" aria-hidden />
          Memory map
        </Link>
        <Link
          href="/practice"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent"
        >
          <SquareTerminal className="size-3.5" aria-hidden />
          SQL Practice Hub
        </Link>
      </header>

      <section className="mt-8 mb-6">
        <h1 className="text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">
          Backend engineering, <span className="text-accent">from packets to production</span>.
        </h1>
        <p className="mt-2 max-w-2xl text-base text-muted-foreground">
          Interactive tracks you can click, run and break. Pick a track, or continue where you left
          off.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <ContinueLink />
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Layers className="size-3.5 text-accent" aria-hidden />
              <strong className="font-semibold text-foreground">{tracks.length}</strong> tracks
            </span>
            <span className="flex items-center gap-1.5">
              <BookOpen className="size-3.5 text-accent" aria-hidden />
              <strong className="font-semibold text-foreground">{totalLessons}</strong> lessons
            </span>
          </div>
        </div>
      </section>

      <TrackGrid />

      <footer className="mt-auto flex items-center gap-1.5 pt-5 text-xs text-muted-foreground">
        <GitBranch className="size-3.5" aria-hidden />
        Built by Maharab, for learning in public
      </footer>
    </main>
  );
}
