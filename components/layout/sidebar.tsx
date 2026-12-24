'use client';

import { ArrowLeft, Check, ChevronDown, ChevronRight, Terminal } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ReviewNav } from '@/components/features/review/review-nav';
import { SearchTrigger } from '@/components/features/search/search-trigger';
import { fallbackTrackIcon, trackIcons } from '@/components/layout/curriculum-icons';
import { lessonPath, trackForPath, tracks, trackSections } from '@/config/curriculum';
import { nextLesson, passedCount, readyLessons, useProgress } from '@/lib/curriculum-progress';
import { isPassed, markVisited } from '@/lib/progress';
import { cn } from '@/lib/utils';

function TrackSwitcher({ currentSlug }: { currentSlug: string }) {
  const progress = useProgress();
  const [open, setOpen] = useState(false);
  const current = tracks.find(t => t.slug === currentSlug) ?? tracks[0];
  const CurrentIcon = trackIcons[current.slug] ?? fallbackTrackIcon;

  // Close the menu whenever the route changes
  const pathname = usePathname();
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpen(false);
  }

  return (
    <div className="relative border-b border-border px-3 py-3">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-accent/40"
      >
        <CurrentIcon className="size-4 text-accent" aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
            Track
          </span>
          <span className="truncate text-sm font-semibold">{current.title}</span>
        </span>
        <ChevronDown
          className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute inset-x-3 top-full z-30 mt-1 rounded-lg border border-border bg-popover p-1 shadow-xl"
        >
          {tracks.map(track => {
            const Icon = trackIcons[track.slug] ?? fallbackTrackIcon;
            const sections = trackSections(track);
            const target = nextLesson(sections, progress);
            const active = track.slug === current.slug;
            return (
              <Link
                key={track.slug}
                role="menuitem"
                href={target?.href ?? '/'}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-muted',
                  active ? 'text-accent' : 'text-secondary-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden />
                <span className="flex-1 truncate">{track.title}</span>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {passedCount(sections, progress)}/{readyLessons(sections).length}
                </span>
              </Link>
            );
          })}
          <Link
            role="menuitem"
            href="/"
            className="mt-1 flex items-center gap-2.5 rounded-md border-t border-border px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden />
            All tracks
          </Link>
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const progress = useProgress();

  useEffect(() => {
    if (pathname.startsWith('/learn/')) markVisited(pathname);
  }, [pathname]);

  const track = trackForPath(pathname);
  const sections = trackSections(track);
  const currentSection =
    sections.find(s => pathname.startsWith(`/learn/${s.slug}/`))?.slug ?? sections[0]?.slug;

  // Manual toggles override the default (only the current section open)
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (slug: string) => toggled[slug] ?? slug === currentSection;

  // When navigating into a new section, drop stale manual toggles so it opens
  // (state adjustment during render — avoids an effect-driven double render)
  const [prevSection, setPrevSection] = useState(currentSection);
  if (prevSection !== currentSection) {
    setPrevSection(currentSection);
    setToggled({});
  }

  return (
    <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col overflow-y-auto border-r border-border bg-background/80 lg:flex">
      <Link
        href="/"
        className="flex items-center gap-2.5 border-b border-border px-6 py-4 transition-colors hover:bg-muted/50"
      >
        <Terminal className="size-5 text-accent" aria-hidden />
        <span className="font-mono text-sm font-semibold tracking-tight">learn-backend</span>
      </Link>

      <div className="px-3 pt-3">
        <SearchTrigger className="w-full" />
      </div>

      <ReviewNav />

      <TrackSwitcher currentSlug={track.slug} />

      <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label={`${track.title} lessons`}>
        {sections.map((section, sectionIdx) => {
          const open = isOpen(section.slug);
          const total = readyLessons([section]).length;
          const completedCount = passedCount([section], progress);
          const ratio = total > 0 ? completedCount / total : 0;

          return (
            <section key={section.slug} className="rounded-lg">
              <button
                type="button"
                onClick={() => setToggled(t => ({ ...t, [section.slug]: !open }))}
                aria-expanded={open}
                className={cn(
                  'group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/70',
                  open && 'bg-muted/40',
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span
                    className={cn(
                      'w-full truncate font-mono text-xs font-semibold tracking-widest uppercase',
                      open ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {String(sectionIdx + 1).padStart(2, '0')} · {section.title}
                  </span>
                  {/* progress bar — quiz passes, not visits */}
                  <span className="block h-0.5 w-24 overflow-hidden rounded-full bg-border">
                    <span
                      className="block h-full rounded-full bg-success transition-[width] duration-500"
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </span>
                </span>
                <span className="ml-auto flex items-center gap-2">
                  <span
                    className="font-mono text-[10px] tabular-nums text-muted-foreground"
                    title="Lessons completed (quiz passed)"
                  >
                    {completedCount}/{total}
                  </span>
                  <ChevronRight
                    className={cn(
                      'size-3.5 text-muted-foreground transition-transform',
                      open && 'rotate-90',
                    )}
                    aria-hidden
                  />
                </span>
              </button>

              <AnimatePresence initial={false}>
                {open && (
                  <motion.ul
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="overflow-hidden pt-1 pb-2"
                  >
                    {section.lessons.map((lesson, i) => {
                      const href = lessonPath(section.slug, lesson.slug);
                      const active = pathname === href;
                      const result = progress.results[href];
                      const completed = isPassed(result);
                      const seen = progress.visited.has(href);
                      return (
                        <li key={lesson.slug}>
                          {lesson.ready ? (
                            <Link
                              href={href}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'group ml-[0.6rem] flex items-center gap-2.5 rounded-md border-l py-1.5 pr-2 pl-4 text-[13px] leading-snug transition-colors',
                                active
                                  ? 'border-accent bg-accent/10 font-medium text-accent'
                                  : 'border-border text-secondary-foreground hover:border-accent/40 hover:bg-muted hover:text-foreground',
                              )}
                            >
                              <span
                                className={cn(
                                  'font-mono text-[11px] tabular-nums',
                                  active ? 'text-accent' : 'text-muted-foreground',
                                )}
                              >
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              <span className="truncate">{lesson.title}</span>
                              {completed ? (
                                <Check
                                  className="ml-auto size-3 shrink-0 text-accent"
                                  aria-label={`Completed — quiz ${result?.score}/${result?.total}`}
                                />
                              ) : seen && !active ? (
                                <span
                                  className="ml-auto size-1.5 shrink-0 rounded-full bg-muted-foreground/40"
                                  title="Opened, quiz not passed yet"
                                  aria-label="Opened, quiz not passed yet"
                                />
                              ) : null}
                            </Link>
                          ) : (
                            <span className="ml-[0.6rem] flex cursor-default items-center gap-2.5 border-l border-border py-1.5 pr-2 pl-4 text-[13px] text-muted-foreground/50">
                              <span className="font-mono text-[11px] tabular-nums">
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              <span className="truncate">{lesson.title}</span>
                              <span className="ml-auto rounded border border-border px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground/70">
                                soon
                              </span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </motion.ul>
                )}
              </AnimatePresence>
            </section>
          );
        })}
      </nav>

      <p className="border-t border-border px-6 py-3 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
        {readyLessons(sections).length} lessons in {track.title}
      </p>
    </aside>
  );
}
