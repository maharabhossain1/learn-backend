'use client';

import { SearchEngine } from '@/lib/search/engine';
import type { SearchDoc } from '@/lib/search/types';

const OPEN_EVENT = 'lb:open-search';

/** Any button can open the (single, layout-mounted) search dialog. */
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onOpenSearch(listener: () => void): () => void {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}

let enginePromise: Promise<SearchEngine> | null = null;

/** Fetches the static index once per page load and builds the engine; safe to call repeatedly. */
export function loadSearchEngine(): Promise<SearchEngine> {
  enginePromise ??= fetch('/api/search-index')
    .then(res => {
      if (!res.ok) throw new Error(`search index: ${res.status}`);
      return res.json() as Promise<SearchDoc[]>;
    })
    .then(docs => new SearchEngine(docs))
    .catch((err: unknown) => {
      enginePromise = null; // allow a retry on the next open
      throw err;
    });
  return enginePromise;
}
