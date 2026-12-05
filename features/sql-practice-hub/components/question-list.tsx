import { CheckCircle2, ChevronLeft, ChevronRight, FileQuestion, Lock } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  DIFFICULTY_DOT_CLASS,
  DIFFICULTY_TEXT_CLASS,
} from '@/features/sql-practice-hub/difficulty-styles';
import type { Paginated, QuestionListItem } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

const MAX_VISIBLE_TOPICS = 3;

function buildPageHref(currentParams: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(currentParams)) {
    if (key === 'page' || !value) continue;
    params.set(key, value);
  }
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `?${query}` : '?';
}

interface QuestionListProps {
  currentParams: Record<string, string | undefined>;
  questions: Paginated<QuestionListItem>;
}

export function QuestionList({ questions, currentParams }: QuestionListProps) {
  const currentPage = Number(currentParams.page ?? '1') || 1;

  if (questions.results.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-10 text-center">
        <FileQuestion className="size-6 text-muted-foreground" aria-hidden />
        <p className="font-mono text-sm text-muted-foreground">No questions match these filters.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-xs text-muted-foreground">
        {questions.count} question{questions.count === 1 ? '' : 's'}
      </p>

      <ul className="flex flex-col gap-2.5">
        {questions.results.map(question => {
          const visibleTopics = question.topics.slice(0, MAX_VISIBLE_TOPICS);
          const remainingTopics = question.topics.length - visibleTopics.length;
          const locked = !question.is_unlocked;

          const card = (
            <Card
              className={cn(
                'group relative flex flex-col gap-2 p-4 transition-all',
                locked
                  ? 'opacity-50'
                  : 'hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/10',
              )}
            >
              {locked && (
                <Lock
                  className="absolute top-3 right-3 size-3.5 text-muted-foreground"
                  aria-label="Locked"
                />
              )}
              <div className="flex items-center gap-1.5 font-mono text-[11px] tracking-wide uppercase">
                <span
                  className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    DIFFICULTY_DOT_CLASS[question.difficulty],
                  )}
                  aria-hidden
                />
                <span className={cn('capitalize', DIFFICULTY_TEXT_CLASS[question.difficulty])}>
                  {question.difficulty}
                </span>
                <span className="text-muted-foreground/50">·</span>
                <span className="min-w-0 truncate text-muted-foreground">
                  {question.domain.name}
                </span>
                {question.is_solved && (
                  <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-label="Solved" />
                )}
                {question.available_languages.includes('orm') && (
                  <Badge
                    variant="outline"
                    className="shrink-0 border-accent/40 px-1.5 py-0 text-[10px] text-accent normal-case"
                  >
                    Django ORM
                  </Badge>
                )}
              </div>

              <h3 className="font-semibold leading-snug transition-colors group-hover:text-accent">
                {question.title}
              </h3>

              {question.topics.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {visibleTopics.map(topic => (
                    <Badge key={topic.id} variant="secondary" className="text-[11px]">
                      {topic.name}
                    </Badge>
                  ))}
                  {remainingTopics > 0 && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      +{remainingTopics} more
                    </span>
                  )}
                </div>
              )}
            </Card>
          );

          return (
            <li key={question.id}>
              {locked ? (
                <div
                  aria-disabled="true"
                  className="cursor-not-allowed"
                  title="Solve earlier questions in this tier to unlock"
                >
                  {card}
                </div>
              ) : (
                <Link href={`/practice/${question.slug}`}>{card}</Link>
              )}
            </li>
          );
        })}
      </ul>

      {(questions.previous || questions.next) && (
        <div className="mt-2 flex items-center justify-between gap-3">
          {questions.previous ? (
            <Link
              href={buildPageHref(currentParams, currentPage - 1)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent"
            >
              <ChevronLeft className="size-3.5" aria-hidden />
              Previous
            </Link>
          ) : (
            <span />
          )}

          <span className="font-mono text-xs text-muted-foreground">Page {currentPage}</span>

          {questions.next ? (
            <Link
              href={buildPageHref(currentParams, currentPage + 1)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent"
            >
              Next
              <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
