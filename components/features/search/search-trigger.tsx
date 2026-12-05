'use client';

import { Search } from 'lucide-react';
import { useSyncExternalStore } from 'react';

import { loadSearchEngine, openSearch } from '@/lib/search/client';
import { cn } from '@/lib/utils';

const noop = () => () => {};

function useIsMac(): boolean {
  return useSyncExternalStore(
    noop,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => true,
  );
}

/** Opens the search dialog; warms the index on hover/focus so results are instant. */
export function SearchTrigger({
  variant = 'bar',
  className,
}: {
  variant?: 'bar' | 'icon';
  className?: string;
}) {
  const isMac = useIsMac();
  const prefetch = () => void loadSearchEngine().catch(() => {});

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={openSearch}
        onPointerEnter={prefetch}
        aria-label="Search lessons"
        className={cn(
          'flex size-8 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent',
          className,
        )}
      >
        <Search className="size-4" aria-hidden />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={openSearch}
      onPointerEnter={prefetch}
      onFocus={prefetch}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground',
        className,
      )}
    >
      <Search className="size-4 shrink-0" aria-hidden />
      <span className="flex-1 truncate">Search lessons…</span>
      <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px]">
        {isMac ? '⌘' : 'Ctrl'} K
      </kbd>
    </button>
  );
}
