import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { autocompletion } from '@codemirror/autocomplete';
import { python } from '@codemirror/lang-python';

import type { LanguageAdapter } from '@/features/sql-practice-hub/languages/types';
import type { DomainSchema } from '@/features/sql-practice-hub/types';

// Mirrors sql_practice_hub_backend/sandbox/orm_executor.py::ALLOWED_HELPERS — keep in sync with
// the backend sandbox's whitelist, since suggesting a name that isn't actually allowed there
// would just set the user up for a SecurityError.
const HELPERS: { name: string; info: string }[] = [
  { name: 'F', info: 'Reference another field, e.g. F("unit_price") * F("quantity")' },
  { name: 'Q', info: 'Combine filter conditions with | and &, e.g. Q(a=1) | Q(b=2)' },
  { name: 'Value', info: 'A literal constant, e.g. Value(0)' },
  { name: 'Case', info: 'SQL CASE — pair with When(...)' },
  { name: 'When', info: 'One branch of a Case(When(condition, then=...), default=...)' },
  { name: 'ExpressionWrapper', info: 'Wrap an expression to force its output_field' },
  { name: 'Subquery', info: 'A correlated subquery — combine with OuterRef' },
  { name: 'OuterRef', info: "Reference the outer queryset's field inside a Subquery" },
  { name: 'Count', info: 'COUNT(...) aggregate' },
  { name: 'Sum', info: 'SUM(...) aggregate' },
  { name: 'Avg', info: 'AVG(...) aggregate' },
  { name: 'Max', info: 'MAX(...) aggregate' },
  { name: 'Min', info: 'MIN(...) aggregate' },
  { name: 'Window', info: 'Window(expression=..., partition_by=[...], order_by=...)' },
  { name: 'RowNumber', info: 'ROW_NUMBER() — use inside Window(expression=...)' },
  { name: 'Rank', info: 'RANK() — use inside Window(expression=...)' },
  { name: 'DenseRank', info: 'DENSE_RANK() — use inside Window(expression=...)' },
  { name: 'Lag', info: 'LAG(...) — use inside Window(expression=...)' },
  { name: 'Lead', info: 'LEAD(...) — use inside Window(expression=...)' },
  { name: 'FirstValue', info: 'FIRST_VALUE(...) — use inside Window(expression=...)' },
  { name: 'LastValue', info: 'LAST_VALUE(...) — use inside Window(expression=...)' },
  { name: 'NthValue', info: 'NTH_VALUE(...) — use inside Window(expression=...)' },
  { name: 'RowRange', info: 'Custom Window frame, e.g. RowRange(start=-2, end=0)' },
  { name: 'ValueRange', info: 'Custom Window frame based on value distance rather than row count' },
  { name: 'Coalesce', info: 'First non-null value, e.g. Coalesce(F("a"), Value(0))' },
  { name: 'Round', info: 'Round(expr, decimal_places)' },
  { name: 'Abs', info: 'Absolute value' },
  { name: 'Greatest', info: 'Largest of several expressions' },
  { name: 'Least', info: 'Smallest of several expressions' },
  { name: 'Cast', info: 'Cast(expr, output_field=SomeField())' },
  { name: 'Now', info: 'Current timestamp — Now() - timedelta(days=30) for a relative cutoff' },
  { name: 'timedelta', info: 'timedelta(days=30) — combine with Now() for relative date filters' },
  { name: 'Concat', info: 'String concatenation' },
  { name: 'Upper', info: 'Uppercase a string field' },
  { name: 'Lower', info: 'Lowercase a string field' },
  { name: 'Length', info: 'String length' },
  { name: 'Trim', info: 'Strip whitespace' },
  { name: 'Substr', info: 'Substring' },
  { name: 'StrIndex', info: 'Index of a substring' },
  { name: 'Extract', info: 'Extract(field, "year"|"month"|"day"|"epoch"|...)' },
  { name: 'ExtractYear', info: 'Extract the year from a date/datetime field' },
  { name: 'ExtractMonth', info: 'Extract the month from a date/datetime field' },
  { name: 'ExtractDay', info: 'Extract the day from a date/datetime field' },
  { name: 'ExtractWeekDay', info: 'Extract the day of week from a date/datetime field' },
  { name: 'TruncDate', info: 'Truncate a datetime down to its date' },
  { name: 'TruncDay', info: "Truncate to the start of the field's day" },
  { name: 'TruncWeek', info: "Truncate to the start of the field's week" },
  { name: 'TruncMonth', info: "Truncate to the start of the field's month" },
  { name: 'TruncQuarter', info: "Truncate to the start of the field's quarter" },
  { name: 'TruncYear', info: "Truncate to the start of the field's year" },
  { name: 'IntegerField', info: 'output_field=IntegerField()' },
  { name: 'FloatField', info: 'output_field=FloatField()' },
  { name: 'DecimalField', info: 'output_field=DecimalField()' },
  { name: 'CharField', info: 'output_field=CharField()' },
  { name: 'TextField', info: 'output_field=TextField()' },
  { name: 'BooleanField', info: 'output_field=BooleanField()' },
  { name: 'DateField', info: 'output_field=DateField()' },
  { name: 'DateTimeField', info: 'output_field=DateTimeField()' },
];

const QUERYSET_METHODS: { name: string; info: string }[] = [
  { name: 'objects', info: 'The model manager — start every query here' },
  { name: 'filter', info: 'Keep rows matching these conditions' },
  { name: 'exclude', info: 'Drop rows matching these conditions' },
  { name: 'annotate', info: 'Add a computed column' },
  { name: 'values', info: 'Select specific columns (dict rows)' },
  { name: 'values_list', info: 'Select specific columns (tuple rows)' },
  { name: 'aggregate', info: 'Collapse to a single summary row' },
  { name: 'order_by', info: 'Sort results, prefix with "-" for descending' },
  { name: 'distinct', info: 'Remove duplicate rows' },
  { name: 'exists', info: 'True/false — does any row match' },
  { name: 'count', info: 'Number of matching rows' },
  { name: 'first', info: 'The first matching row, or None' },
  { name: 'union', info: 'Combine with another queryset (like SQL UNION)' },
  { name: 'intersection', info: 'Rows present in both querysets' },
  { name: 'difference', info: 'Rows in this queryset but not the other' },
  { name: 'using', info: 'Select a database alias (already forced to "sandbox")' },
];

function pascalCase(name: string): string {
  return name
    .split('_')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function buildCompletions(schema: DomainSchema | null) {
  const models: Completion[] = (schema?.tables ?? []).map(table => ({
    label: pascalCase(table.name),
    type: 'class',
    detail: table.name,
    boost: 10,
  }));

  const fields: Completion[] = (schema?.tables ?? []).flatMap(table =>
    table.columns.map(column => ({
      label: column.name,
      type: 'property',
      detail: `${table.name}.${column.name} (${column.data_type})`,
    })),
  );
  // Dedupe field names that appear on multiple tables — keep the first, CodeMirror wants
  // unique labels per completion list.
  const seenFields = new Set<string>();
  const dedupedFields = fields.filter(f => {
    if (seenFields.has(f.label)) return false;
    seenFields.add(f.label);
    return true;
  });

  const helpers: Completion[] = HELPERS.map(h => ({
    label: h.name,
    type: 'function',
    info: h.info,
    boost: 5,
  }));

  const methods: Completion[] = QUERYSET_METHODS.map(m => ({
    label: m.name,
    type: 'method',
    info: m.info,
    apply: `${m.name}(`,
  }));

  return { models, dedupedFields, helpers, methods };
}

function ormCompletionSource(schema: DomainSchema | null) {
  const { models, dedupedFields, helpers, methods } = buildCompletions(schema);
  const topLevel = [...models, ...helpers];

  return (context: CompletionContext): CompletionResult | null => {
    const inString = context.tokenBefore(['String']);
    if (inString) {
      const word = context.matchBefore(/[\w]*/);
      return word ? { from: word.from, options: dedupedFields, validFor: /^\w*$/ } : null;
    }

    const afterDot = context.matchBefore(/\.\w*/);
    if (afterDot) {
      return { from: afterDot.from + 1, options: methods, validFor: /^\w*$/ };
    }

    const word = context.matchBefore(/\w+/);
    if (!word) return null;
    if (word.from === word.to && !context.explicit) return null;
    return { from: word.from, options: topLevel, validFor: /^\w*$/ };
  };
}

export const ormAdapter: LanguageAdapter = {
  placeholder: '# write a single Django ORM expression, e.g. Customers.objects.filter(...)',
  buildExtensions: schema => [
    python(),
    autocompletion({ override: [ormCompletionSource(schema)] }),
  ],
};
