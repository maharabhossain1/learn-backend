import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { getRoadmap } from '@/features/sql-practice-hub/api-client';
import { DomainSchemaButton } from '@/features/sql-practice-hub/components/domain-schema-button';
import { TierProgressRow } from '@/features/sql-practice-hub/components/roadmap/tier-progress-row';

interface DomainRoadmapPageProps {
  params: Promise<{ domainSlug: string }>;
}

export async function generateMetadata({ params }: DomainRoadmapPageProps): Promise<Metadata> {
  const { domainSlug } = await params;
  const roadmap = await getRoadmap();
  const domain = roadmap.find(entry => entry.slug === domainSlug);
  return { title: domain?.name ?? 'Practice' };
}

export default async function DomainRoadmapPage({ params }: DomainRoadmapPageProps) {
  const { domainSlug } = await params;
  const roadmap = await getRoadmap();
  const domain = roadmap.find(entry => entry.slug === domainSlug);

  if (!domain) notFound();
  if (!domain.is_unlocked) redirect('/practice');

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/practice"
        className="inline-flex items-center gap-1.5 self-start font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to roadmap
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5">
        <div>
          <h1 className="text-2xl font-semibold">{domain.name}</h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-success">{domain.solved}</span>
            {' / '}
            {domain.total} solved · Clear a tier to unlock the next.
          </p>
        </div>
        <DomainSchemaButton domainSlug={domain.slug} domainName={domain.name} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {domain.tiers.map(tier => (
          <TierProgressRow
            key={tier.difficulty}
            tier={tier}
            href={`/practice/domains/${domain.slug}/${tier.difficulty}`}
          />
        ))}
      </div>
    </div>
  );
}
