import { AlertTriangle, CheckCircle2, TerminalSquare, XCircle } from 'lucide-react';
import { motion } from 'motion/react';

import type { SandboxRunResult, SandboxSubmitResult } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

type SandboxResult =
  | { kind: 'run'; data: SandboxRunResult }
  | { kind: 'submit'; data: SandboxSubmitResult }
  | { kind: 'error'; error: { error_type: string; message: string } }
  | null;

function RowTable({ columns, rows }: { columns: string[]; rows: unknown[][] }) {
  if (rows.length === 0) {
    return <p className="font-mono text-sm text-muted-foreground">No rows returned.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted">
          <tr>
            {columns.map(column => (
              <th
                key={column}
                className="whitespace-nowrap px-3 py-2 font-mono font-medium text-secondary-foreground"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-t border-border">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="whitespace-nowrap px-3 py-2 font-mono">
                  {cell === null ? (
                    <span className="text-muted-foreground">NULL</span>
                  ) : (
                    String(cell)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DIFF_TABLE_STYLES = {
  missing: {
    icon: XCircle,
    label: 'text-danger',
    border: 'border-danger/30',
    head: 'bg-danger/10 text-danger',
  },
  unexpected: {
    icon: AlertTriangle,
    label: 'text-warning',
    border: 'border-warning/30',
    head: 'bg-warning/10 text-warning',
  },
} as const;

function DiffTable({
  title,
  kind,
  rows,
}: {
  title: string;
  kind: keyof typeof DIFF_TABLE_STYLES;
  rows: unknown[][];
}) {
  if (rows.length === 0) return null;
  const style = DIFF_TABLE_STYLES[kind];
  const Icon = style.icon;

  return (
    <div className="flex flex-col gap-2">
      <p className={cn('flex items-center gap-1.5 font-mono text-xs font-medium', style.label)}>
        <Icon className="size-3.5" aria-hidden />
        {title} ({rows.length})
      </p>
      <div className={cn('overflow-x-auto rounded-md border', style.border)}>
        <table className="w-full text-left text-sm">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className={cn('border-t first:border-t-0', style.border)}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="whitespace-nowrap px-3 py-2 font-mono">
                    {cell === null ? (
                      <span className="text-muted-foreground">NULL</span>
                    ) : (
                      String(cell)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ResultTable({ result }: { result: SandboxResult }) {
  if (result === null) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <TerminalSquare className="size-6 text-muted-foreground" aria-hidden />
        <p className="font-mono text-sm text-muted-foreground">
          Run your query to see results here.
        </p>
      </div>
    );
  }

  if (result.kind === 'error') {
    return (
      <motion.div
        key="error"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="rounded-md border border-danger/40 bg-danger/10 p-4"
      >
        <p className="flex items-center gap-1.5 font-mono text-xs font-semibold text-danger uppercase">
          <XCircle className="size-3.5" aria-hidden />
          {result.error.error_type}
        </p>
        <p className="mt-1 text-sm text-danger">{result.error.message}</p>
      </motion.div>
    );
  }

  if (result.kind === 'run') {
    return (
      <motion.div
        key="run"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex flex-col gap-2"
      >
        <RowTable columns={result.data.columns} rows={result.data.rows} />
        <p className="font-mono text-xs text-muted-foreground">
          {result.data.rows.length} row{result.data.rows.length === 1 ? '' : 's'} ·{' '}
          {result.data.duration_ms.toFixed(2)} ms
        </p>
      </motion.div>
    );
  }

  const {
    status,
    expected_row_count,
    actual_row_count,
    expected_columns,
    missing_rows,
    unexpected_rows,
    order_mismatch,
  } = result.data;
  const passed = status === 'pass';

  return (
    <motion.div
      key="submit"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-4"
    >
      <motion.div
        initial={{ scale: 0.97 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className={cn(
          'flex items-center justify-between gap-3 rounded-md border p-4',
          passed
            ? 'border-success/40 bg-success/10 text-success'
            : 'border-danger/40 bg-danger/10 text-danger',
        )}
      >
        <span className="flex items-center gap-2 font-mono text-sm font-semibold uppercase">
          {passed ? (
            <CheckCircle2 className="size-4" aria-hidden />
          ) : (
            <XCircle className="size-4" aria-hidden />
          )}
          {passed ? 'Passed' : status}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          expected {expected_row_count} rows, got {actual_row_count}
        </span>
      </motion.div>
      {expected_columns.length > 0 && (
        <p className="font-mono text-xs text-muted-foreground">
          Expected columns: <span className="text-foreground">{expected_columns.join(', ')}</span>
        </p>
      )}
      {order_mismatch && (
        <p className="flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 font-mono text-xs text-warning">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          Your result has the right rows, but not in the right order — this question requires an
          exact match (check your <code>ORDER BY</code>).
        </p>
      )}
      <DiffTable title="Missing rows" kind="missing" rows={missing_rows} />
      <DiffTable title="Unexpected rows" kind="unexpected" rows={unexpected_rows} />
    </motion.div>
  );
}

export type { SandboxResult };
