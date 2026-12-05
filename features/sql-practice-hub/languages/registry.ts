import { ormAdapter } from '@/features/sql-practice-hub/languages/orm';
import { sqlAdapter } from '@/features/sql-practice-hub/languages/sql';
import type { LanguageAdapter } from '@/features/sql-practice-hub/languages/types';

const REGISTRY: Record<string, LanguageAdapter> = {
  sql: sqlAdapter,
  orm: ormAdapter,
};

const FALLBACK_ADAPTER: LanguageAdapter = {
  placeholder: 'Editor support for this language is coming soon.',
  buildExtensions: () => [],
};

/**
 * Looked up by the workspace's currently selected language tab. Anything not
 * registered here (TypeORM, MongoDB queries, ...) falls back to a plain,
 * disabled-formatter editor instead of crashing, until its adapter is added.
 */
export function getLanguageAdapter(language: string): LanguageAdapter {
  return REGISTRY[language] ?? FALLBACK_ADAPTER;
}
