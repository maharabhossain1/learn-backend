'use client';

import { useState, useTransition } from 'react';

import { runSqlAction, submitSqlAction } from '@/features/sql-practice-hub/actions';
import { CodeEditor } from '@/features/sql-practice-hub/components/code-editor';
import { ResultTable } from '@/features/sql-practice-hub/components/result-table';
import type { SandboxResult } from '@/features/sql-practice-hub/components/result-table';
import type { DomainSchema, Language } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

const LANGUAGE_LABELS: Record<Language, string> = {
  sql: 'SQL',
  orm: 'Django ORM',
};

function outputStatusDotClass(result: SandboxResult): string {
  if (result === null) return 'bg-border';
  if (result.kind === 'error') return 'bg-danger';
  if (result.kind === 'run') return 'bg-info';
  return result.data.status === 'pass' ? 'bg-success' : 'bg-danger';
}

interface QuestionWorkspaceProps {
  questionId: number;
  questionSlug: string;
  availableLanguages: Language[];
  schema: DomainSchema | null;
}

export function QuestionWorkspace({
  questionId,
  questionSlug,
  availableLanguages,
  schema,
}: QuestionWorkspaceProps) {
  const [language, setLanguage] = useState<Language>(availableLanguages[0] ?? 'sql');
  const [result, setResult] = useState<SandboxResult>(null);
  const [isPending, startTransition] = useTransition();

  function handleLanguageChange(next: Language) {
    setLanguage(next);
    setResult(null);
  }

  function handleRun(sql: string) {
    startTransition(async () => {
      const res = await runSqlAction(questionId, language, sql);
      setResult(res.ok ? { kind: 'run', data: res.data } : { kind: 'error', error: res.error });
    });
  }

  function handleSubmit(sql: string) {
    startTransition(async () => {
      const res = await submitSqlAction(questionId, language, sql);
      setResult(res.ok ? { kind: 'submit', data: res.data } : { kind: 'error', error: res.error });
    });
  }

  return (
    <div className="flex h-[70vh] min-h-[480px] min-w-0 flex-col gap-4 lg:h-[calc(100dvh-11rem)]">
      {availableLanguages.length > 1 && (
        <div className="flex items-center gap-1.5 self-start rounded-md border border-border bg-card p-1">
          {availableLanguages.map(option => (
            <button
              key={option}
              type="button"
              onClick={() => handleLanguageChange(option)}
              className={cn(
                'rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors',
                option === language
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {LANGUAGE_LABELS[option]}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-[3]">
        <CodeEditor
          questionId={questionId}
          questionSlug={questionSlug}
          language={language}
          schema={schema}
          onRun={handleRun}
          onSubmit={handleSubmit}
          isPending={isPending}
        />
      </div>
      <div className="thin-scrollbar min-h-0 flex-[2] overflow-y-auto rounded-lg border border-border bg-card p-4">
        <p className="mb-2 flex items-center gap-2 font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <span
            className={cn('size-1.5 rounded-full transition-colors', outputStatusDotClass(result))}
            aria-hidden
          />
          Output
        </p>
        <ResultTable result={result} />
      </div>
    </div>
  );
}
