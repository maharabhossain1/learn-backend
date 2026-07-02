'use client';

import { Network, Terminal } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { curriculum, lessonPath } from '@/config/curriculum';
import { cn } from '@/lib/utils';

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col overflow-y-auto border-r border-border bg-background/80 lg:flex">
      <Link
        href="/"
        className="flex items-center gap-2.5 border-b border-border px-6 py-5 transition-colors hover:bg-muted/50"
      >
        <Terminal className="size-5 text-accent" aria-hidden />
        <span className="font-mono text-sm font-semibold tracking-tight">learn-backend</span>
      </Link>

      <nav className="flex-1 px-3 py-6" aria-label="Curriculum">
        {curriculum.map(section => (
          <div key={section.slug}>
            <div className="flex items-center gap-2 px-3 pb-3">
              <Network className="size-4 text-accent" aria-hidden />
              <h2 className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                {section.title}
              </h2>
            </div>
            <ul className="space-y-0.5">
              {section.lessons.map((lesson, i) => {
                const href = lessonPath(section.slug, lesson.slug);
                const active = pathname === href;
                return (
                  <li key={lesson.slug}>
                    {lesson.ready ? (
                      <Link
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'group flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                          active
                            ? 'bg-accent/10 font-medium text-accent'
                            : 'text-secondary-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        <span
                          className={cn(
                            'font-mono text-xs tabular-nums',
                            active ? 'text-accent' : 'text-muted-foreground',
                          )}
                        >
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        {lesson.title}
                      </Link>
                    ) : (
                      <span className="flex cursor-default items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground/50">
                        <span className="font-mono text-xs tabular-nums">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        {lesson.title}
                        <span className="ml-auto rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground/70">
                          soon
                        </span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
