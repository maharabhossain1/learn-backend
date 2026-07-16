'use client';

import { useState, useTransition } from 'react';

import { runSqlAction, submitSqlAction } from '@/features/sql-practice-hub/actions';
import { ResultTable } from '@/features/sql-practice-hub/components/result-table';
import type { SandboxResult } from '@/features/sql-practice-hub/components/result-table';
import { SqlEditor } from '@/features/sql-practice-hub/components/sql-editor';

interface QuestionWorkspaceProps {
  questionId: number;
  questionSlug: string;
}

export function QuestionWorkspace({ questionId, questionSlug }: QuestionWorkspaceProps) {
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
        <SqlEditor
          questionId={questionId}
          questionSlug={questionSlug}
          onRun={handleRun}
          onSubmit={handleSubmit}
          isPending={isPending}
        />
      </div>
      <div className="thin-scrollbar min-h-0 flex-[2] overflow-y-auto rounded-lg border border-border bg-card p-4">
        <p className="mb-2 font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Output
        </p>
        <ResultTable result={result} />
      </div>
    </div>
  );
}
