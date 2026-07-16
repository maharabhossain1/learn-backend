import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Badge } from '@/components/ui/badge';
import {
  ApiRequestError,
  getDomainSchema,
  getQuestion,
} from '@/features/sql-practice-hub/api-client';
import { QuestionWorkspace } from '@/features/sql-practice-hub/components/question-workspace';
import { SchemaReferencePanel } from '@/features/sql-practice-hub/components/schema-reference-panel';
import type { DomainSchema } from '@/features/sql-practice-hub/types';

interface QuestionPageProps {
  params: Promise<{ slug: string }>;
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

  let schema: DomainSchema | null = null;
  try {
    schema = await getDomainSchema(question.domain.slug);
  } catch {
    schema = null;
  }

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/practice"
        className="inline-flex items-center gap-1.5 self-start font-mono text-xs text-muted-foreground transition-colors hover:text-accent"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to practice hub
      </Link>

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {question.difficulty}
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">
                {question.domain.name}
              </span>
            </div>
            <h1 className="text-xl font-semibold">{question.title}</h1>
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {question.prompt}
            </p>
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
          </div>

          <SchemaReferencePanel
            domainName={question.domain.name}
            domainSlug={question.domain.slug}
            schema={schema}
          />
        </aside>

        <QuestionWorkspace questionId={question.id} questionSlug={question.slug} />
      </div>
    </div>
  );
}
