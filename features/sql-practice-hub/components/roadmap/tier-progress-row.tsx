import { Lock } from 'lucide-react';
import Link from 'next/link';

import {
  DIFFICULTY_DOT_CLASS,
  DIFFICULTY_TEXT_CLASS,
} from '@/features/sql-practice-hub/difficulty-styles';
import type { RoadmapTier } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

interface TierProgressRowProps {
  tier: RoadmapTier;
  href: string;
}

export function TierProgressRow({ tier, href }: TierProgressRowProps) {
  const percent = tier.total > 0 ? (tier.solved / tier.total) * 100 : 0;
  const locked = !tier.is_unlocked;

  const content = (
    <div
      className={cn(
        'flex flex-col gap-1.5 rounded-md border border-border p-3 transition-colors',
        locked ? 'opacity-50' : 'hover:border-accent/40',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[11px] tracking-wide uppercase">
          <span
            className={cn('size-1.5 shrink-0 rounded-full', DIFFICULTY_DOT_CLASS[tier.difficulty])}
            aria-hidden
          />
          <span className={cn('capitalize', DIFFICULTY_TEXT_CLASS[tier.difficulty])}>
            {tier.difficulty}
          </span>
        </div>
        {locked ? (
          <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">
            {tier.solved}/{tier.total}
          </span>
        )}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );

  if (locked) {
    return (
      <div
        aria-disabled="true"
        className="cursor-not-allowed"
        title="Solve the previous tier to unlock"
      >
        {content}
      </div>
    );
  }

  return <Link href={href}>{content}</Link>;
}
