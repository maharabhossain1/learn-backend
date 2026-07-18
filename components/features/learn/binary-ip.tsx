'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

const PRESETS: Array<{ label: string; octets: [number, number, number, number]; cidr: number }> = [
  { label: 'Home router', octets: [192, 168, 0, 1], cidr: 24 },
  { label: 'Docker bridge', octets: [172, 17, 0, 2], cidr: 16 },
  { label: 'Localhost', octets: [127, 0, 0, 1], cidr: 8 },
  { label: 'Public DNS', octets: [8, 8, 8, 8], cidr: 32 },
];

function toBits(octet: number): boolean[] {
  return Array.from({ length: 8 }, (_, i) => Boolean((octet >> (7 - i)) & 1));
}

function fromBits(bits: boolean[]): number {
  return bits.reduce((acc, bit, i) => acc + (bit ? 1 << (7 - i) : 0), 0);
}

export function BinaryIp() {
  const [octets, setOctets] = useState<[number, number, number, number]>([192, 168, 0, 1]);
  const [cidr, setCidr] = useState(24);

  const toggleBit = (octetIdx: number, bitIdx: number) => {
    setOctets(prev => {
      const next = [...prev] as typeof prev;
      const bits = toBits(next[octetIdx]);
      bits[bitIdx] = !bits[bitIdx];
      next[octetIdx] = fromBits(bits);
      return next;
    });
  };

  const networkOctets = octets.map((o, i) => {
    const maskBitsInOctet = Math.min(8, Math.max(0, cidr - i * 8));
    const mask = maskBitsInOctet === 0 ? 0 : (0xff << (8 - maskBitsInOctet)) & 0xff;
    return o & mask;
  });
  const hostBits = 32 - cidr;
  const hostCount = hostBits >= 2 ? 2 ** hostBits - 2 : hostBits === 1 ? 2 : 1;

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="mr-1 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Try:
        </span>
        {PRESETS.map(preset => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              setOctets(preset.octets);
              setCidr(preset.cidr);
            }}
            className="cursor-pointer rounded-md border border-border px-3 py-1.5 font-mono text-xs text-secondary-foreground transition-colors hover:border-accent/50 hover:text-accent"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Decimal display */}
      <p className="mb-6 text-center font-mono text-3xl font-bold tracking-tight sm:text-4xl">
        {octets.map((o, i) => (
          <span key={i}>
            <span className={cn(i * 8 < cidr ? 'text-accent' : 'text-foreground')}>{o}</span>
            {i < 3 && <span className="text-muted-foreground">.</span>}
          </span>
        ))}
        <span className="text-muted-foreground">/{cidr}</span>
      </p>

      {/* Bits — click to flip */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-3">
        {octets.map((octet, octetIdx) => (
          <div key={octetIdx} className="flex flex-col items-center gap-1.5">
            <div className="flex gap-1">
              {toBits(octet).map((bit, bitIdx) => {
                const globalBit = octetIdx * 8 + bitIdx;
                const isNetwork = globalBit < cidr;
                return (
                  <button
                    key={bitIdx}
                    type="button"
                    onClick={() => toggleBit(octetIdx, bitIdx)}
                    aria-label={`Octet ${octetIdx + 1}, bit value ${2 ** (7 - bitIdx)}, currently ${bit ? 1 : 0}`}
                    className={cn(
                      'size-8 cursor-pointer rounded font-mono text-sm font-bold transition-all duration-150 sm:size-9',
                      bit
                        ? isNetwork
                          ? 'bg-accent text-accent-foreground'
                          : 'bg-flow-active text-background'
                        : 'border border-border bg-muted/50 text-muted-foreground hover:border-muted-foreground',
                    )}
                  >
                    {bit ? 1 : 0}
                  </button>
                );
              })}
            </div>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">= {octet}</span>
          </div>
        ))}
      </div>

      {/* CIDR slider */}
      <div className="mx-auto mt-8 max-w-md">
        <label
          htmlFor="cidr-slider"
          className="mb-2 flex justify-between font-mono text-xs text-muted-foreground"
        >
          <span>
            Prefix length: <span className="font-semibold text-accent">/{cidr}</span>
          </span>
          <span>
            {hostBits} host bit{hostBits === 1 ? '' : 's'}
          </span>
        </label>
        <input
          id="cidr-slider"
          type="range"
          min={0}
          max={32}
          value={cidr}
          onChange={e => setCidr(Number(e.target.value))}
          className="w-full cursor-pointer accent-accent"
        />
      </div>

      <div className="mt-6 grid gap-3 text-center sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3">
          <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
            Network address
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-accent">
            {networkOctets.join('.')}/{cidr}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3">
          <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
            Usable hosts
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-flow-active tabular-nums">
            {hostCount.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        <span className="font-semibold text-accent">blue</span> = network bits ·{' '}
        <span className="font-semibold text-flow-active">mint</span> = host bits · click any bit to
        flip it
      </p>
    </div>
  );
}
