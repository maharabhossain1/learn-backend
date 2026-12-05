'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { SearchTrigger } from '@/components/features/search/search-trigger';
import { fallbackTrackIcon, trackIcons } from '@/components/layout/curriculum-icons';
import { lessonPath, trackForPath, trackSections } from '@/config/curriculum';
import { cn } from '@/lib/utils';

export function MobileNav() {
  const pathname = usePathname();
  const track = trackForPath(pathname);
  const sections = trackSections(track);
  const TrackIcon = trackIcons[track.slug] ?? fallbackTrackIcon;

  const currentSection =
    sections.find(s => pathname.startsWith(`/learn/${s.slug}/`))?.slug ?? sections[0]?.slug;
  const [selected, setSelected] = useState<string | null>(null);
  const sectionSlug =
    selected && sections.some(s => s.slug === selected) ? selected : currentSection;
  const section = sections.find(s => s.slug === sectionSlug) ?? sections[0];

  return (
    <div className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur lg:hidden">
      <div className="flex items-center gap-3 px-4 pt-3 pb-2">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground"
          aria-label="All tracks"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          <TrackIcon className="size-4 text-accent" aria-hidden />
          <span className="font-semibold text-foreground">{track.title}</span>
        </Link>
        {/* Section tabs — only this track's sections */}
        {sections.length > 1 && (
          <div className="flex min-w-0 gap-1 overflow-x-auto" role="tablist" aria-label="Sections">
            {sections.map(s => (
              <button
                key={s.slug}
                type="button"
                role="tab"
                aria-selected={s.slug === sectionSlug}
                onClick={() => setSelected(s.slug)}
                className={cn(
                  'shrink-0 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] tracking-wider whitespace-nowrap uppercase transition-colors',
                  s.slug === sectionSlug
                    ? 'bg-accent/15 font-semibold text-accent'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {s.title}
              </button>
            ))}
          </div>
        )}
        <SearchTrigger variant="icon" className="ml-auto shrink-0" />
      </div>
      <nav className="overflow-x-auto pb-2" aria-label="Curriculum">
        <ul className="flex gap-1.5 px-4">
          {section?.lessons
            .filter(l => l.ready)
            .map((lesson, i) => {
              const href = lessonPath(section.slug, lesson.slug);
              const active = pathname === href;
              return (
                <li key={href} className="shrink-0">
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-xs whitespace-nowrap transition-colors',
                      active
                        ? 'border-accent/60 bg-accent/10 font-semibold text-accent'
                        : 'border-border text-secondary-foreground hover:border-accent/40',
                    )}
                  >
                    <span className="tabular-nums opacity-60">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    {lesson.title}
                  </Link>
                </li>
              );
            })}
        </ul>
      </nav>
    </div>
  );
}
