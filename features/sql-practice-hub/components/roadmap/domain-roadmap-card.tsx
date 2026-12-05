import { Lock } from 'lucide-react';
import Link from 'next/link';

import { Card } from '@/components/ui/card';
import { TierProgressRow } from '@/features/sql-practice-hub/components/roadmap/tier-progress-row';
import type { RoadmapDomain } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

interface DomainRoadmapCardProps {
  domain: RoadmapDomain;
  previousDomainName: string | null;
}

export function DomainRoadmapCard({ domain, previousDomainName }: DomainRoadmapCardProps) {
  const locked = !domain.is_unlocked;

  return (
    <Card
      className={cn(
        'flex flex-col gap-4 p-5 transition-colors',
        locked ? 'opacity-50' : 'hover:border-accent/40',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          {locked ? (
            <h2 className="font-semibold text-muted-foreground">{domain.name}</h2>
          ) : (
            <Link
              href={`/practice/domains/${domain.slug}`}
              className="font-semibold transition-colors hover:text-accent"
            >
              {domain.name}
            </Link>
          )}
          <p className="font-mono text-xs text-muted-foreground">
            {domain.solved} / {domain.total} solved
          </p>
        </div>
        {locked && (
          <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs text-muted-foreground">
            <Lock className="size-3.5 shrink-0" aria-hidden />
            {previousDomainName ? `Finish ${previousDomainName} to unlock` : 'Locked'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {domain.tiers.map(tier => (
          <TierProgressRow
            key={tier.difficulty}
            tier={tier}
            href={`/practice/domains/${domain.slug}/${tier.difficulty}`}
          />
        ))}
      </div>
    </Card>
  );
}
