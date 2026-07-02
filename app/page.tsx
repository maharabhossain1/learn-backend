import { ArrowRight, GitBranch, Layers, Network, Terminal } from 'lucide-react';
import Link from 'next/link';

import { curriculum, lessonPath } from '@/config/curriculum';

export default function HomePage() {
  const networking = curriculum[0];
  const ready = networking.lessons.filter(l => l.ready);

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6 py-16 sm:py-24">
      <div className="mb-16 flex items-center gap-2.5">
        <Terminal className="size-6 text-accent" aria-hidden />
        <span className="font-mono text-sm font-semibold">learn-backend</span>
      </div>

      <section className="mb-20">
        <p className="mb-4 font-mono text-xs font-semibold tracking-widest text-accent uppercase">
          Interactive backend curriculum
        </p>
        <h1 className="mb-6 max-w-3xl text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">
          Learn backend engineering by <span className="text-accent">watching packets move</span>,
          not by reading walls of text.
        </h1>
        <p className="mb-10 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Click through OSI layers, flip the bits of an IP address, and step through TCP and TLS
          handshakes packet by packet. Built from root basics to the real-world engineering behind
          Discord and Netflix.
        </p>
        <Link
          href={lessonPath(networking.slug, ready[0].slug)}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-6 py-3 font-mono text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90"
        >
          Start with the OSI model
          <ArrowRight className="size-4" />
        </Link>
      </section>

      <section>
        <div className="mb-6 flex items-center gap-2">
          <Network className="size-4 text-accent" aria-hidden />
          <h2 className="font-mono text-sm font-semibold tracking-widest text-muted-foreground uppercase">
            Section 01 — Networking
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {networking.lessons.map((lesson, i) =>
            lesson.ready ? (
              <Link
                key={lesson.slug}
                href={lessonPath(networking.slug, lesson.slug)}
                className="group flex flex-col rounded-xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-accent/50"
              >
                <span className="mb-3 font-mono text-xs text-muted-foreground tabular-nums">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="mb-2 font-semibold group-hover:text-accent">{lesson.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {lesson.description}
                </p>
              </Link>
            ) : (
              <div
                key={lesson.slug}
                className="flex flex-col rounded-xl border border-dashed border-border p-5 opacity-50"
              >
                <span className="mb-3 font-mono text-xs text-muted-foreground tabular-nums">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="mb-2 font-semibold">{lesson.title}</h3>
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

      <footer className="mt-24 flex flex-wrap items-center gap-6 border-t border-border pt-8 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Layers className="size-3.5" aria-hidden />
          Networking → Linux → System Design
        </span>
        <span className="flex items-center gap-1.5">
          <GitBranch className="size-3.5" aria-hidden />
          Built by Maharab, for learning in public
        </span>
      </footer>
    </main>
  );
}
