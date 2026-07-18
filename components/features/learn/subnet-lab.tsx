'use client';

import { Laptop, Router, Server } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

type Octets = [number, number, number, number];

function toBinary(octets: Octets): string {
  return octets.map(o => o.toString(2).padStart(8, '0')).join('');
}

function networkOf(octets: Octets, cidr: number): Octets {
  return octets.map((o, i) => {
    const maskBits = Math.min(8, Math.max(0, cidr - i * 8));
    return o & (maskBits === 0 ? 0 : (0xff << (8 - maskBits)) & 0xff);
  }) as Octets;
}

function maskOctets(cidr: number): Octets {
  return [0, 1, 2, 3].map(i => {
    const maskBits = Math.min(8, Math.max(0, cidr - i * 8));
    return maskBits === 0 ? 0 : (0xff << (8 - maskBits)) & 0xff;
  }) as Octets;
}

function IpInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Octets;
  onChange: (next: Octets) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="mr-1 font-mono text-xs text-muted-foreground">{label}</span>
      {value.map((octet, i) => (
        <span key={i} className="flex items-center gap-1">
          <input
            type="number"
            min={0}
            max={255}
            value={octet}
            aria-label={`${label} octet ${i + 1}`}
            onChange={e => {
              const n = Math.min(255, Math.max(0, Number(e.target.value) || 0));
              const next = [...value] as Octets;
              next[i] = n;
              onChange(next);
            }}
            className="w-13 rounded-md border border-border bg-muted/50 px-1 py-1.5 text-center font-mono text-sm tabular-nums [appearance:textfield] focus:border-accent focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          {i < 3 && <span className="text-muted-foreground">.</span>}
        </span>
      ))}
    </div>
  );
}

function BinaryRow({
  label,
  octets,
  cidr,
  compareTo,
}: {
  label: string;
  octets: Octets;
  cidr: number;
  compareTo?: Octets;
}) {
  const bits = toBinary(octets);
  const compareBits = compareTo ? toBinary(compareTo) : null;
  return (
    <div className="flex items-center gap-3 font-mono text-[11px] sm:text-xs">
      <span className="w-16 shrink-0 text-right text-muted-foreground">{label}</span>
      <span className="tracking-wider break-all">
        {bits.split('').map((bit, i) => {
          const isNetwork = i < cidr;
          const mismatch = compareBits !== null && isNetwork && compareBits[i] !== bit;
          return (
            <span key={i}>
              <span
                className={cn(
                  isNetwork
                    ? mismatch
                      ? 'rounded-sm bg-destructive/30 font-bold text-destructive'
                      : 'text-accent'
                    : 'text-flow-active/80',
                )}
              >
                {bit}
              </span>
              {(i + 1) % 8 === 0 && i < 31 && <span className="text-muted-foreground/40"> · </span>}
            </span>
          );
        })}
      </span>
    </div>
  );
}

export function SubnetLab() {
  const [ipA, setIpA] = useState<Octets>([192, 168, 1, 10]);
  const [ipB, setIpB] = useState<Octets>([192, 168, 1, 20]);
  const [cidr, setCidr] = useState(24);
  const [replay, setReplay] = useState(0);

  const netA = networkOf(ipA, cidr);
  const netB = networkOf(ipB, cidr);
  const sameSubnet = netA.join('.') === netB.join('.');
  const mask = maskOctets(cidr);

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      {/* Inputs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <IpInput label="Host A" value={ipA} onChange={setIpA} />
        <IpInput label="Host B" value={ipB} onChange={setIpB} />
      </div>

      <div className="mx-auto mt-5 max-w-md">
        <label
          htmlFor="subnet-cidr"
          className="mb-1.5 flex justify-between font-mono text-xs text-muted-foreground"
        >
          <span>
            Subnet mask: <span className="font-semibold text-accent">/{cidr}</span> ={' '}
            {mask.join('.')}
          </span>
        </label>
        <input
          id="subnet-cidr"
          type="range"
          min={1}
          max={31}
          value={cidr}
          onChange={e => setCidr(Number(e.target.value))}
          className="w-full cursor-pointer accent-accent"
        />
      </div>

      {/* The AND operation, shown in binary */}
      <div className="mt-6 space-y-1.5 overflow-x-auto rounded-lg border border-border bg-muted/30 p-4">
        <BinaryRow label="Host A" octets={ipA} cidr={cidr} />
        <BinaryRow label="Host B" octets={ipB} cidr={cidr} compareTo={ipA} />
        <div className="flex items-center gap-3 pt-1 font-mono text-[11px] sm:text-xs">
          <span className="w-16 shrink-0 text-right text-muted-foreground">mask</span>
          <span className="tracking-wider text-muted-foreground">
            {'1'.repeat(cidr)}
            <span className="opacity-40">{'0'.repeat(32 - cidr)}</span>
          </span>
        </div>
        <p className="pt-2 text-xs text-muted-foreground">
          <span className="text-accent">blue</span> = network bits (must match) ·{' '}
          <span className="text-flow-active">mint</span> = host bits (identify the machine) ·{' '}
          <span className="text-destructive">red</span> = network bits that differ
        </p>
      </div>

      {/* Verdict */}
      <div
        className={cn(
          'mt-4 rounded-lg border px-4 py-3 text-sm',
          sameSubnet
            ? 'border-accent/40 bg-accent/10 text-accent'
            : 'border-flow-active/40 bg-flow-active/10 text-flow-active',
        )}
        aria-live="polite"
      >
        {sameSubnet ? (
          <>
            <strong>
              Same network ({netA.join('.')}/{cidr})
            </strong>{' '}
            — Host A ARPs for B&apos;s MAC address and delivers the frame directly. No router
            involved.
          </>
        ) : (
          <>
            <strong>
              Different networks ({netA.join('.')}/{cidr} vs {netB.join('.')}/{cidr})
            </strong>{' '}
            — Host A can&apos;t reach B directly. It sends the packet to its default gateway, and
            the router forwards it.
          </>
        )}
      </div>

      {/* Animated topology */}
      <div className="mt-6">
        <svg viewBox="0 0 600 150" className="w-full" role="img" aria-label="Network topology">
          {/* Links */}
          <line
            x1="80"
            y1="105"
            x2="300"
            y2="45"
            stroke="currentColor"
            className="text-border"
            strokeWidth="1.5"
            strokeDasharray={sameSubnet ? '4 4' : undefined}
          />
          <line
            x1="300"
            y1="45"
            x2="520"
            y2="105"
            stroke="currentColor"
            className="text-border"
            strokeWidth="1.5"
            strokeDasharray={sameSubnet ? '4 4' : undefined}
          />
          <line
            x1="80"
            y1="105"
            x2="520"
            y2="105"
            stroke="currentColor"
            className={sameSubnet ? 'text-accent/60' : 'text-border'}
            strokeWidth="1.5"
            strokeDasharray={sameSubnet ? undefined : '4 4'}
          />

          {/* Packet */}
          <motion.circle
            key={`${sameSubnet}-${replay}-${cidr}`}
            r="6"
            className={sameSubnet ? 'fill-accent' : 'fill-flow-active'}
            initial={false}
            animate={
              sameSubnet
                ? { cx: [80, 520], cy: [105, 105] }
                : { cx: [80, 300, 520], cy: [105, 45, 105] }
            }
            transition={{ duration: 2, ease: 'easeInOut', repeat: Infinity, repeatDelay: 0.8 }}
          />

          {/* Nodes drawn after packet so they sit on top */}
          <g className="text-foreground">
            <circle cx="80" cy="105" r="18" className="fill-panel stroke-border-strong" />
            <circle cx="300" cy="45" r="18" className="fill-panel stroke-border-strong" />
            <circle cx="520" cy="105" r="18" className="fill-panel stroke-border-strong" />
          </g>
        </svg>

        <div className="-mt-2 flex justify-between px-2 text-center">
          <div className="flex w-24 flex-col items-center gap-1">
            <Laptop className="size-4 text-muted-foreground" aria-hidden />
            <span className="font-mono text-[10px] text-muted-foreground">A · {ipA.join('.')}</span>
          </div>
          <div className="flex w-24 flex-col items-center gap-1">
            <Router className="size-4 text-muted-foreground" aria-hidden />
            <span className="font-mono text-[10px] text-muted-foreground">gateway</span>
          </div>
          <div className="flex w-24 flex-col items-center gap-1">
            <Server className="size-4 text-muted-foreground" aria-hidden />
            <span className="font-mono text-[10px] text-muted-foreground">B · {ipB.join('.')}</span>
          </div>
        </div>

        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => setReplay(r => r + 1)}
            className="cursor-pointer rounded-md border border-border px-3 py-1.5 font-mono text-xs text-secondary-foreground transition-colors hover:border-accent/50 hover:text-accent"
          >
            Replay packet
          </button>
        </div>
      </div>
    </div>
  );
}
