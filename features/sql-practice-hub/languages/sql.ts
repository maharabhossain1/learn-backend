import type { SQLNamespace } from '@codemirror/lang-sql';
import { PostgreSQL, sql } from '@codemirror/lang-sql';
import { format as formatSql } from 'sql-formatter';

import type { LanguageAdapter } from '@/features/sql-practice-hub/languages/types';
import type { DomainSchema } from '@/features/sql-practice-hub/types';

function toSqlNamespace(schema: DomainSchema | null): SQLNamespace {
  if (!schema) return {};
  return Object.fromEntries(
    schema.tables.map(table => [table.name, table.columns.map(column => column.name)]),
  );
}

export const sqlAdapter: LanguageAdapter = {
  placeholder: '-- write your SQL here',
  buildExtensions: schema => [
    sql({ dialect: PostgreSQL, schema: toSqlNamespace(schema), upperCaseKeywords: true }),
  ],
  format: code => formatSql(code, { language: 'postgresql', keywordCase: 'upper', tabWidth: 2 }),
};
