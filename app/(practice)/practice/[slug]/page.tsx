import { ArrowLeft, BookOpen, CheckCircle2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import {
  ApiRequestError,
  getDomainSchema,
  getQuestion,
} from '@/features/sql-practice-hub/api-client';
import { QuestionWorkspace } from '@/features/sql-practice-hub/components/question-workspace';
import { SchemaReferencePanel } from '@/features/sql-practice-hub/components/schema-reference-panel';
import {
  DIFFICULTY_DOT_CLASS,
  DIFFICULTY_TEXT_CLASS,
} from '@/features/sql-practice-hub/difficulty-styles';
import { getRelatedLessons } from '@/features/sql-practice-hub/topic-lessons';
import type { DomainSchema } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

interface QuestionPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: QuestionPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const question = await getQuestion(slug);
    return { title: question.title };
  } catch {
    return {};
  }
}

export default async function QuestionPage({ params }: QuestionPageProps) {
  const { slug } = await params;

  let question;
  try {
    question = await getQuestion(slug);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  }

  if (!question.is_unlocked) {
    redirect(`/practice/domains/${question.domain.slug}/${question.difficulty}`);
  }

  let schema: DomainSchema | null = null;
  try {
    schema = await getDomainSchema(question.domain.slug);
  } catch {
    schema = null;
  }

  const relatedLessons = getRelatedLessons(question.topics.map(topic => topic.slug));

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={`/practice/domains/${question.domain.slug}/${question.difficulty}`}
        className="inline-flex items-center gap-1.5 self-start font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to {question.domain.name} · {question.difficulty}
      </Link>

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4">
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
              <span className="min-w-0 truncate text-muted-foreground">{question.domain.name}</span>
              {question.is_solved && (
                <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-label="Solved" />
              )}
            </div>
            <h1 className="sr-only">{question.title}</h1>
            <p className="text-[15px] leading-relaxed whitespace-pre-wrap text-foreground">
              {question.prompt}
            </p>
            {question.require_order && (
              <p className="rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 font-mono text-xs text-warning">
                Row order matters for this question — sort your result set to match what&apos;s
                expected (e.g. with <code>ORDER BY</code>).
              </p>
            )}
            {question.hints.length > 0 && (
              <details className="rounded-md border border-border/60 px-2.5 py-1.5">
                <summary className="cursor-pointer font-mono text-xs font-medium text-muted-foreground select-none">
                  Hints ({question.hints.length})
                </summary>
                <ul className="mt-2 flex flex-col gap-1.5 border-t border-border/60 pt-2">
                  {question.hints.map((hint, index) => (
                    <li key={index} className="text-sm text-muted-foreground">
                      {index + 1}. {hint}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {relatedLessons.length > 0 && (
              <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
                <span className="font-mono text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Need a refresher?
                </span>
                <ul className="flex flex-wrap gap-2">
                  {relatedLessons.map(lesson => (
                    <li key={lesson.href}>
                      <Link
                        href={lesson.href}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent"
                      >
                        <BookOpen className="size-3 shrink-0" aria-hidden />
                        {lesson.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <SchemaReferencePanel
            domainName={question.domain.name}
            domainSlug={question.domain.slug}
            schema={schema}
          />
        </aside>

        <QuestionWorkspace
          questionId={question.id}
          questionSlug={question.slug}
          availableLanguages={question.available_languages}
          schema={schema}
        />
      </div>
    </div>
  );
}
