'use client';

import { motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

type Mode = 'full' | 'split';

type Destination = {
  label: string;
  sub: string;
  y: number;
  viaTunnel: Record<Mode, boolean>;
};

const DESTINATIONS: Destination[] = [
  { label: 'corp-git.internal', sub: '10.20.0.14', y: 40, viaTunnel: { full: true, split: true } },
  { label: 'payroll.internal', sub: '10.20.0.55', y: 90, viaTunnel: { full: true, split: true } },
  { label: 'netflix.com', sub: '203.0.113.9', y: 140, viaTunnel: { full: true, split: false } },
  { label: 'docs.google.com', sub: '142.250.4.1', y: 190, viaTunnel: { full: true, split: false } },
];

const ROUTES: Record<Mode, string> = {
  full: '0.0.0.0/0 → tun0 (everything through the tunnel)',
  split: '10.20.0.0/16 → tun0\n0.0.0.0/0 → eth0 (default route untouched)',
};

export function SplitTunnelViz() {
  const [mode, setMode] = useState<Mode>('full');
  const [key, setKey] = useState(0);

  function select(m: Mode) {
    setMode(m);
    setKey(k => k + 1);
  }

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      <p className="mb-4 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        Full-tunnel vs split-tunnel routing
      </p>

      <div className="mb-5 flex gap-2">
        {(['full', 'split'] as Mode[]).map(m => (
          <button
            key={m}
            type="button"
            onClick={() => select(m)}
            className={cn(
              'flex items-center gap-2 rounded-lg border px-4 py-2 font-mono text-xs font-semibold transition-colors',
              mode === m
                ? 'border-accent/50 bg-accent/10 text-accent'
                : 'border-border text-muted-foreground hover:border-accent/30 hover:text-foreground',
            )}
          >
            {m === 'full' ? 'Full tunnel' : 'Split tunnel'}
          </button>
        ))}
      </div>

      <div className="mb-5 overflow-x-auto rounded-lg border border-border bg-muted/30 px-4 py-3">
        <pre className="whitespace-pre-wrap font-mono text-xs text-accent">{ROUTES[mode]}</pre>
      </div>

      <div className="rounded-lg border border-border bg-muted/20 p-3">
        <svg
          viewBox="0 0 640 240"
          className="w-full"
          role="img"
          aria-label={`${mode} tunnel routing diagram`}
        >
          {/* Laptop */}
          <rect
            x="10"
            y="95"
            width="110"
            height="50"
            rx="8"
            className="fill-panel stroke-border-strong"
            strokeWidth="1.5"
          />
          <text
            x="65"
            y="116"
            textAnchor="middle"
            className="fill-muted-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            Your laptop
          </text>
          <text
            x="65"
            y="131"
            textAnchor="middle"
            className="fill-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            routing table
          </text>

          {/* VPN gateway */}
          <rect
            x="230"
            y="95"
            width="110"
            height="50"
            rx="8"
            className="fill-panel stroke-info"
            strokeWidth="1.5"
            strokeOpacity="0.6"
          />
          <text
            x="285"
            y="116"
            textAnchor="middle"
            className="fill-muted-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            VPN gateway
          </text>
          <text
            x="285"
            y="131"
            textAnchor="middle"
            className="fill-info"
            fontSize="9"
            fontFamily="monospace"
          >
            office network
          </text>

          {/* Destinations */}
          {DESTINATIONS.map(d => (
            <g key={d.label}>
              <rect
                x="490"
                y={d.y}
                width="140"
                height="36"
                rx="7"
                className={cn(
                  'stroke-1',
                  d.viaTunnel[mode]
                    ? 'fill-success/15 stroke-success'
                    : 'fill-panel stroke-border-strong',
                )}
              />
              <text
                x="560"
                y={d.y + 15}
                textAnchor="middle"
                className="fill-foreground"
                fontSize="8.5"
                fontFamily="monospace"
              >
                {d.label}
              </text>
              <text
                x="560"
                y={d.y + 27}
                textAnchor="middle"
                className="fill-text-muted"
                fontSize="7.5"
                fontFamily="monospace"
              >
                {d.sub}
              </text>
            </g>
          ))}

          {/* laptop -> gateway, only when relevant path exists (always draw, dim if unused for split & non-corp only) */}
          <path
            d="M120,120 L228,120"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
            fill="none"
            strokeDasharray="4 3"
          />
          <text
            x="174"
            y="112"
            textAnchor="middle"
            className="fill-text-muted"
            fontSize="7.5"
            fontFamily="monospace"
          >
            tun0
          </text>

          {DESTINATIONS.map((d, i) => {
            const throughTunnel = d.viaTunnel[mode];
            const xs = throughTunnel ? [120, 228, 340, 488] : [120, 488];
            const ys = throughTunnel ? [118, 118, 118, d.y + 18] : [130, d.y + 18];
            return (
              <motion.circle
                key={`${mode}-${key}-${i}`}
                r="4"
                fill={throughTunnel ? 'var(--info)' : 'var(--warning)'}
                initial={{ cx: xs[0], cy: ys[0], opacity: 0 }}
                animate={{ cx: xs, cy: ys, opacity: 1 }}
                transition={{
                  duration: 1.6,
                  ease: 'linear',
                  times: xs.map((_, idx) => idx / (xs.length - 1)),
                  repeat: Infinity,
                  repeatDelay: 0.6,
                  delay: i * 0.35,
                }}
              />
            );
          })}

          {/* Direct-to-internet line for split mode */}
          {mode === 'split' && (
            <path
              d="M120,130 L470,160"
              stroke="var(--warning)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
              fill="none"
              opacity="0.5"
            />
          )}
        </svg>

        <p className="mt-1 text-center font-mono text-[10px] text-muted-foreground">
          <span className="mr-3 inline-block rounded border border-info/30 bg-info/10 px-2 py-0.5 text-info">
            blue = through VPN tunnel
          </span>
          <span className="inline-block rounded border border-warning/30 bg-warning/10 px-2 py-0.5 text-warning">
            amber = direct, VPN never sees it
          </span>
        </p>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-secondary-foreground">
        {mode === 'full'
          ? "Every packet — corporate resources and public internet alike — is routed through the VPN gateway. Simple to reason about and easy to enforce security policy on, but it doubles your latency to Netflix and puts your ISP-visible traffic entirely on the company's network (and their monitoring, and their egress bill)."
          : 'Only the corporate CIDR range is routed through the tunnel. Everything else — Netflix, Google Docs, random websites — goes straight out your normal internet connection at normal speed. Faster and cheaper, but it means a compromised laptop can pivot to the public internet while still holding a live session into the corporate network, undetected by corporate egress monitoring.'}
      </p>
    </div>
  );
}
