'use client';

import CodeMirror from '@uiw/react-codemirror';
import { Loader2, Play, Send, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { codeEditorTheme } from '@/features/sql-practice-hub/components/code-editor-theme';
import { getLanguageAdapter } from '@/features/sql-practice-hub/languages/registry';
import type { DomainSchema, Language } from '@/features/sql-practice-hub/types';

function draftKey(questionSlug: string, language: Language): string {
  return `sql-practice-hub:draft:${questionSlug}:${language}`;
}

export function CodeEditor({
  questionId,
  questionSlug,
  language,
  schema,
  onRun,
  onSubmit,
  isPending,
}: {
  questionId: number;
  questionSlug: string;
  language: Language;
  schema: DomainSchema | null;
  onRun: (code: string) => void;
  onSubmit: (code: string) => void;
  isPending: boolean;
}) {
  const adapter = getLanguageAdapter(language);

  // Starts empty on both server and client to avoid a hydration mismatch —
  // any saved draft is loaded after mount, once `window` is actually safe to read.
  const [value, setValue] = useState('');
  const [draftLoaded, setDraftLoaded] = useState(false);

  useEffect(() => {
    // One-time sync from an external system (localStorage) after mount — not
    // derived-state recomputation, so the cascading-render warning doesn't apply.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(window.localStorage.getItem(draftKey(questionSlug, language)) ?? '');
    setDraftLoaded(true);
  }, [questionSlug, language]);

  useEffect(() => {
    if (!draftLoaded) return;
    const timeout = setTimeout(() => {
      window.localStorage.setItem(draftKey(questionSlug, language), value);
    }, 300);
    return () => clearTimeout(timeout);
  }, [questionSlug, language, value, draftLoaded]);

  const extensions = useMemo(
    () => [...adapter.buildExtensions(schema), ...codeEditorTheme],
    [adapter, schema],
  );

  function handleFormat() {
    if (!adapter.format) return;
    const formatter = adapter.format;
    setValue(current => formatter(current));
  }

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
          extensions={extensions}
          theme="none"
          height="100%"
          style={{ height: '100%' }}
          placeholder={adapter.placeholder}
          basicSetup={{ foldGutter: false }}
        />
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" disabled={isPending} onClick={() => onRun(value)}>
          {isPending ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Play className="size-3.5" aria-hidden />
          )}
          Run
        </Button>
        <Button type="button" disabled={isPending} onClick={() => onSubmit(value)}>
          {isPending ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Send className="size-3.5" aria-hidden />
          )}
          Submit
        </Button>
        {adapter.format && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending || value.trim() === ''}
            onClick={handleFormat}
            title="Format code"
          >
            <Sparkles className="size-3.5" aria-hidden />
            Format
          </Button>
        )}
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
