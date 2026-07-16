import { ChevronLeft, ChevronRight, FileQuestion } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { Difficulty, Paginated, QuestionListItem } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

const MAX_VISIBLE_TOPICS = 3;

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  basic: 'border-border bg-muted text-muted-foreground',
  intermediate: 'border-accent/30 bg-accent/10 text-accent',
  advanced: 'border-destructive/30 bg-destructive/10 text-destructive',
};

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

          return (
            <li key={question.id}>
              <Link href={`/practice/${question.slug}`}>
                <Card className="group flex flex-col gap-2.5 border-border p-4 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/10">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-semibold leading-snug transition-colors group-hover:text-accent">
                      {question.title}
                    </h3>
                    <Badge
                      variant="outline"
                      className={cn('shrink-0 capitalize', DIFFICULTY_STYLES[question.difficulty])}
                    >
                      {question.difficulty}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {question.domain.name}
                    </span>
                    {visibleTopics.length > 0 && (
                      <span className="text-xs text-muted-foreground">·</span>
                    )}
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
                </Card>
              </Link>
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
