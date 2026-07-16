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
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted">
          <tr>
            {columns.map(column => (
              <th key={column} className="whitespace-nowrap px-3 py-2 font-mono font-medium">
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

function DiffTable({ title, rows }: { title: string; rows: unknown[][] }) {
  if (rows.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-xs font-medium text-muted-foreground">{title}</p>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-left text-sm">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-border first:border-t-0">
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
      <p className="font-mono text-sm text-muted-foreground">Run your query to see results here.</p>
    );
  }

  if (result.kind === 'error') {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4">
        <p className="font-mono text-xs font-semibold uppercase text-destructive">
          {result.error.error_type}
        </p>
        <p className="mt-1 text-sm text-destructive">{result.error.message}</p>
      </div>
    );
  }

  if (result.kind === 'run') {
    return (
      <div className="flex flex-col gap-2">
        <RowTable columns={result.data.columns} rows={result.data.rows} />
        <p className="font-mono text-xs text-muted-foreground">
          {result.data.duration_ms.toFixed(2)} ms
        </p>
      </div>
    );
  }

  const { status, expected_row_count, actual_row_count, missing_rows, unexpected_rows } =
    result.data;
  const passed = status === 'pass';

  return (
    <div className="flex flex-col gap-4">
      <div
        className={cn(
          'flex items-center justify-between rounded-md border p-4',
          passed
            ? 'border-primary/40 bg-primary/10 text-primary'
            : 'border-destructive/40 bg-destructive/10 text-destructive',
        )}
      >
        <span className="font-mono text-sm font-semibold uppercase">{status}</span>
        <span className="font-mono text-xs text-muted-foreground">
          expected {expected_row_count} rows, got {actual_row_count}
        </span>
      </div>
      <DiffTable title="Missing rows" rows={missing_rows} />
      <DiffTable title="Unexpected rows" rows={unexpected_rows} />
    </div>
  );
}

export type { SandboxResult };
