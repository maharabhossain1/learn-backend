'use client';

import { useState, useTransition } from 'react';

import { runSqlAction, submitSqlAction } from '@/features/sql-practice-hub/actions';
import { CodeEditor } from '@/features/sql-practice-hub/components/code-editor';
import { ResultTable } from '@/features/sql-practice-hub/components/result-table';
import type { SandboxResult } from '@/features/sql-practice-hub/components/result-table';
import type { DomainSchema, Language } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

function outputStatusDotClass(result: SandboxResult): string {
  if (result === null) return 'bg-border';
  if (result.kind === 'error') return 'bg-danger';
  if (result.kind === 'run') return 'bg-info';
  return result.data.status === 'pass' ? 'bg-success' : 'bg-danger';
}

interface QuestionWorkspaceProps {
  questionId: number;
  questionSlug: string;
  language: Language;
  schema: DomainSchema | null;
}

export function QuestionWorkspace({
  questionId,
  questionSlug,
  language,
  schema,
}: QuestionWorkspaceProps) {
  const [result, setResult] = useState<SandboxResult>(null);
  const [isPending, startTransition] = useTransition();

  function handleRun(sql: string) {
    startTransition(async () => {
      const res = await runSqlAction(questionId, sql);
      setResult(res.ok ? { kind: 'run', data: res.data } : { kind: 'error', error: res.error });
    });
  }

  function handleSubmit(sql: string) {
    startTransition(async () => {
      const res = await submitSqlAction(questionId, sql);
      setResult(res.ok ? { kind: 'submit', data: res.data } : { kind: 'error', error: res.error });
    });
  }

  return (
    <div className="flex h-[70vh] min-h-[480px] flex-col gap-4 lg:h-[calc(100dvh-11rem)]">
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
