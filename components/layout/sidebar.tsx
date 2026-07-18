'use client';

import { Check, ChevronRight, Database, Layers, Network, Terminal, Wrench } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { curriculum, lessonPath } from '@/config/curriculum';
import {
  getProgressServerSnapshot,
  getProgressSnapshot,
  isPassed,
  markVisited,
  subscribeProgress,
} from '@/lib/progress';
import { cn } from '@/lib/utils';

const sectionIcons: Record<string, typeof Network> = {
  networking: Network,
  'networking-lab': Wrench,
  databases: Database,
};

export function Sidebar() {
  const pathname = usePathname();
  const progress = useSyncExternalStore(
    subscribeProgress,
    getProgressSnapshot,
    getProgressServerSnapshot,
  );

  useEffect(() => {
    if (pathname.startsWith('/learn/')) markVisited(pathname);
  }, [pathname]);

  const currentSection =
    curriculum.find(s => pathname.startsWith(`/learn/${s.slug}/`))?.slug ?? curriculum[0].slug;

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
        className="flex items-center gap-2.5 border-b border-border px-6 py-5 transition-colors hover:bg-muted/50"
      >
        <Terminal className="size-5 text-accent" aria-hidden />
        <span className="font-mono text-sm font-semibold tracking-tight">learn-backend</span>
      </Link>

      <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label="Curriculum">
        {curriculum.map((section, sectionIdx) => {
          const SectionIcon = sectionIcons[section.slug] ?? Layers;
          const open = isOpen(section.slug);
          const readyLessons = section.lessons.filter(l => l.ready);
          const completedCount = readyLessons.filter(l =>
            isPassed(progress.results[lessonPath(section.slug, l.slug)]),
          ).length;
          const ratio = readyLessons.length > 0 ? completedCount / readyLessons.length : 0;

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
                <SectionIcon
                  className={cn('size-4', open ? 'text-accent' : 'text-muted-foreground')}
                  aria-hidden
                />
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
                    {completedCount}/{readyLessons.length}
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
                                'group ml-[1.35rem] flex items-center gap-2.5 rounded-md border-l py-1.5 pr-2 pl-4 text-[13px] leading-snug transition-colors',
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
                            <span className="ml-[1.35rem] flex cursor-default items-center gap-2.5 border-l border-border py-1.5 pr-2 pl-4 text-[13px] text-muted-foreground/50">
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
        {curriculum.reduce((n, s) => n + s.lessons.filter(l => l.ready).length, 0)} lessons
      </p>
    </aside>
  );
}
