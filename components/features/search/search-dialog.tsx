'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { CornerDownLeft, Hash, Loader2, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';

import { loadSearchEngine, onOpenSearch } from '@/lib/search/client';
import type { SearchEngine } from '@/lib/search/engine';
import { type ChunkHit, type LessonHit, type Snippet, snippet } from '@/lib/search/engine';
import { cn } from '@/lib/utils';

const SUGGESTIONS = [
  'B-tree',
  'TCP handshake',
  'select_for_update',
  'OTP',
  'idempotency',
  'sticky sessions',
  'WAL',
  'X-Forwarded-For',
];

type Item = { lesson: LessonHit; chunk: ChunkHit; href: string; first: boolean };

function isTypingTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
  );
}

function Highlighted({ s, className }: { s: Snippet; className?: string }) {
  let cursor = 0;
  const parts: React.ReactNode[] = [];
  s.ranges.forEach(([a, b], i) => {
    if (a > cursor) parts.push(<Fragment key={`t${i}`}>{s.text.slice(cursor, a)}</Fragment>);
    parts.push(
      <mark key={`m${i}`} className="rounded-sm bg-accent/20 px-0.5 text-accent">
        {s.text.slice(a, b)}
      </mark>,
    );
    cursor = b;
  });
  if (cursor < s.text.length) parts.push(<Fragment key="end">{s.text.slice(cursor)}</Fragment>);
  return <span className={className}>{parts}</span>;
}

export function SearchDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [engine, setEngine] = useState<SearchEngine | null>(null);
  const [failed, setFailed] = useState(false);
  const deferredQuery = useDeferredValue(query);
  const listRef = useRef<HTMLDivElement>(null);

  // ⌘K / Ctrl+K toggles, "/" opens (unless typing), and any SearchTrigger opens
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(o => !o);
      } else if (e.key === '/' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    const off = onOpenSearch(() => setOpen(true));
    return () => {
      window.removeEventListener('keydown', onKey);
      off();
    };
  }, []);

  // Load the index the first time the dialog opens
  useEffect(() => {
    if (!open || engine) return;
    let cancelled = false;
    loadSearchEngine().then(
      e => {
        if (!cancelled) {
          setEngine(e);
          setFailed(false);
        }
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, engine]);

  const result = useMemo(
    () => (engine && deferredQuery.trim() ? engine.search(deferredQuery, 12) : null),
    [engine, deferredQuery],
  );

  const items: Item[] = useMemo(
    () =>
      result?.lessons.flatMap(lesson =>
        lesson.chunks.map((chunk, i) => ({
          lesson,
          chunk,
          first: i === 0,
          href: chunk.doc.anchor ? `${chunk.doc.href}#${chunk.doc.anchor}` : chunk.doc.href,
        })),
      ) ?? [],
    [result],
  );

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault();
      go(items[active].href);
    }
  };

  const setSearch = (q: string) => {
    setQuery(q);
    setActive(0);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[8vh] left-1/2 z-50 flex max-h-[80vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-border bg-popover shadow-2xl"
        >
          <Dialog.Title className="sr-only">Search lessons</Dialog.Title>

          <div className="flex items-center gap-3 border-b border-border px-4">
            {engine || failed ? (
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
            )}
            <input
              autoFocus
              value={query}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={onInputKey}
              onFocus={e => e.currentTarget.select()}
              placeholder="Search every lesson — concepts, code, quiz answers…"
              role="combobox"
              aria-expanded={items.length > 0}
              aria-controls="search-results"
              aria-activedescendant={items[active] ? `search-item-${active}` : undefined}
              className="h-12 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              esc
            </kbd>
          </div>

          <div ref={listRef} id="search-results" role="listbox" className="overflow-y-auto p-2">
            {failed ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                Couldn&apos;t load the search index. Close and try again.
              </p>
            ) : !query.trim() ? (
              <div className="px-3 py-4">
                <p className="mb-3 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  Try
                </p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map(s => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSearch(s)}
                      className="cursor-pointer rounded-full border border-border px-3 py-1 font-mono text-xs text-secondary-foreground transition-colors hover:border-accent/40 hover:text-accent"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
                  Searches the full text of every lesson. Typos are fine — results jump straight to
                  the matching section.
                </p>
              </div>
            ) : !engine ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                Loading lessons…
              </p>
            ) : items.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                No lessons match &ldquo;{query}&rdquo;. Try fewer or different words.
              </p>
            ) : (
              items.map((item, i) => {
                const { lesson, chunk } = item;
                const terms = result?.terms ?? new Set<string>();
                const body = snippet(chunk.doc.text, terms, 70);
                return (
                  <Fragment key={item.href + i}>
                    {item.first && (
                      <div className={cn('px-3 pb-1', i > 0 ? 'mt-3 pt-2' : 'pt-1')}>
                        <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                          {lesson.track} › {lesson.section}
                          {lesson.matches > lesson.chunks.length &&
                            ` · ${lesson.matches} sections match`}
                        </p>
                        <Highlighted
                          s={snippet(lesson.lesson, terms, 200)}
                          className="text-sm font-semibold text-foreground"
                        />
                      </div>
                    )}
                    <Link
                      id={`search-item-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={i === active}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      onMouseMove={() => setActive(i)}
                      className={cn(
                        'flex gap-3 rounded-lg px-3 py-2 transition-colors',
                        i === active ? 'bg-accent/10' : 'hover:bg-muted/60',
                      )}
                    >
                      <Hash
                        className={cn(
                          'mt-0.5 size-3.5 shrink-0',
                          i === active ? 'text-accent' : 'text-muted-foreground',
                        )}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <Highlighted
                          s={snippet(chunk.doc.heading, terms, 200)}
                          className={cn(
                            'block truncate text-sm',
                            i === active ? 'text-accent' : 'text-secondary-foreground',
                          )}
                        />
                        <Highlighted
                          s={body}
                          className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted-foreground"
                        />
                      </span>
                      {i === active && (
                        <CornerDownLeft
                          className="mt-0.5 size-3.5 shrink-0 text-accent"
                          aria-hidden
                        />
                      )}
                    </Link>
                  </Fragment>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-4 border-t border-border px-4 py-2 font-mono text-[10px] text-muted-foreground">
            <span>↑↓ navigate</span>
            <span>↵ open</span>
            <span>esc close</span>
            {engine && (
              <span className="ml-auto">
                {result ? `${result.lessons.length} lessons · ` : ''}
                {engine.lessonCount} indexed
              </span>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
