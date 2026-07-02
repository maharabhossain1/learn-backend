'use client';

import { Send } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

type OsiLayer = {
  n: number;
  name: string;
  pdu: string;
  header: string | null;
  color: string;
  summary: string;
  protocols: string[];
  analogy: string;
};

const LAYERS: OsiLayer[] = [
  {
    n: 7,
    name: 'Application',
    pdu: 'Data',
    header: 'HTTP',
    color: 'bg-violet-500/15 border-violet-400/40 text-violet-300',
    summary:
      'Where your code lives. The browser builds an HTTP request; your backend parses it. This layer defines what the data means.',
    protocols: ['HTTP', 'DNS', 'SMTP', 'SSH', 'gRPC'],
    analogy: 'Writing the letter itself.',
  },
  {
    n: 6,
    name: 'Presentation',
    pdu: 'Data',
    header: 'TLS',
    color: 'bg-purple-500/15 border-purple-400/40 text-purple-300',
    summary:
      'Translates and protects: encryption (TLS), compression, encodings (UTF-8, JSON serialization). Makes bytes universally readable — or unreadable to snoopers.',
    protocols: ['TLS', 'JPEG', 'UTF-8'],
    analogy: 'Translating the letter and sealing the envelope.',
  },
  {
    n: 5,
    name: 'Session',
    pdu: 'Data',
    header: null,
    color: 'bg-fuchsia-500/15 border-fuchsia-400/40 text-fuchsia-300',
    summary:
      'Opens, manages and tears down conversations between machines. In modern stacks this mostly lives inside TLS and the app layer.',
    protocols: ['RPC session', 'NetBIOS'],
    analogy: 'The ongoing correspondence between two pen pals.',
  },
  {
    n: 4,
    name: 'Transport',
    pdu: 'Segment',
    header: 'TCP',
    color: 'bg-sky-500/15 border-sky-400/40 text-sky-300',
    summary:
      'End-to-end delivery between processes, addressed by port. TCP adds reliability and ordering; UDP just fires datagrams. Your backend listens here: port 8000.',
    protocols: ['TCP', 'UDP', 'QUIC'],
    analogy: 'Registered mail with delivery receipts — or a postcard.',
  },
  {
    n: 3,
    name: 'Network',
    pdu: 'Packet',
    header: 'IP',
    color: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
    summary:
      'Machine-to-machine addressing and routing across networks. Every hop — your router, your ISP, a backbone router — reads the IP header to forward the packet.',
    protocols: ['IPv4', 'IPv6', 'ICMP', 'BGP'],
    analogy: 'The postal system routing by street address.',
  },
  {
    n: 2,
    name: 'Data Link',
    pdu: 'Frame',
    header: 'ETH',
    color: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
    summary:
      'Delivery on one local network segment, addressed by MAC. Ethernet frames, Wi-Fi frames, ARP resolving IP → MAC. Switches live here.',
    protocols: ['Ethernet', 'Wi-Fi', 'ARP'],
    analogy: 'The mail truck driving your specific street.',
  },
  {
    n: 1,
    name: 'Physical',
    pdu: 'Bits',
    header: null,
    color: 'bg-orange-500/15 border-orange-400/40 text-orange-300',
    summary:
      'Raw 1s and 0s as electrical signals, light pulses, or radio waves. Cables, fiber, antennas, voltages.',
    protocols: ['Copper', 'Fiber', 'Radio'],
    analogy: 'The road itself.',
  },
];

export function OsiStack() {
  const [selected, setSelected] = useState<OsiLayer>(LAYERS[3]);
  // animStep: -1 idle; 0..6 = encapsulating at LAYERS[animStep]
  const [animStep, setAnimStep] = useState(-1);
  const animating = animStep >= 0;

  useEffect(() => {
    if (!animating) return;
    if (animStep >= LAYERS.length) {
      const t = setTimeout(() => setAnimStep(-1), 1600);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setAnimStep(s => s + 1), 900);
    return () => clearTimeout(t);
  }, [animStep, animating]);

  const wrapped = LAYERS.slice(0, Math.min(animStep + 1, LAYERS.length))
    .filter(l => l.header)
    .map(l => l.header as string);

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* Layer stack */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between px-1">
          <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            7 layers — click any
          </span>
          <button
            type="button"
            onClick={() => setAnimStep(0)}
            disabled={animating}
            className="flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Send className="size-3" />
            Send data
          </button>
        </div>
        <ul className="space-y-1.5">
          {LAYERS.map((layer, i) => {
            const isSelected = selected.n === layer.n && !animating;
            const isAnimActive = animStep === i;
            return (
              <li key={layer.n}>
                <button
                  type="button"
                  onClick={() => setSelected(layer)}
                  aria-pressed={isSelected}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 text-left transition-all duration-200',
                    layer.color,
                    isSelected || isAnimActive
                      ? 'scale-[1.02] border-current shadow-[0_0_20px_-6px] shadow-current'
                      : 'opacity-80 hover:opacity-100',
                  )}
                >
                  <span className="font-mono text-lg font-bold tabular-nums">{layer.n}</span>
                  <span className="flex-1 text-sm font-semibold text-foreground">{layer.name}</span>
                  <span className="font-mono text-[11px] tracking-wide opacity-90">
                    {layer.pdu}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Detail / encapsulation panel */}
      <div className="flex flex-col rounded-xl border border-border bg-card p-6">
        {animating ? (
          <div className="flex flex-1 flex-col">
            <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              Encapsulation
            </span>
            <p className="mt-2 text-sm text-secondary-foreground">
              {animStep < LAYERS.length
                ? `Layer ${LAYERS[animStep].n} — ${LAYERS[animStep].name} ${
                    LAYERS[animStep].header
                      ? `wraps the data in a ${LAYERS[animStep].header} header.`
                      : 'passes the data along.'
                  }`
                : 'Done — raw bits hit the wire. The receiver unwraps each header in reverse.'}
            </p>
            <div className="flex flex-1 items-center justify-center py-8">
              <div className="flex items-center">
                <AnimatePresence>
                  {[...wrapped].reverse().map(h => (
                    <motion.span
                      key={h}
                      initial={{ opacity: 0, scale: 0.7, x: -8 }}
                      animate={{ opacity: 1, scale: 1, x: 0 }}
                      transition={{ duration: 0.3, ease: 'easeOut' }}
                      className="rounded-l-md border border-r-0 border-border bg-muted px-2.5 py-3 font-mono text-xs font-semibold text-accent first:rounded-l-md"
                    >
                      {h}
                    </motion.span>
                  ))}
                </AnimatePresence>
                <span className="rounded-r-md border border-secondary bg-secondary/40 px-4 py-3 font-mono text-xs font-semibold">
                  “GET /api/users”
                </span>
              </div>
            </div>
            <p className="text-center font-mono text-xs text-muted-foreground">
              headers stack up as data descends the layers
            </p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={selected.n}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex flex-1 flex-col"
            >
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-4xl font-bold text-accent tabular-nums">
                  L{selected.n}
                </span>
                <h3 className="text-xl font-semibold">{selected.name}</h3>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-secondary-foreground">
                {selected.summary}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {selected.protocols.map(p => (
                  <span
                    key={p}
                    className="rounded border border-border bg-muted px-2 py-1 font-mono text-xs text-muted-foreground"
                  >
                    {p}
                  </span>
                ))}
              </div>
              <div className="mt-auto pt-6">
                <p className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground italic">
                  {selected.analogy}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
