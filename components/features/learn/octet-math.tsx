'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

const PLACE_VALUES = [128, 64, 32, 16, 8, 4, 2, 1];

export function OctetMath() {
  const [bits, setBits] = useState<boolean[]>([1, 1, 0, 0, 0, 0, 0, 0].map(Boolean));

  const activeValues = PLACE_VALUES.filter((_, i) => bits[i]);
  const total = activeValues.reduce((a, b) => a + b, 0);

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      <p className="mb-6 text-center font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        One octet = 8 bits — each position is worth a power of 2
      </p>

      <div className="flex justify-center gap-1.5 sm:gap-2">
        {PLACE_VALUES.map((value, i) => (
          <div key={value} className="flex flex-col items-center gap-1.5">
            <span className="font-mono text-[10px] text-muted-foreground sm:text-xs">
              2<sup>{7 - i}</sup>
            </span>
            <span
              className={cn(
                'font-mono text-xs font-semibold tabular-nums sm:text-sm',
                bits[i] ? 'text-accent' : 'text-muted-foreground/50',
              )}
            >
              {value}
            </span>
            <button
              type="button"
              onClick={() => setBits(prev => prev.map((b, j) => (j === i ? !b : b)))}
              aria-label={`Bit worth ${value}, currently ${bits[i] ? 'on' : 'off'}`}
              className={cn(
                'size-9 cursor-pointer rounded-md font-mono text-base font-bold transition-all duration-150 sm:size-11',
                bits[i]
                  ? 'scale-105 bg-accent text-accent-foreground shadow-[0_0_16px_-4px] shadow-accent/50'
                  : 'border border-border bg-muted/50 text-muted-foreground hover:border-muted-foreground',
              )}
            >
              {bits[i] ? 1 : 0}
            </button>
          </div>
        ))}
      </div>

      <div className="mt-7 text-center font-mono text-sm sm:text-base">
        {activeValues.length > 0 ? (
          <p className="text-secondary-foreground">
            {activeValues.map((v, i) => (
              <span key={`${v}-${i}`}>
                <span className="text-accent">{v}</span>
                {i < activeValues.length - 1 && <span className="text-muted-foreground"> + </span>}
              </span>
            ))}
            <span className="text-muted-foreground"> = </span>
            <span className="text-2xl font-bold text-foreground tabular-nums">{total}</span>
          </p>
        ) : (
          <p className="text-muted-foreground">
            all bits off = <span className="text-2xl font-bold text-foreground">0</span>
          </p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Turn everything on: 128+64+32+16+8+4+2+1 = <strong className="text-accent">255</strong> —
          that&apos;s why an octet can never exceed 255.
        </p>
      </div>
    </div>
  );
}
