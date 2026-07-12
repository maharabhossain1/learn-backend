'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

type Proto = 'TCP' | 'UDP' | 'any';
type Action = 'ACCEPT' | 'DROP';

type Rule = {
  id: number;
  proto: Proto;
  source: string;
  destPort: number | 'any';
  action: Action;
  comment: string;
};

type Packet = {
  label: string;
  proto: 'TCP' | 'UDP';
  sourceIp: string;
  destPort: number;
};

const RULE_SETS: Record<string, { name: string; description: string; rules: Rule[] }> = {
  web: {
    name: 'Web Server',
    description: 'nginx + gunicorn: SSH + HTTP/S only',
    rules: [
      {
        id: 1,
        proto: 'any',
        source: 'any',
        destPort: 'any',
        action: 'ACCEPT',
        comment: 'ESTABLISHED,RELATED — return traffic for outbound',
      },
      { id: 2, proto: 'TCP', source: 'any', destPort: 22, action: 'ACCEPT', comment: 'SSH' },
      { id: 3, proto: 'TCP', source: 'any', destPort: 80, action: 'ACCEPT', comment: 'HTTP' },
      { id: 4, proto: 'TCP', source: 'any', destPort: 443, action: 'ACCEPT', comment: 'HTTPS' },
      {
        id: 5,
        proto: 'any',
        source: 'any',
        destPort: 'any',
        action: 'DROP',
        comment: 'Default policy',
      },
    ],
  },
  db: {
    name: 'Database',
    description: 'PostgreSQL — private network only',
    rules: [
      {
        id: 1,
        proto: 'any',
        source: 'any',
        destPort: 'any',
        action: 'ACCEPT',
        comment: 'ESTABLISHED,RELATED',
      },
      {
        id: 2,
        proto: 'TCP',
        source: '10.0.0.0/8',
        destPort: 22,
        action: 'ACCEPT',
        comment: 'SSH from private network',
      },
      {
        id: 3,
        proto: 'TCP',
        source: '10.0.0.0/8',
        destPort: 5432,
        action: 'ACCEPT',
        comment: 'PostgreSQL from private network',
      },
      {
        id: 4,
        proto: 'any',
        source: 'any',
        destPort: 'any',
        action: 'DROP',
        comment: 'Default DROP',
      },
    ],
  },
  bastion: {
    name: 'Bastion Host',
    description: 'Jump box — SSH only, from anywhere',
    rules: [
      {
        id: 1,
        proto: 'any',
        source: 'any',
        destPort: 'any',
        action: 'ACCEPT',
        comment: 'ESTABLISHED,RELATED',
      },
      {
        id: 2,
        proto: 'TCP',
        source: 'any',
        destPort: 22,
        action: 'ACCEPT',
        comment: 'SSH — single entry point',
      },
      {
        id: 3,
        proto: 'any',
        source: 'any',
        destPort: 'any',
        action: 'DROP',
        comment: 'Default DROP',
      },
    ],
  },
};

const PACKETS: Packet[] = [
  { label: 'HTTPS :443', proto: 'TCP', sourceIp: '5.5.5.5', destPort: 443 },
  { label: 'HTTP :80', proto: 'TCP', sourceIp: '5.5.5.5', destPort: 80 },
  { label: 'SSH :22', proto: 'TCP', sourceIp: '5.5.5.5', destPort: 22 },
  { label: 'DB :5432 (public)', proto: 'TCP', sourceIp: '5.5.5.5', destPort: 5432 },
  { label: 'DB :5432 (internal)', proto: 'TCP', sourceIp: '10.0.1.20', destPort: 5432 },
  { label: 'Port scan :8080', proto: 'TCP', sourceIp: '1.2.3.4', destPort: 8080 },
  { label: 'UDP :53 (DNS)', proto: 'UDP', sourceIp: '8.8.8.8', destPort: 53 },
];

function matchesSource(ruleSource: string, ip: string): boolean {
  if (ruleSource === 'any') return true;
  if (ruleSource.endsWith('/8')) return ip.startsWith(ruleSource.split('.')[0] + '.');
  if (ruleSource.endsWith('/16')) {
    const p = ruleSource.split('.');
    return ip.startsWith(p[0] + '.' + p[1] + '.');
  }
  return ruleSource === ip;
}

function matchesRule(rule: Rule, packet: Packet): boolean {
  // Rule 1 is always ESTABLISHED/RELATED — never matches new inbound connections
  if (rule.id === 1) return false;
  if (rule.proto !== 'any' && rule.proto !== packet.proto) return false;
  if (rule.destPort !== 'any' && rule.destPort !== packet.destPort) return false;
  if (!matchesSource(rule.source, packet.sourceIp)) return false;
  return true;
}

type Phase = 'idle' | 'running' | 'done';

export function FirewallSim() {
  const [preset, setPreset] = useState<keyof typeof RULE_SETS>('web');
  const [packetIdx, setPacketIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [step, setStep] = useState(-1);
  const [verdict, setVerdict] = useState<Action | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rules = RULE_SETS[preset].rules;
  const packet = PACKETS[packetIdx];

  function reset() {
    if (timerRef.current) clearTimeout(timerRef.current);
    setPhase('idle');
    setStep(-1);
    setVerdict(null);
  }

  function evaluate() {
    reset();
    setPhase('running');
    setStep(0);
  }

  useEffect(() => {
    if (phase !== 'running' || step < 0) return;
    if (step >= rules.length) {
      setPhase('done');
      setVerdict('DROP');
      return;
    }
    timerRef.current = setTimeout(() => {
      const rule = rules[step];
      if (matchesRule(rule, packet)) {
        setVerdict(rule.action);
        setPhase('done');
      } else {
        setStep(s => s + 1);
      }
    }, 550);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [phase, step, rules, packet]);

  // Reset when preset or packet changes
  useEffect(() => {
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, packetIdx]);

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-8">
      <p className="mb-5 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        Firewall rule evaluator
      </p>

      {/* Controls */}
      <div className="mb-5 flex flex-wrap gap-4">
        {/* Preset selector */}
        <div className="flex-1 min-w-[200px]">
          <p className="mb-2 font-mono text-[11px] text-muted-foreground">Rule set</p>
          <div className="flex gap-1 flex-wrap">
            {Object.entries(RULE_SETS).map(([key, rs]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={cn(
                  'rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
                  preset === key
                    ? 'border-accent/50 bg-accent/10 text-accent'
                    : 'border-border text-muted-foreground hover:border-accent/40 hover:text-foreground',
                )}
              >
                {rs.name}
              </button>
            ))}
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">
            {RULE_SETS[preset].description}
          </p>
        </div>

        {/* Packet selector */}
        <div className="flex-1 min-w-[200px]">
          <p className="mb-2 font-mono text-[11px] text-muted-foreground">Incoming packet</p>
          <div className="flex flex-wrap gap-1">
            {PACKETS.map((p, i) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setPacketIdx(i)}
                className={cn(
                  'rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
                  packetIdx === i
                    ? 'border-sky-400/50 bg-sky-500/10 text-sky-300'
                    : 'border-border text-muted-foreground hover:border-sky-400/40 hover:text-foreground',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">
            {packet.proto} from {packet.sourceIp} → :{packet.destPort}
          </p>
        </div>
      </div>

      {/* Rule table */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              {['#', 'Proto', 'Source', 'Dest Port', 'Action', 'Comment'].map(h => (
                <th
                  key={h}
                  className="px-3 py-2 text-left font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rules.map((rule, i) => {
              const isCurrent = phase === 'running' && step === i;
              const isMatched =
                phase === 'done' && verdict !== null && matchesRule(rule, packet) && step === -1
                  ? false
                  : phase === 'done' && matchesRule(rule, packet) && rule.id !== 1
                    ? rules.findIndex(r => matchesRule(r, packet) && r.id !== 1) === i
                    : false;

              // Simpler: just highlight the row that caused the verdict
              const isDecisive =
                phase === 'done' &&
                verdict !== null &&
                i === rules.findIndex(r => matchesRule(r, packet) && r.id !== 1);
              const isDefaultDrop =
                phase === 'done' &&
                verdict === 'DROP' &&
                rule.action === 'DROP' &&
                i === rules.length - 1 &&
                rules.findIndex(r => matchesRule(r, packet) && r.id !== 1) === -1 &&
                i === rules.length - 1;

              const highlighted =
                isDecisive ||
                (phase === 'done' &&
                  isDefaultDrop &&
                  i === rules.length - 1 &&
                  verdict === 'DROP' &&
                  rules.findIndex(r => matchesRule(r, packet) && r.id !== 1) === -1);

              return (
                <motion.tr
                  key={rule.id}
                  className={cn(
                    'border-b border-border/40 last:border-0 transition-colors',
                    isCurrent && 'bg-yellow-500/10',
                    highlighted && rule.action === 'ACCEPT' && 'bg-accent/10',
                    highlighted && rule.action === 'DROP' && 'bg-destructive/10',
                  )}
                  animate={isCurrent ? { opacity: [0.6, 1, 0.6] } : { opacity: 1 }}
                  transition={isCurrent ? { duration: 0.5, repeat: Infinity } : {}}
                >
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{rule.id}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {rule.id === 1 ? (
                      <span className="text-muted-foreground">ESTAB.</span>
                    ) : (
                      <span
                        className={
                          rule.proto === 'TCP'
                            ? 'text-sky-300'
                            : rule.proto === 'UDP'
                              ? 'text-purple-300'
                              : 'text-muted-foreground'
                        }
                      >
                        {rule.proto}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-foreground">{rule.source}</td>
                  <td className="px-3 py-2 font-mono text-xs text-foreground">
                    {rule.destPort === 'any' ? (
                      <span className="text-muted-foreground">any</span>
                    ) : (
                      rule.destPort
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs font-semibold">
                    <span className={rule.action === 'ACCEPT' ? 'text-accent' : 'text-destructive'}>
                      {rule.action}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{rule.comment}</td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Evaluate / Reset */}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={phase === 'idle' || phase === 'done' ? evaluate : undefined}
          disabled={phase === 'running'}
          className={cn(
            'rounded-md border px-4 py-2 font-mono text-xs font-semibold transition-colors',
            phase === 'running'
              ? 'cursor-not-allowed border-border text-muted-foreground'
              : 'cursor-pointer border-accent/50 bg-accent/10 text-accent hover:bg-accent/20',
          )}
        >
          {phase === 'running' ? 'Evaluating…' : 'Evaluate packet'}
        </button>
        {phase !== 'idle' && (
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer rounded-md border border-border px-3 py-2 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
          >
            Reset
          </button>
        )}

        {/* Inline verdict */}
        <AnimatePresence>
          {phase === 'done' && verdict && (
            <motion.div
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-4 py-2 font-mono text-sm font-bold',
                verdict === 'ACCEPT'
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-destructive/40 bg-destructive/10 text-destructive',
              )}
            >
              <span>{verdict === 'ACCEPT' ? '✓' : '✗'}</span>
              <span>{verdict}</span>
              <span className="font-normal text-xs opacity-70">
                {verdict === 'ACCEPT'
                  ? '— packet reaches the application'
                  : '— packet silently dropped'}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Rules are evaluated top-to-bottom. First match wins — subsequent rules are never checked.
        The default policy applies only if no rule matches.
      </p>
    </div>
  );
}
