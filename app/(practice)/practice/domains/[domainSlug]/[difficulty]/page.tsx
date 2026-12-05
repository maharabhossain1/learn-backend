import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';

import { Separator } from '@/components/ui/separator';
import { getQuestions, getRoadmap, getTopics } from '@/features/sql-practice-hub/api-client';
import { QuestionFilters } from '@/features/sql-practice-hub/components/question-filters';
import { QuestionList } from '@/features/sql-practice-hub/components/question-list';
import type { Difficulty, Language } from '@/features/sql-practice-hub/types';

const DIFFICULTIES: Difficulty[] = ['basic', 'intermediate', 'advanced'];

type RawSearchParams = Record<string, string | string[] | undefined>;

function toParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeParams(raw: RawSearchParams): Record<string, string | undefined> {
  return {
    topic: toParam(raw.topic),
    language: toParam(raw.language),
    q: toParam(raw.q),
    page: toParam(raw.page),
  };
}

interface TierPageProps {
  params: Promise<{ domainSlug: string; difficulty: string }>;
  searchParams: Promise<RawSearchParams>;
}

export async function generateMetadata({ params }: TierPageProps): Promise<Metadata> {
  const { domainSlug, difficulty } = await params;
  const roadmap = await getRoadmap();
  const domain = roadmap.find(entry => entry.slug === domainSlug);
  return { title: domain ? `${domain.name} · ${difficulty}` : 'Practice' };
}

export default async function TierPage({ params, searchParams }: TierPageProps) {
  const { domainSlug, difficulty } = await params;
  const rawParams = normalizeParams(await searchParams);

  if (!DIFFICULTIES.includes(difficulty as Difficulty)) notFound();

  const roadmap = await getRoadmap();
  const domain = roadmap.find(entry => entry.slug === domainSlug);
  if (!domain) notFound();

  const tier = domain.tiers.find(entry => entry.difficulty === difficulty);
  if (!tier) notFound();
  if (!domain.is_unlocked || !tier.is_unlocked) redirect(`/practice/domains/${domainSlug}`);

  const [topicsRes, questions] = await Promise.all([
    getTopics(),
    getQuestions({
      domain: domainSlug,
      difficulty: difficulty as Difficulty,
      topic: rawParams.topic,
      language: rawParams.language as Language | undefined,
      q: rawParams.q,
      page: rawParams.page ? Number(rawParams.page) : undefined,
    }),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={`/practice/domains/${domainSlug}`}
        className="inline-flex items-center gap-1.5 self-start font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to {domain.name}
      </Link>

      <div className="rounded-xl border border-border bg-card p-5">
        <h1 className="text-2xl font-semibold capitalize">
          {domain.name} · {difficulty}
        </h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-success">{tier.solved}</span>
          {' / '}
          {tier.total} solved in this tier.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 lg:sticky lg:top-6 lg:self-start">
          <span className="font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Filters
          </span>
          <Separator />
          <Suspense>
            <QuestionFilters topics={topicsRes.results} showDifficultyFilter={false} />
          </Suspense>
        </aside>

        <div className="min-w-0">
          <QuestionList questions={questions} currentParams={rawParams} />
        </div>
      </div>
    </div>
  );
}
