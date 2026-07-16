'use client';

import { sql } from '@codemirror/lang-sql';
import CodeMirror from '@uiw/react-codemirror';
import { Play, Send } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';

const SQL_EXTENSIONS = [sql()];

function draftKey(questionSlug: string): string {
  return `sql-practice-hub:draft:${questionSlug}`;
}

export function SqlEditor({
  questionId,
  questionSlug,
  onRun,
  onSubmit,
  isPending,
}: {
  questionId: number;
  questionSlug: string;
  onRun: (sql: string) => void;
  onSubmit: (sql: string) => void;
  isPending: boolean;
}) {
  const [value, setValue] = useState(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(draftKey(questionSlug)) ?? '';
  });

  useEffect(() => {
    const timeout = setTimeout(() => {
      window.localStorage.setItem(draftKey(questionSlug), value);
    }, 300);
    return () => clearTimeout(timeout);
  }, [questionSlug, value]);

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3"
      onKeyDown={event => {
        const isModEnter = (event.metaKey || event.ctrlKey) && event.key === 'Enter';
        if (isModEnter) {
          event.preventDefault();
          onRun(value);
        }
      }}
    >
      <div
        className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border [&_.cm-editor]:h-full [&_.cm-scroller]:font-mono"
        data-question-id={questionId}
      >
        <CodeMirror
          value={value}
          onChange={setValue}
          extensions={SQL_EXTENSIONS}
          theme="dark"
          height="100%"
          style={{ height: '100%' }}
          placeholder="-- write your SQL here"
          basicSetup={{ foldGutter: false }}
        />
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" disabled={isPending} onClick={() => onRun(value)}>
          <Play className="size-3.5" aria-hidden />
          Run
        </Button>
        <Button type="button" disabled={isPending} onClick={() => onSubmit(value)}>
          <Send className="size-3.5" aria-hidden />
          Submit
        </Button>
        <span className="ml-auto inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px]">
            ⌘/Ctrl
          </kbd>
          +
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px]">
            Enter
          </kbd>
          to run
        </span>
      </div>
    </div>
  );
}
