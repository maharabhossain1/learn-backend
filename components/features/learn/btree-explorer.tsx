'use client';

import { ChevronRight, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

/**
 * A fixed 3-level B-tree over integer keys. Pick a lookup (or the range scan)
 * and step through exactly the pages PostgreSQL would touch.
 */

const ROOT = [40, 80]; // children: <40, 40–79, >=80
const BRANCHES = [
  [12, 25], // children: <12, 12–24, >=25
  [52, 66],
  [86, 93],
];
const LEAVES = [
  [2, 5, 9],
  [12, 18, 22],
  [25, 31, 38],
  [40, 44, 49],
  [52, 58, 63],
  [66, 71, 77],
  [80, 82, 85],
  [86, 89, 91],
  [93, 97, 99],
];

type Mission = { kind: 'lookup'; target: number } | { kind: 'range'; from: number; to: number };

const MISSIONS: Array<{ label: string; mission: Mission }> = [
  { label: 'WHERE k = 18', mission: { kind: 'lookup', target: 18 } },
  { label: 'WHERE k = 63', mission: { kind: 'lookup', target: 63 } },
  { label: 'WHERE k = 45', mission: { kind: 'lookup', target: 45 } },
  { label: 'WHERE k BETWEEN 44 AND 71', mission: { kind: 'range', from: 44, to: 71 } },
];

function childOf(keys: number[], target: number): number {
  if (target < keys[0]) return 0;
  if (target < keys[1]) return 1;
  return 2;
}

type Step = {
  // highlighted pages after this step
  root: boolean;
  branch: number | null;
  leaves: number[];
  text: string;
};

function buildSteps(m: Mission): Step[] {
  const target = m.kind === 'lookup' ? m.target : m.from;
  const b = childOf(ROOT, target);
  const l = b * 3 + childOf(BRANCHES[b], target);
  const rootText = `Read the ROOT page (1 page). Keys [${ROOT.join(', ')}]: ${target} ${
    target < ROOT[0] ? `< ${ROOT[0]} → follow the left pointer` : ''
  }${target >= ROOT[0] && target < ROOT[1] ? `is between ${ROOT[0]} and ${ROOT[1]} → follow the middle pointer` : ''}${
    target >= ROOT[1] ? `>= ${ROOT[1]} → follow the right pointer` : ''
  }.`;
  const branchText = `Read one BRANCH page (2nd page). Keys [${BRANCHES[b].join(', ')}] narrow ${target} down to a single leaf. Every lookup in this tree costs the same number of page reads — that is the whole point of a balanced tree.`;

  const steps: Step[] = [
    { root: true, branch: null, leaves: [], text: rootText },
    { root: true, branch: b, leaves: [], text: branchText },
  ];

  if (m.kind === 'lookup') {
    const found = LEAVES[l].includes(m.target);
    steps.push({
      root: true,
      branch: b,
      leaves: [l],
      text: found
        ? `Read the LEAF page (3rd page). Keys [${LEAVES[l].join(', ')}] — found ${m.target}. The leaf entry holds a TID (page, offset) pointing at the heap row; one more page read fetches the actual row. Total: ~4 page reads, whether the table has 1 thousand or 100 million rows.`
        : `Read the LEAF page (3rd page). Keys [${LEAVES[l].join(', ')}] — ${m.target} is NOT here, and this is the only leaf it could be in. The index proves absence as cheaply as presence: still just 3 page reads to answer "no such row".`,
    });
  } else {
    const lastLeaf = 3 * childOf(ROOT, m.to) + childOf(BRANCHES[childOf(ROOT, m.to)], m.to);
    steps.push({
      root: true,
      branch: b,
      leaves: [l],
      text: `Read the leaf containing ${m.from}. Now the tree walk is over — leaves are chained in a doubly-linked list, so the rest of the range never touches root or branches.`,
    });
    for (let leaf = l + 1; leaf <= lastLeaf; leaf++) {
      steps.push({
        root: true,
        branch: b,
        leaves: Array.from({ length: leaf - l + 1 }, (_, i) => l + i),
        text: `Follow the leaf's right-sibling pointer to the next leaf [${LEAVES[leaf].join(', ')}], collecting every key ≤ ${m.to}. This linked-list walk is why B-trees serve range scans and ORDER BY — hash indexes cannot do this.`,
      });
    }
  }
  return steps;
}

function Node({
  keys,
  highlighted,
  dimmed,
}: {
  keys: number[];
  highlighted: boolean;
  dimmed: boolean;
}) {
  return (
    <motion.div
      animate={{ opacity: dimmed ? 0.35 : 1 }}
      className={cn(
        'flex gap-1 rounded-md border px-1.5 py-1 font-mono text-[11px] transition-colors',
        highlighted
          ? 'border-accent bg-accent/10 text-accent shadow-[0_0_12px_-4px] shadow-accent/40'
          : 'border-border bg-muted/40 text-muted-foreground',
      )}
    >
      {keys.map(k => (
        <span key={k} className="rounded-sm px-1 tabular-nums">
          {k}
        </span>
      ))}
    </motion.div>
  );
}

export function BtreeExplorer({ title }: { title: string }) {
  const [missionIdx, setMissionIdx] = useState<number | null>(null);
  const [step, setStep] = useState(0);

  const steps = missionIdx === null ? null : buildSteps(MISSIONS[missionIdx].mission);
  const state = steps ? steps[step] : null;

  const pick = (i: number) => {
    setMissionIdx(i);
    setStep(0);
  };

  return (
    <figure className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          {title}
        </span>
        {steps && (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {step + 1}/{steps.length} · pages read: {step + 1}
          </span>
        )}
      </figcaption>

      {/* Mission picker */}
      <div className="flex flex-wrap gap-2 border-b border-border px-5 py-3">
        {MISSIONS.map((m, i) => (
          <button
            key={m.label}
            type="button"
            onClick={() => pick(i)}
            className={cn(
              'cursor-pointer rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
              missionIdx === i
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Tree */}
      <div className="overflow-x-auto px-5 py-6">
        <div className="flex min-w-[540px] flex-col items-center gap-5">
          <Node keys={ROOT} highlighted={!!state?.root} dimmed={!!state && !state.root} />
          <div className="flex w-full justify-around">
            {BRANCHES.map((keys, b) => (
              <Node
                key={b}
                keys={keys}
                highlighted={state?.branch === b}
                dimmed={!!state && state.branch !== b}
              />
            ))}
          </div>
          <div className="flex w-full items-center justify-between gap-1">
            {LEAVES.map((keys, l) => (
              <div key={l} className="flex items-center gap-1">
                <Node
                  keys={keys}
                  highlighted={!!state?.leaves.includes(l)}
                  dimmed={!!state && state.leaves.length > 0 && !state.leaves.includes(l)}
                />
                {l < LEAVES.length - 1 && (
                  <span className="text-[10px] text-muted-foreground" aria-hidden>
                    ↔
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
            root · branches · leaves (doubly-linked list)
          </p>
        </div>
      </div>

      {/* Commentary */}
      <div className="min-h-[88px] border-t border-border bg-muted/40 px-5 py-4">
        <p className="text-sm leading-relaxed text-secondary-foreground" aria-live="polite">
          {state
            ? state.text
            : 'Pick a query above, then step through exactly the pages PostgreSQL reads. Watch the page counter — it barely moves.'}
        </p>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={() => {
            setMissionIdx(null);
            setStep(0);
          }}
          className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Reset"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setStep(s => (steps ? Math.min(steps.length - 1, s + 1) : 0))}
          disabled={!steps || step >= steps.length - 1}
          className="ml-auto flex h-9 cursor-pointer items-center gap-2 rounded-md bg-accent px-4 font-mono text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          Read next page
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </figure>
  );
}
