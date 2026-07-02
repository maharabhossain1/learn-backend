'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

export type HeaderField = {
  name: string;
  bits: number;
  description: string;
  tone?: 'default' | 'accent' | 'highlight';
};

const toneClasses: Record<NonNullable<HeaderField['tone']>, string> = {
  default: 'bg-muted/60 hover:bg-muted',
  accent: 'bg-accent/15 text-accent hover:bg-accent/25',
  highlight: 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25',
};

export function HeaderDiagram({
  title,
  totalBytes,
  rows,
  note,
}: {
  title: string;
  totalBytes: string;
  rows: HeaderField[][];
  note?: string;
}) {
  const [selected, setSelected] = useState<HeaderField | null>(null);

  return (
    <figure className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          {title}
        </span>
        <span className="font-mono text-xs text-accent">{totalBytes}</span>
      </figcaption>

      <div className="overflow-x-auto p-5">
        <div className="min-w-[480px]">
          {/* Bit ruler */}
          <div className="mb-1.5 flex font-mono text-[10px] text-muted-foreground">
            <span className="w-14 shrink-0" aria-hidden />
            <div className="flex flex-1 justify-between px-1">
              <span>bit 0</span>
              <span>8</span>
              <span>16</span>
              <span>24</span>
              <span>31</span>
            </div>
          </div>

          {rows.map((row, rowIdx) => (
            <div key={rowIdx} className="mb-1 flex items-stretch gap-0">
              <span className="flex w-14 shrink-0 items-center font-mono text-[10px] text-muted-foreground tabular-nums">
                byte {rowIdx * 4}
              </span>
              <div className="flex flex-1 gap-0.5">
                {row.map(field => (
                  <button
                    key={field.name}
                    type="button"
                    onClick={() => setSelected(selected?.name === field.name ? null : field)}
                    aria-pressed={selected?.name === field.name}
                    style={{ width: `${(field.bits / 32) * 100}%` }}
                    className={cn(
                      'cursor-pointer truncate rounded border px-1 py-2.5 font-mono text-[11px] font-medium transition-all',
                      toneClasses[field.tone ?? 'default'],
                      selected?.name === field.name
                        ? 'border-accent shadow-[0_0_12px_-4px] shadow-accent/50'
                        : 'border-transparent',
                    )}
                  >
                    {field.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="min-h-16 border-t border-border bg-muted/40 px-5 py-4">
        {selected ? (
          <p className="text-sm leading-relaxed text-secondary-foreground">
            <span className="font-mono font-semibold text-accent">{selected.name}</span>{' '}
            <span className="font-mono text-xs text-muted-foreground">
              ({selected.bits} bit{selected.bits === 1 ? '' : 's'}
              {selected.bits % 8 === 0
                ? ` = ${selected.bits / 8} byte${selected.bits === 8 ? '' : 's'}`
                : ''}
              )
            </span>{' '}
            — {selected.description}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Click any field to see what it does. Each row is 32 bits (4 bytes) — the width of each
            box is its real size in the packet.
          </p>
        )}
      </div>

      {note && (
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">{note}</p>
      )}
    </figure>
  );
}
