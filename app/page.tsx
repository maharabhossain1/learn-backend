import {
  ArrowRight,
  BookOpen,
  Database,
  FileJson,
  GitBranch,
  Hammer,
  Layers,
  Network,
  SquareTerminal,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import Link from 'next/link';

import { curriculum, lessonPath } from '@/config/curriculum';

const sectionIcons = [Network, Wrench, Database, FileJson, Hammer];

const sectionDescriptions: Record<string, string> = {
  networking: 'Packets, protocols, and the stack every backend engineer must understand.',
  'networking-lab':
    'Stop reading about sockets — open one. Build a TCP server, then HTTP, WebSocket, a proxy, and TLS on top of it, layer by layer.',
  databases: 'PostgreSQL inside-out: indexes, transactions, locks, and real scaling strategies.',
  nosql: 'When and how to go beyond SQL — MongoDB, CAP theorem, and real tradeoffs.',
  capstone: 'Build a production-grade backend from scratch, milestone by milestone.',
};

export default function HomePage() {
  const first = curriculum[0];
  const ready = first.lessons.filter(l => l.ready);
  const totalLessons = curriculum.reduce((n, s) => n + s.lessons.filter(l => l.ready).length, 0);

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6 py-16 sm:py-24">
      {/* Wordmark */}
      <div className="mb-20 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <Terminal className="size-5 text-accent" aria-hidden />
          <span className="font-mono text-sm font-semibold tracking-tight">learn-backend</span>
        </div>
        <Link
          href="/practice"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent"
        >
          <SquareTerminal className="size-3.5" aria-hidden />
          SQL Practice Hub
        </Link>
      </div>

      {/* Hero */}
      <section className="mb-28">
        <p className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-xs font-semibold text-accent">
          <Zap className="size-3" aria-hidden />
          Interactive backend curriculum
        </p>
        <h1 className="mb-6 max-w-3xl text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          Learn backend engineering by <span className="text-accent">watching packets move</span>,
          not by reading walls of text.
        </h1>
        <p className="mb-10 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Click through OSI layers, flip the bits of an IP address, and step through TCP and TLS
          handshakes packet by packet. Built from root basics to the real-world engineering behind
          Discord and Netflix.
        </p>

        <Link
          href={lessonPath(first.slug, ready[0].slug)}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-6 py-3 font-mono text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/20 transition-all hover:-translate-y-0.5 hover:shadow-accent/40"
        >
          Start with the OSI model
          <ArrowRight className="size-4" />
        </Link>

        {/* Stats */}
        <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-8">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <BookOpen className="size-3.5 text-accent" aria-hidden />
            <span>
              <strong className="font-semibold text-foreground">{totalLessons}</strong> lessons
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Layers className="size-3.5 text-accent" aria-hidden />
            <span>
              <strong className="font-semibold text-foreground">{curriculum.length}</strong>{' '}
              sections
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Zap className="size-3.5 text-accent" aria-hidden />
            <span>Fully interactive — no walls of text</span>
          </div>
        </div>
      </section>

      {/* Curriculum sections */}
      {curriculum.map((section, sectionIdx) => {
        const SectionIcon = sectionIcons[sectionIdx] ?? Layers;
        return (
          <section key={section.slug} className={sectionIdx > 0 ? 'mt-24' : undefined}>
            {/* Section header */}
            <div className="mb-8 flex items-start gap-4">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10">
                <SectionIcon className="size-4.5 text-accent" aria-hidden />
              </div>
              <div>
                <p className="mb-0.5 font-mono text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
                  Section {String(sectionIdx + 1).padStart(2, '0')}
                </p>
                <h2 className="font-mono text-base font-semibold text-foreground">
                  {section.title}
                </h2>
                {sectionDescriptions[section.slug] && (
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {sectionDescriptions[section.slug]}
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {section.lessons.map((lesson, i) =>
                lesson.ready ? (
                  <Link
                    key={lesson.slug}
                    href={lessonPath(section.slug, lesson.slug)}
                    className="group flex flex-col rounded-xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/10"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <ArrowRight
                        className="size-3.5 text-accent opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                        aria-hidden
                      />
                    </div>
                    <h3 className="mb-2 font-semibold leading-snug transition-colors group-hover:text-accent">
                      {lesson.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {lesson.description}
                    </p>
                  </Link>
                ) : (
                  <div
                    key={lesson.slug}
                    className="flex flex-col rounded-xl border border-dashed border-border p-5 opacity-40"
                  >
                    <span className="mb-3 font-mono text-xs text-muted-foreground tabular-nums">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <h3 className="mb-2 font-semibold leading-snug">{lesson.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {lesson.description}
                    </p>
                    <span className="mt-3 self-start rounded border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                      coming soon
                    </span>
                  </div>
                ),
              )}
            </div>
          </section>
        );
      })}

      <footer className="mt-24 flex flex-wrap items-center gap-6 border-t border-border pt-8 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Layers className="size-3.5" aria-hidden />
          Networking → Build It → Databases → NoSQL & MongoDB → Capstone
        </span>
        <span className="flex items-center gap-1.5">
          <GitBranch className="size-3.5" aria-hidden />
          Built by Maharab, for learning in public
        </span>
      </footer>
    </main>
  );
}
