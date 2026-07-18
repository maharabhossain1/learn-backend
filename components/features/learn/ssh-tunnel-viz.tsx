'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

type TunnelType = 'local' | 'remote' | 'dynamic';

const TUNNELS: Record<
  TunnelType,
  {
    flag: string;
    label: string;
    command: string;
    useCase: string;
    flow: string;
    steps: Array<{ x: number; y: number }>;
    actors: Array<{ x: number; y: number; label: string; sub: string; color: string }>;
    lines: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      style: 'solid' | 'dashed';
      label?: string;
    }>;
  }
> = {
  local: {
    flag: '-L',
    label: 'Local Forward',
    command: 'ssh -L 5433:rds.internal:5432 bastion.example.com',
    useCase:
      'Connect your local psql to a database inside a private VPC. Traffic flows: localhost:5433 → SSH tunnel → bastion → rds.internal:5432.',
    flow: '→ outbound',
    steps: [
      { x: 60, y: 90 },
      { x: 220, y: 90 },
      { x: 400, y: 90 },
      { x: 560, y: 90 },
    ],
    actors: [
      { x: 60, y: 90, label: 'Your Laptop', sub: 'localhost:5433', color: 'var(--success)' },
      { x: 220, y: 90, label: 'SSH Server', sub: 'bastion.example.com', color: 'var(--info)' },
      { x: 400, y: 90, label: 'SSH Server', sub: '(exit point)', color: 'var(--info)' },
      {
        x: 560,
        y: 90,
        label: 'Database',
        sub: 'rds.internal:5432',
        color: 'var(--node-secondary)',
      },
    ],
    lines: [
      { x1: 90, y1: 90, x2: 190, y2: 90, style: 'solid', label: 'SOCKS / local' },
      { x1: 240, y1: 88, x2: 380, y2: 88, style: 'dashed', label: 'encrypted SSH tunnel' },
      { x1: 420, y1: 90, x2: 530, y2: 90, style: 'solid', label: 'plain TCP' },
    ],
  },
  remote: {
    flag: '-R',
    label: 'Remote Forward',
    command: 'ssh -R 8080:localhost:3000 server.example.com',
    useCase:
      'Expose your local dev server to the internet via the SSH server. Traffic flows: server.example.com:8080 → SSH tunnel → your laptop:3000.',
    flow: '← inbound',
    steps: [
      { x: 60, y: 90 },
      { x: 220, y: 90 },
      { x: 400, y: 90 },
      { x: 560, y: 90 },
    ],
    actors: [
      { x: 60, y: 90, label: 'External User', sub: 'browser / curl', color: 'var(--warning)' },
      { x: 220, y: 90, label: 'SSH Server', sub: 'server.example.com:8080', color: 'var(--info)' },
      { x: 400, y: 90, label: 'SSH Server', sub: '(tunnel entry)', color: 'var(--info)' },
      { x: 560, y: 90, label: 'Your Laptop', sub: 'localhost:3000', color: 'var(--success)' },
    ],
    lines: [
      { x1: 90, y1: 90, x2: 190, y2: 90, style: 'solid', label: 'HTTP request' },
      { x1: 240, y1: 88, x2: 380, y2: 88, style: 'dashed', label: 'encrypted SSH tunnel' },
      { x1: 420, y1: 90, x2: 530, y2: 90, style: 'solid', label: 'to local dev' },
    ],
  },
  dynamic: {
    flag: '-D',
    label: 'Dynamic (SOCKS5)',
    command: 'ssh -D 1080 server.example.com',
    useCase:
      "Create a SOCKS5 proxy on localhost:1080. Route any app's traffic through the SSH server — browser, curl, psql. Acts like a simple VPN with no VPN software.",
    flow: '→ any destination',
    steps: [
      { x: 80, y: 90 },
      { x: 300, y: 90 },
      { x: 480, y: 60 },
      { x: 480, y: 90 },
      { x: 480, y: 120 },
    ],
    actors: [
      { x: 80, y: 90, label: 'Your Laptop', sub: 'SOCKS5 :1080', color: 'var(--success)' },
      { x: 300, y: 90, label: 'SSH Server', sub: 'server.example.com', color: 'var(--info)' },
      { x: 490, y: 55, label: 'api.github.com', sub: ':443', color: 'var(--muted-foreground)' },
      { x: 490, y: 88, label: 'internal.corp', sub: ':8080', color: 'var(--muted-foreground)' },
      { x: 490, y: 121, label: 'db.internal', sub: ':5432', color: 'var(--muted-foreground)' },
    ],
    lines: [
      { x1: 120, y1: 90, x2: 268, y2: 90, style: 'solid', label: 'SOCKS5 proxy' },
      { x1: 332, y1: 80, x2: 450, y2: 58, style: 'dashed', label: '' },
      { x1: 332, y1: 90, x2: 450, y2: 90, style: 'dashed', label: 'SSH exits here' },
      { x1: 332, y1: 100, x2: 450, y2: 122, style: 'dashed', label: '' },
    ],
  },
};

export function SshTunnelViz() {
  const [type, setType] = useState<TunnelType>('local');
  const [key, setKey] = useState(0);
  const tunnel = TUNNELS[type];

  function select(t: TunnelType) {
    setType(t);
    setKey(k => k + 1);
  }

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      <p className="mb-4 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        SSH port forwarding
      </p>

      {/* Tabs */}
      <div className="mb-5 flex gap-2">
        {(Object.keys(TUNNELS) as TunnelType[]).map(t => (
          <button
            key={t}
            type="button"
            onClick={() => select(t)}
            className={cn(
              'flex items-center gap-2 rounded-lg border px-4 py-2 font-mono text-xs font-semibold transition-colors',
              type === t
                ? 'border-accent/50 bg-accent/10 text-accent'
                : 'border-border text-muted-foreground hover:border-accent/30 hover:text-foreground',
            )}
          >
            <span className="text-[11px] opacity-70">{TUNNELS[t].flag}</span>
            {TUNNELS[t].label}
          </button>
        ))}
      </div>

      {/* Command */}
      <div className="mb-5 overflow-x-auto rounded-lg border border-border bg-muted/30 px-4 py-3">
        <code className="font-mono text-xs text-accent">{tunnel.command}</code>
      </div>

      {/* Diagram */}
      <AnimatePresence mode="wait">
        <motion.div
          key={type}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <svg
              viewBox="0 0 640 180"
              className="w-full"
              role="img"
              aria-label={`SSH ${tunnel.label} diagram`}
            >
              {/* Draw lines first */}
              {tunnel.lines.map((line, i) => (
                <g key={i}>
                  <line
                    x1={line.x1}
                    y1={line.y1}
                    x2={line.x2}
                    y2={line.y2}
                    stroke={line.style === 'dashed' ? 'var(--info)' : 'var(--border-strong)'}
                    strokeWidth="1.5"
                    strokeDasharray={line.style === 'dashed' ? '5 3' : undefined}
                  />
                  {line.label && (
                    <text
                      x={(line.x1 + line.x2) / 2}
                      y={line.y1 - 6}
                      textAnchor="middle"
                      className="fill-text-muted"
                      fontSize="7.5"
                      fontFamily="monospace"
                    >
                      {line.label}
                    </text>
                  )}
                </g>
              ))}

              {/* Draw actor boxes */}
              {tunnel.actors.map((actor, i) => (
                <g key={i}>
                  <rect
                    x={actor.x - 52}
                    y={actor.y - 22}
                    width="104"
                    height="44"
                    rx="7"
                    fill="var(--panel)"
                    stroke={actor.color}
                    strokeWidth="1.2"
                    strokeOpacity="0.6"
                  />
                  <text
                    x={actor.x}
                    y={actor.y - 6}
                    textAnchor="middle"
                    fill="var(--foreground)"
                    fontSize="9"
                    fontFamily="monospace"
                    fontWeight="600"
                  >
                    {actor.label}
                  </text>
                  <text
                    x={actor.x}
                    y={actor.y + 9}
                    textAnchor="middle"
                    fill={actor.color}
                    fontSize="8"
                    fontFamily="monospace"
                  >
                    {actor.sub}
                  </text>
                </g>
              ))}

              {/* Animated packet */}
              {type !== 'dynamic' ? (
                <motion.circle
                  key={`packet-${key}`}
                  r="5"
                  fill={type === 'local' ? 'var(--success)' : 'var(--warning)'}
                  initial={{ cx: tunnel.steps[0].x, cy: tunnel.steps[0].y }}
                  animate={{
                    cx: tunnel.steps.map(s => s.x),
                    cy: tunnel.steps.map(s => s.y),
                  }}
                  transition={{
                    duration: tunnel.steps.length * 0.7,
                    ease: 'linear',
                    times: tunnel.steps.map((_, i) => i / (tunnel.steps.length - 1)),
                    repeat: Infinity,
                    repeatDelay: 0.8,
                  }}
                />
              ) : (
                // Dynamic: three packets to three destinations
                [0, 1, 2].map(i => (
                  <motion.circle
                    key={`dyn-${key}-${i}`}
                    r="4"
                    fill="var(--success)"
                    initial={{ cx: 80, cy: 90 }}
                    animate={{
                      cx: [80, 300, 490],
                      cy: [90, 90, [55, 90, 122][i]],
                    }}
                    transition={{
                      duration: 2,
                      ease: 'linear',
                      times: [0, 0.5, 1],
                      repeat: Infinity,
                      repeatDelay: 1,
                      delay: i * 0.4,
                    }}
                  />
                ))
              )}

              {/* SSH tunnel shaded region */}
              {type !== 'dynamic' && (
                <rect
                  x="230"
                  y="30"
                  width="160"
                  height="120"
                  rx="6"
                  fill="var(--info)"
                  fillOpacity="0.04"
                  stroke="var(--info)"
                  strokeWidth="1"
                  strokeOpacity="0.2"
                  strokeDasharray="4 3"
                />
              )}
              {type === 'dynamic' && (
                <rect
                  x="130"
                  y="30"
                  width="180"
                  height="120"
                  rx="6"
                  fill="var(--info)"
                  fillOpacity="0.04"
                  stroke="var(--info)"
                  strokeWidth="1"
                  strokeOpacity="0.2"
                  strokeDasharray="4 3"
                />
              )}
            </svg>

            <p className="mt-1 text-center font-mono text-[10px] text-muted-foreground">
              <span className="inline-block rounded border border-info/30 bg-info/10 px-2 py-0.5 text-info">
                dashed blue = encrypted SSH tunnel
              </span>
            </p>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Use case */}
      <AnimatePresence mode="wait">
        <motion.p
          key={type}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="mt-4 text-sm leading-relaxed text-secondary-foreground"
        >
          {tunnel.useCase}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}
