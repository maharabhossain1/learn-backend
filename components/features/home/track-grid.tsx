'use client';

import { ArrowRight, Plus } from 'lucide-react';
import Link from 'next/link';

import { fallbackTrackIcon, trackIcons } from '@/components/layout/curriculum-icons';
import { curriculum, plannedTracks, tracks, trackSections } from '@/config/curriculum';
import {
  hasStarted,
  nextLesson,
  passedCount,
  readyLessons,
  useProgress,
} from '@/lib/curriculum-progress';

export function ContinueLink() {
  const progress = useProgress();
  const next = nextLesson(curriculum, progress);
  if (!next) return null;

  return (
    <Link
      href={next.href}
      className="inline-flex max-w-full items-center gap-2 rounded-lg bg-accent px-5 py-2.5 font-mono text-sm font-semibold text-accent-foreground transition-all hover:-translate-y-0.5 hover:bg-accent/90"
    >
      <span className="truncate">
        {hasStarted(progress) ? `Continue: ${next.lesson.title}` : 'Start learning'}
      </span>
      <ArrowRight className="size-4 shrink-0" aria-hidden />
    </Link>
  );
}

export function TrackGrid() {
  const progress = useProgress();

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">
      {tracks.map((track, idx) => {
        const Icon = trackIcons[track.slug] ?? fallbackTrackIcon;
        const sections = trackSections(track);
        const total = readyLessons(sections).length;
        const passed = passedCount(sections, progress);
        const pct = total ? Math.round((passed / total) * 100) : 0;
        const next = nextLesson(sections, progress);

        return (
          <article
            key={track.slug}
            className="flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-accent/40"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-md border border-accent/25 bg-accent/10">
                  <Icon className="size-4 text-accent" aria-hidden />
                </div>
                <span className="font-mono text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
                  Track {String(idx + 1).padStart(2, '0')}
                </span>
              </div>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {passed}/{total}
              </span>
            </div>

            <h2 className="mt-3 text-lg font-semibold">{track.title}</h2>
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {track.tagline}
            </p>

            <ul className="mt-3 space-y-0.5">
              {sections.map(section => {
                const first = nextLesson([section], progress);
                const sTotal = readyLessons([section]).length;
                const sPassed = passedCount([section], progress);
                const row = (
                  <>
                    <span className="truncate">{section.title}</span>
                    <span className="ml-auto shrink-0 font-mono text-[11px] tabular-nums">
                      {sTotal ? `${sPassed}/${sTotal}` : 'soon'}
                    </span>
                  </>
                );
                return (
                  <li key={section.slug}>
                    {first ? (
                      <Link
                        href={first.href}
                        className="flex items-center gap-2 rounded-md px-2 py-1 text-sm text-secondary-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        {row}
                      </Link>
                    ) : (
                      <span className="flex items-center gap-2 px-2 py-1 text-sm text-muted-foreground/60">
                        {row}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="mt-auto pt-3">
              <div
                className="h-1 overflow-hidden rounded-full bg-border"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${track.title} progress`}
              >
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {next && (
                <Link
                  href={next.href}
                  className="group mt-2.5 flex items-center justify-between gap-2 font-mono text-xs text-accent"
                >
                  <span className="truncate">
                    {passed === 0 ? 'Start' : passed === total ? 'Review' : 'Next'}:{' '}
                    {next.lesson.title}
                  </span>
                  <ArrowRight
                    className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              )}
            </div>
          </article>
        );
      })}

      {plannedTracks.length > 0 && (
        <article className="flex flex-col rounded-xl border border-dashed border-border p-4 text-muted-foreground">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-md border border-border">
              <Plus className="size-4" aria-hidden />
            </div>
            <span className="font-mono text-[10px] font-semibold tracking-widest uppercase">
              Planned
            </span>
          </div>
          <h2 className="mt-3 text-lg font-semibold text-secondary-foreground">More tracks</h2>
          <ul className="mt-3 space-y-0.5">
            {plannedTracks.map(name => (
              <li key={name} className="px-2 py-1 text-sm">
                {name}
              </li>
            ))}
          </ul>
        </article>
      )}
    </div>
  );
}
