import type { Extension } from '@uiw/react-codemirror';

import type { DomainSchema } from '@/features/sql-practice-hub/types';

/**
 * One adapter per practice language (SQL today; Django ORM, TypeORM, MongoDB
 * queries, etc. later). The editor, autocomplete, and format button all read
 * from this — add a language by writing an adapter and registering it, no
 * other file needs to change.
 */
export interface LanguageAdapter {
  /** Shown in the editor when empty, e.g. "-- write your SQL here". */
  placeholder: string;
  /** CodeMirror language + schema-aware autocomplete extensions. */
  buildExtensions: (schema: DomainSchema | null) => Extension[];
  /** Omit to hide the Format button for languages with no formatter yet. */
  format?: (code: string) => string;
}
