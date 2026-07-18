import { Suspense } from 'react';

import { Separator } from '@/components/ui/separator';
import {
  getAttempts,
  getDomains,
  getProgress,
  getQuestions,
  getTopics,
} from '@/features/sql-practice-hub/api-client';
import { DomainBrowser } from '@/features/sql-practice-hub/components/domain-browser';
import { ProgressPanel } from '@/features/sql-practice-hub/components/progress-panel';
import { QuestionFilters } from '@/features/sql-practice-hub/components/question-filters';
import { QuestionList } from '@/features/sql-practice-hub/components/question-list';
import type { Difficulty } from '@/features/sql-practice-hub/types';

type RawSearchParams = Record<string, string | string[] | undefined>;

function toParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeParams(raw: RawSearchParams): Record<string, string | undefined> {
  return {
    domain: toParam(raw.domain),
    difficulty: toParam(raw.difficulty),
    topic: toParam(raw.topic),
    q: toParam(raw.q),
    page: toParam(raw.page),
  };
}

interface PracticePageProps {
  searchParams: Promise<RawSearchParams>;
}

export default async function PracticePage({ searchParams }: PracticePageProps) {
  const params = normalizeParams(await searchParams);

  const [domainsRes, topicsRes, questions, progress, attemptsRes] = await Promise.all([
    getDomains(),
    getTopics(),
    getQuestions({
      domain: params.domain,
      difficulty: params.difficulty as Difficulty | undefined,
      topic: params.topic,
      q: params.q,
      page: params.page ? Number(params.page) : undefined,
    }),
    getProgress(),
    getAttempts(),
  ]);

  const solvedPercent =
    progress.total > 0 ? Math.round((progress.solved / progress.total) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-4">
          <div
            className="relative size-14 shrink-0 rounded-full"
            style={{
              background: `conic-gradient(var(--accent) ${solvedPercent * 3.6}deg, var(--muted) 0deg)`,
            }}
            aria-hidden
          >
            <div className="absolute inset-0.75 flex items-center justify-center rounded-full bg-card">
              <span className="font-mono text-xs font-semibold text-accent">{solvedPercent}%</span>
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-semibold">Practice</h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-success">{progress.solved}</span>
              {' / '}
              {progress.total} solved · Browse domains, pick a question, write SQL.
            </p>
          </div>
        </div>
        <ProgressPanel progress={progress} attempts={attemptsRes.results} />
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <DomainBrowser domains={domainsRes.results} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 lg:sticky lg:top-6 lg:self-start">
          <span className="font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Filters
          </span>
          <Separator />
          <Suspense>
            <QuestionFilters topics={topicsRes.results} />
          </Suspense>
        </aside>

        <div className="min-w-0">
          <QuestionList questions={questions} currentParams={params} />
        </div>
      </div>
    </div>
  );
}
