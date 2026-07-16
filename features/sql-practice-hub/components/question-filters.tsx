'use client';

import { RotateCcw, Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import type { Difficulty, Topic } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

const DIFFICULTIES: Difficulty[] = ['basic', 'intermediate', 'advanced'];

interface QuestionFiltersProps {
  topics: Topic[];
}

export function QuestionFilters({ topics }: QuestionFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeDifficulty = searchParams.get('difficulty');
  const activeTopic = searchParams.get('topic');
  const activeDomain = searchParams.get('domain');

  const urlQuery = searchParams.get('q') ?? '';
  const [search, setSearch] = useState(urlQuery);
  const [syncedQuery, setSyncedQuery] = useState(urlQuery);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the input in sync when the URL changes from outside this component
  // (e.g. browser back/forward or the reset button), without doing it in an effect.
  if (urlQuery !== syncedQuery) {
    setSyncedQuery(urlQuery);
    setSearch(urlQuery);
  }

  function updateParams(updates: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    params.delete('page');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function handleSearchChange(value: string) {
    setSearch(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateParams({ q: value.trim() === '' ? null : value.trim() });
    }, 300);
  }

  function toggleDifficulty(difficulty: Difficulty) {
    updateParams({ difficulty: activeDifficulty === difficulty ? null : difficulty });
  }

  function toggleTopic(slug: string) {
    updateParams({ topic: activeTopic === slug ? null : slug });
  }

  function resetFilters() {
    setSearch('');
    router.replace(pathname, { scroll: false });
  }

  const hasActiveFilters = Boolean(activeDifficulty || activeTopic || activeDomain || search);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search
            className="absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={e => handleSearchChange(e.target.value)}
            placeholder="Search questions…"
            className="pl-9"
            aria-label="Search questions"
          />
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 self-start font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Reset filters
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Difficulty
        </span>
        <div className="flex flex-wrap gap-2">
          {DIFFICULTIES.map(difficulty => (
            <Badge
              key={difficulty}
              variant={activeDifficulty === difficulty ? 'default' : 'outline'}
              onClick={() => toggleDifficulty(difficulty)}
              className={cn(
                'cursor-pointer capitalize',
                activeDifficulty === difficulty
                  ? 'border-accent bg-accent text-accent-foreground hover:bg-accent/90'
                  : 'border-border text-muted-foreground hover:border-accent/40 hover:text-accent',
              )}
            >
              {difficulty}
            </Badge>
          ))}
        </div>
      </div>

      {topics.length > 0 && (
        <div className="flex min-h-0 flex-col gap-2">
          <span className="font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Topic
          </span>
          <div className="thin-scrollbar flex max-h-56 flex-wrap gap-2 overflow-y-auto pr-1">
            {topics.map(topic => (
              <Badge
                key={topic.slug}
                variant={activeTopic === topic.slug ? 'default' : 'outline'}
                onClick={() => toggleTopic(topic.slug)}
                className={cn(
                  'cursor-pointer',
                  activeTopic === topic.slug
                    ? 'border-accent bg-accent text-accent-foreground hover:bg-accent/90'
                    : 'border-border text-muted-foreground hover:border-accent/40 hover:text-accent',
                )}
              >
                {topic.name}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
