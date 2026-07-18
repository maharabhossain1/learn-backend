import { sqlAdapter } from '@/features/sql-practice-hub/languages/sql';
import type { LanguageAdapter } from '@/features/sql-practice-hub/languages/types';

const REGISTRY: Record<string, LanguageAdapter> = {
  sql: sqlAdapter,
};

const FALLBACK_ADAPTER: LanguageAdapter = {
  placeholder: 'Editor support for this language is coming soon.',
  buildExtensions: () => [],
};

/**
 * Looked up by `question.language`. Only "sql" has a real adapter today —
 * anything else (Django ORM, TypeORM, MongoDB queries, ...) falls back to a
 * plain, disabled-formatter editor instead of crashing, until its adapter is
 * added here.
 */
export function getLanguageAdapter(language: string): LanguageAdapter {
  return REGISTRY[language] ?? FALLBACK_ADAPTER;
}
