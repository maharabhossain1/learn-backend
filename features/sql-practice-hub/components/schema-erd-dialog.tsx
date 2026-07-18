'use client';

import dagre from '@dagrejs/dagre';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { useEffect, useMemo, useState } from 'react';

import '@xyflow/react/dist/style.css';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getDomainSchemaAction } from '@/features/sql-practice-hub/components/get-domain-schema-action';
import type { DomainSchema, SchemaTable } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

const NODE_WIDTH = 240;
const HEADER_HEIGHT = 32;
const ROW_HEIGHT = 24;
const EDGE_COLOR = 'var(--accent)';

function targetHandleId(column: string): string {
  return `t-${column}`;
}

function sourceHandleId(column: string): string {
  return `s-${column}`;
}

function tableHeight(table: SchemaTable): number {
  return HEADER_HEIGHT + table.columns.length * ROW_HEIGHT;
}

interface TableNodeData {
  table: SchemaTable;
  [key: string]: unknown;
}

function TableNode({ data }: NodeProps<Node<TableNodeData>>) {
  const { table } = data;
  const fkColumns = new Set(table.foreign_keys.map(fk => fk.column));

  return (
    <div
      style={{ width: NODE_WIDTH }}
      className="relative rounded-md border border-border bg-card text-card-foreground shadow-sm"
    >
      <div
        style={{ height: HEADER_HEIGHT }}
        className="flex items-center rounded-t-md border-b border-border bg-accent px-3 text-sm font-semibold text-accent-foreground"
      >
        {table.name}
      </div>

      <ul>
        {table.columns.map(column => (
          <li
            key={column.name}
            style={{ height: ROW_HEIGHT }}
            className={cn(
              'flex items-center justify-between gap-2 border-t border-border px-3 text-xs first:border-t-0',
              column.nullable && 'italic opacity-60',
              fkColumns.has(column.name) && 'text-accent',
            )}
          >
            <span className="truncate">{column.name}</span>
            <span className="shrink-0 text-muted-foreground">{column.data_type}</span>
          </li>
        ))}
      </ul>

      {table.columns.map((column, index) => {
        const top = HEADER_HEIGHT + index * ROW_HEIGHT + ROW_HEIGHT / 2;
        return (
          <div key={column.name}>
            <Handle
              type="target"
              id={targetHandleId(column.name)}
              position={Position.Left}
              style={{ top }}
              className="size-2! border-2! border-accent! bg-background!"
            />
            <Handle
              type="source"
              id={sourceHandleId(column.name)}
              position={Position.Right}
              style={{ top }}
              className="size-2! border-2! border-accent! bg-background!"
            />
          </div>
        );
      })}
    </div>
  );
}

const nodeTypes = { tableNode: TableNode };

function layoutGraph(schema: DomainSchema): { nodes: Node<TableNodeData>[]; edges: Edge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 56, ranksep: 140 });
  graph.setDefaultEdgeLabel(() => ({}));

  for (const table of schema.tables) {
    graph.setNode(table.name, { width: NODE_WIDTH, height: tableHeight(table) });
  }
  for (const table of schema.tables) {
    for (const fk of table.foreign_keys) {
      if (table.name === fk.references_table) continue;
      graph.setEdge(table.name, fk.references_table);
    }
  }

  dagre.layout(graph);

  const nodes: Node<TableNodeData>[] = schema.tables.map(table => {
    const { x, y } = graph.node(table.name);
    return {
      id: table.name,
      type: 'tableNode',
      position: { x: x - NODE_WIDTH / 2, y: y - tableHeight(table) / 2 },
      data: { table },
    };
  });

  const edges: Edge[] = schema.tables.flatMap(table =>
    table.foreign_keys.map(fk => ({
      id: `${table.name}-${fk.column}-${fk.references_table}`,
      source: table.name,
      sourceHandle: sourceHandleId(fk.column),
      target: fk.references_table,
      targetHandle: targetHandleId(fk.references_column),
      label: fk.column,
      type: 'smoothstep',
      pathOptions: { borderRadius: 12 },
      style: { stroke: EDGE_COLOR, strokeWidth: 1.5 },
      labelStyle: { fill: 'var(--foreground)', fontSize: 10 },
      labelBgStyle: { fill: 'var(--background)', fillOpacity: 0.9 },
      labelBgPadding: [4, 2],
      markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_COLOR, width: 14, height: 14 },
    })),
  );

  return { nodes, edges };
}

interface SchemaErdDialogProps {
  slug: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type FetchResult =
  | { slug: string; schema: DomainSchema; error?: undefined }
  | { slug: string; schema?: undefined; error: string };

export function SchemaErdDialog({ slug, open, onOpenChange }: SchemaErdDialogProps) {
  const [result, setResult] = useState<FetchResult | null>(null);

  useEffect(() => {
    if (!open || !slug) {
      return;
    }

    let cancelled = false;

    getDomainSchemaAction(slug)
      .then(schema => {
        if (!cancelled) {
          setResult({ slug, schema });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({
            slug,
            error: 'Failed to load the schema for this domain. Please try again.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, slug]);

  const isCurrent = result !== null && result.slug === slug;
  const isLoading = open && slug !== null && !isCurrent;
  const error = isCurrent ? (result.error ?? null) : null;
  const schema = isCurrent ? (result.schema ?? null) : null;

  const graph = useMemo(() => (schema ? layoutGraph(schema) : null), [schema]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] max-h-[92vh] w-[95vw] max-w-[95vw] flex-col">
        <DialogHeader>
          <DialogTitle>Schema diagram</DialogTitle>
          <DialogDescription>
            Tables, columns, and foreign keys for the {slug ?? ''} domain.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 w-full flex-1 rounded-md border border-border bg-background">
          {isLoading && (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Loading schema...
            </div>
          )}

          {!isLoading && error && (
            <div className="flex h-full items-center justify-center text-sm text-destructive">
              {error}
            </div>
          )}

          {!isLoading && !error && graph && (
            <ReactFlowProvider>
              <ReactFlow
                nodes={graph.nodes}
                edges={graph.edges}
                nodeTypes={nodeTypes}
                fitView
                minZoom={0.1}
                proOptions={{ hideAttribution: true }}
              >
                <Background color="var(--border-strong)" />
                <Controls className="[&_button]:border-border! [&_button]:bg-card! [&_button]:fill-foreground! [&_button]:hover:bg-muted!" />
                <MiniMap
                  maskColor="var(--scrim)"
                  style={{ backgroundColor: 'var(--background)' }}
                  nodeColor="var(--accent)"
                  nodeStrokeColor="var(--background)"
                />
              </ReactFlow>
            </ReactFlowProvider>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
