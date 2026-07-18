'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

type NatType = 'full-cone' | 'restricted' | 'port-restricted' | 'symmetric';

const NAT_TYPES: Record<
  NatType,
  {
    label: string;
    subtitle: string;
    rule: string;
    p2pWorks: boolean;
    stunWorks: boolean;
    detail: string;
    externalLabel: string;
  }
> = {
  'full-cone': {
    label: 'Full Cone',
    subtitle: 'Anyone can reply',
    rule: 'Internal → external port is fixed. Any external host can send to that port.',
    p2pWorks: true,
    stunWorks: true,
    detail:
      'The NAT creates one permanent mapping for your internal address. Any packet arriving at that external port is forwarded in — regardless of who sent it. Easiest for P2P. Rare on modern home routers.',
    externalLabel: 'Any external host',
  },
  restricted: {
    label: 'Restricted Cone',
    subtitle: 'Must contact first',
    rule: "External host can only reply if internal sent a packet to that host's IP first.",
    p2pWorks: true,
    stunWorks: true,
    detail:
      "The port mapping is the same for all destinations, but only hosts you've already sent to can send back. ICE hole-punching works: peer A contacts peer B's IP first (to open the filter), then B can reply. Common on home routers.",
    externalLabel: '8.8.8.8 (if contacted)',
  },
  'port-restricted': {
    label: 'Port-Restricted',
    subtitle: 'Exact IP:port match',
    rule: 'External host can only reply from the exact IP:port the internal machine sent to.',
    p2pWorks: true,
    stunWorks: true,
    detail:
      'Stricter than restricted cone. Only the exact IP:port you contacted can reply. ICE hole-punching still works if both peers simultaneously send to each other — the first packet opens the mapping on both NATs. Most home routers today.',
    externalLabel: '8.8.8.8:5000 only',
  },
  symmetric: {
    label: 'Symmetric',
    subtitle: 'New port per destination',
    rule: 'A different external port is allocated for each unique destination IP:port.',
    p2pWorks: false,
    stunWorks: false,
    detail:
      'The port STUN sees (talking to the STUN server) is different from the port your peer would need. Peer B tries the STUN-reported port but hits the wrong mapping. ICE hole-punching fails. TURN relay is the only solution. Common on enterprise networks and 4G/5G.',
    externalLabel: 'Wrong port! ✗',
  },
};

const STEPS: { from: string; to: string; label: string; reverse?: boolean }[] = [];

export function NatTypeExplorer() {
  const [selected, setSelected] = useState<NatType>('full-cone');
  const [key, setKey] = useState(0);

  const nat = NAT_TYPES[selected];

  function select(t: NatType) {
    setSelected(t);
    setKey(k => k + 1);
  }

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      <p className="mb-4 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        NAT type explorer
      </p>

      {/* Type selector */}
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(Object.keys(NAT_TYPES) as NatType[]).map(t => (
          <button
            key={t}
            type="button"
            onClick={() => select(t)}
            className={cn(
              'flex flex-col items-start rounded-lg border p-3 text-left transition-colors',
              selected === t
                ? NAT_TYPES[t].p2pWorks
                  ? 'border-accent/50 bg-accent/10'
                  : 'border-destructive/50 bg-destructive/10'
                : 'border-border hover:border-border/80 hover:bg-muted/30',
            )}
          >
            <span
              className={cn(
                'font-mono text-xs font-semibold',
                selected === t
                  ? NAT_TYPES[t].p2pWorks
                    ? 'text-accent'
                    : 'text-destructive'
                  : 'text-foreground',
              )}
            >
              {NAT_TYPES[t].label}
            </span>
            <span className="mt-0.5 text-[10px] text-muted-foreground">
              {NAT_TYPES[t].subtitle}
            </span>
          </button>
        ))}
      </div>

      {/* Diagram */}
      <div className="rounded-lg border border-border bg-muted/20 p-4">
        <svg
          viewBox="0 0 640 160"
          className="w-full"
          role="img"
          aria-label={`NAT type diagram for ${nat.label}`}
        >
          {/* ── Nodes ── */}
          {/* Internal host */}
          <rect
            x="10"
            y="55"
            width="110"
            height="50"
            rx="8"
            className="fill-panel stroke-border-strong"
            strokeWidth="1.5"
          />
          <text
            x="65"
            y="76"
            textAnchor="middle"
            className="fill-muted-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            Internal Host
          </text>
          <text
            x="65"
            y="90"
            textAnchor="middle"
            className="fill-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            192.168.1.7
          </text>
          <text
            x="65"
            y="103"
            textAnchor="middle"
            className="fill-text-muted"
            fontSize="8"
            fontFamily="monospace"
          >
            :54321
          </text>

          {/* NAT Router */}
          <rect
            x="230"
            y="45"
            width="120"
            height="70"
            rx="8"
            className="fill-panel stroke-border-strong"
            strokeWidth="1.5"
          />
          <text
            x="290"
            y="66"
            textAnchor="middle"
            className="fill-muted-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            NAT Router
          </text>
          <text
            x="290"
            y="82"
            textAnchor="middle"
            className="fill-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            203.0.113.1
          </text>
          {/* Port mapping labels */}
          <text
            x="290"
            y="97"
            textAnchor="middle"
            className="fill-success"
            fontSize="8"
            fontFamily="monospace"
          >
            {selected === 'symmetric' ? ':49152 → STUN' : ':49152 (fixed)'}
          </text>
          {selected === 'symmetric' && (
            <text
              x="290"
              y="108"
              textAnchor="middle"
              className="fill-danger"
              fontSize="8"
              fontFamily="monospace"
            >
              :49153 → Peer
            </text>
          )}

          {/* External peer */}
          <rect
            x="500"
            y="55"
            width="120"
            height="50"
            rx="8"
            className={
              nat.p2pWorks
                ? 'fill-success/15 stroke-success'
                : 'fill-destructive/15 stroke-destructive'
            }
            strokeWidth="1.5"
          />
          <text
            x="560"
            y="76"
            textAnchor="middle"
            className="fill-muted-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            Peer B
          </text>
          <text
            x="560"
            y="90"
            textAnchor="middle"
            className="fill-foreground"
            fontSize="9"
            fontFamily="monospace"
          >
            8.8.8.8:5000
          </text>
          <text
            x="560"
            y="103"
            textAnchor="middle"
            className={nat.p2pWorks ? 'fill-success' : 'fill-danger'}
            fontSize="8"
            fontFamily="monospace"
          >
            {nat.externalLabel}
          </text>

          {/* ── Arrows: internal → NAT ── */}
          <defs>
            <marker id="arr-g" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="var(--success)" />
            </marker>
            <marker id="arr-r" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="var(--danger)" />
            </marker>
            <marker id="arr-b" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="var(--info)" />
            </marker>
          </defs>

          {/* Internal → NAT outbound arrow */}
          <motion.path
            key={`out-${key}`}
            d="M120,80 L228,80"
            stroke="var(--success)"
            strokeWidth="1.5"
            fill="none"
            markerEnd="url(#arr-g)"
            strokeDasharray="6 3"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
          />

          {/* NAT → External */}
          <motion.path
            key={`nat-ext-${key}`}
            d="M352,72 L498,72"
            stroke="var(--success)"
            strokeWidth="1.5"
            fill="none"
            markerEnd="url(#arr-g)"
            strokeDasharray="6 3"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.7 }}
          />

          {/* External → NAT return (conditional) */}
          {nat.p2pWorks ? (
            <motion.path
              key={`return-${key}`}
              d="M498,88 L352,88"
              stroke="var(--info)"
              strokeWidth="1.5"
              fill="none"
              markerEnd="url(#arr-b)"
              strokeDasharray="6 3"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.5, delay: 1.3 }}
            />
          ) : (
            <>
              <motion.path
                key={`return-fail-${key}`}
                d="M498,88 L400,88"
                stroke="var(--danger)"
                strokeWidth="1.5"
                fill="none"
                strokeDasharray="4 3"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.4, delay: 1.3 }}
              />
              {/* X mark */}
              <motion.text
                key={`x-${key}`}
                x="390"
                y="84"
                textAnchor="middle"
                className="fill-danger"
                fontSize="14"
                fontWeight="bold"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 1.8 }}
              >
                ✗
              </motion.text>
            </>
          )}

          {/* NAT → Internal return */}
          {nat.p2pWorks && (
            <motion.path
              key={`internal-${key}`}
              d="M228,88 L120,88"
              stroke="var(--info)"
              strokeWidth="1.5"
              fill="none"
              markerEnd="url(#arr-b)"
              strokeDasharray="6 3"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.5, delay: 1.9 }}
            />
          )}

          {/* Labels */}
          <text
            x="174"
            y="68"
            textAnchor="middle"
            className="fill-text-muted"
            fontSize="8"
            fontFamily="monospace"
          >
            outbound
          </text>
          <text
            x="425"
            y="68"
            textAnchor="middle"
            className="fill-text-muted"
            fontSize="8"
            fontFamily="monospace"
          >
            {selected === 'symmetric' ? 'wrong port!' : 'to peer'}
          </text>
          {nat.p2pWorks && (
            <text
              x="425"
              y="100"
              textAnchor="middle"
              className="fill-text-muted"
              fontSize="8"
              fontFamily="monospace"
            >
              reply
            </text>
          )}
        </svg>
      </div>

      {/* Detail */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selected}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2 }}
          className="mt-4 space-y-2"
        >
          <p className="font-mono text-[11px] text-accent">{nat.rule}</p>
          <p className="text-sm text-secondary-foreground leading-relaxed">{nat.detail}</p>

          <div className="flex gap-4 pt-1">
            <span
              className={cn(
                'flex items-center gap-1.5 font-mono text-xs',
                nat.stunWorks ? 'text-accent' : 'text-destructive',
              )}
            >
              <span>{nat.stunWorks ? '✓' : '✗'}</span>
              STUN works
            </span>
            <span
              className={cn(
                'flex items-center gap-1.5 font-mono text-xs',
                nat.p2pWorks ? 'text-accent' : 'text-destructive',
              )}
            >
              <span>{nat.p2pWorks ? '✓' : '✗'}</span>
              P2P without TURN
            </span>
            <span className="flex items-center gap-1.5 font-mono text-xs text-accent">
              <span>✓</span>
              TURN always works
            </span>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
