'use client';

import { ChevronRight, Network, Table2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { SchemaErdDialog } from '@/features/sql-practice-hub/components/schema-erd-dialog';
import type { DomainSchema } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

interface SchemaReferencePanelProps {
  domainName: string;
  domainSlug: string;
  schema: DomainSchema | null;
}

export function SchemaReferencePanel({
  domainName,
  domainSlug,
  schema,
}: SchemaReferencePanelProps) {
  const [showErd, setShowErd] = useState(false);
  const columnCount = schema?.tables.reduce((sum, table) => sum + table.columns.length, 0) ?? 0;

  return (
    <div className="flex min-h-0 flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Schema
          </span>
          <p className="text-sm font-medium">
            {domainName}
            {schema !== null && (
              <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                {schema.tables.length} tables · {columnCount} columns
              </span>
            )}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setShowErd(true)}>
          <Network className="size-3.5" aria-hidden />
          Diagram
        </Button>
      </div>

      {schema === null ? (
        <p className="text-sm text-muted-foreground">Schema reference is unavailable right now.</p>
      ) : (
        <div className="thin-scrollbar flex max-h-[55vh] flex-col gap-1 overflow-y-auto pr-1 lg:max-h-[calc(100dvh-15rem)]">
          {schema.tables.map(table => {
            const fkColumns = new Set(table.foreign_keys.map(fk => fk.column));
            return (
              <details key={table.name} className="group rounded-md border border-border/60">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-xs font-medium text-foreground select-none">
                  <span className="flex items-center gap-1.5">
                    <ChevronRight
                      className="size-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
                      aria-hidden
                    />
                    <Table2 className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                    {table.name}
                  </span>
                  <span className="text-muted-foreground">{table.columns.length}</span>
                </summary>
                <ul className="border-t border-border/60 px-2.5 py-1.5">
                  {table.columns.map(column => (
                    <li
                      key={column.name}
                      className={cn(
                        'flex items-center justify-between gap-2 py-0.5 text-xs',
                        column.nullable && 'italic opacity-60',
                        fkColumns.has(column.name) && 'text-accent',
                      )}
                    >
                      <span className="truncate">{column.name}</span>
                      <span className="shrink-0 text-muted-foreground">{column.data_type}</span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}

      <SchemaErdDialog
        slug={showErd ? domainSlug : null}
        open={showErd}
        onOpenChange={setShowErd}
      />
    </div>
  );
}
