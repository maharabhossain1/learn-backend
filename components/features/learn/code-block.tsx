'use client';

import { Check, Copy } from 'lucide-react';
import type { Language } from 'prism-react-renderer';
import { Highlight } from 'prism-react-renderer';
import { useState } from 'react';

import { codeBlockTheme } from '@/components/features/learn/code-block-theme';
import { cn } from '@/lib/utils';

type LineMarker =
  | { type: 'highlight' }
  | { type: 'add' }
  | { type: 'remove' }
  | { type: 'error'; message?: string }
  | { type: 'warning'; message?: string };

/**
 * Inline annotations, stripped before highlighting — e.g. `-- [!code highlight]`,
 * `# [!code ++]`, `// [!code error: N+1 here]`. Works across `--`, `#`, `//`
 * comment styles so the same convention applies to SQL, Python, and JS/bash alike.
 */
const MARKER_RE =
  /[ \t]*(?:--|#|\/\/)\s*\[!code\s+(highlight|\+\+|--|error|warning)(?::\s*([^\]]*))?\]\s*$/;

function markerFor(kind: string, message?: string): LineMarker {
  switch (kind) {
    case '++':
      return { type: 'add' };
    case '--':
      return { type: 'remove' };
    case 'highlight':
      return { type: 'highlight' };
    default:
      return { type: kind as 'error' | 'warning', message: message?.trim() };
  }
}

function parseLines(code: string): { text: string; marker?: LineMarker }[] {
  const trimmed = code.replace(/^\n/, '').replace(/\n$/, '');
  return trimmed.split('\n').map(line => {
    const match = MARKER_RE.exec(line);
    if (!match) return { text: line };
    const [, kind, message] = match;
    return { text: line.slice(0, match.index), marker: markerFor(kind, message) };
  });
}

const markerRowClass: Record<LineMarker['type'], string> = {
  add: 'border-l-2 border-codeblock-diff-add-border bg-codeblock-diff-add-bg',
  remove: 'border-l-2 border-codeblock-diff-remove-border bg-codeblock-diff-remove-bg',
  highlight: 'border-l-2 border-codeblock-highlight-border bg-codeblock-highlight-bg',
  error: 'border-l-2 border-transparent',
  warning: 'border-l-2 border-transparent',
};

const markerTextClass: Partial<Record<LineMarker['type'], string>> = {
  add: 'text-codeblock-diff-add-fg',
  remove: 'text-codeblock-diff-remove-fg',
};

export type CodeBlockProps = {
  code: string;
  language?: Language;
  filename?: string;
  className?: string;
  showLineNumbers?: boolean;
};

export function CodeBlock({
  code,
  language = 'plaintext' as Language,
  filename,
  className,
  showLineNumbers = true,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const lines = parseLines(code);
  const cleanCode = lines.map(l => l.text).join('\n');

  const copy = async () => {
    await navigator.clipboard.writeText(cleanCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className={cn(
        'group/codeblock overflow-hidden rounded-lg border border-codeblock-border bg-codeblock-bg transition-colors hover:border-codeblock-border-hover hover:bg-codeblock-bg-hover',
        className,
      )}
    >
      {filename && (
        <div className="flex items-center border-b border-divider px-4">
          <span className="-mb-px border-b-[1.5px] border-codeblock-tab-active-border py-2 font-mono text-[11px] text-codeblock-tab-active-fg">
            {filename}
          </span>
        </div>
      )}
      <div className="relative">
        <button
          type="button"
          onClick={copy}
          aria-label="Copy code"
          className={cn(
            'absolute top-2 right-2 z-10 cursor-pointer rounded-md p-1.5 opacity-0 transition-all group-hover/codeblock:opacity-100',
            copied
              ? 'text-codeblock-copy-fg-copied'
              : 'text-codeblock-copy-fg hover:text-codeblock-copy-fg-hover',
          )}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </button>
        <Highlight theme={codeBlockTheme} code={cleanCode} language={language}>
          {({ tokens, getLineProps, getTokenProps }) => (
            <div className="overflow-x-auto py-3 font-mono text-xs leading-relaxed">
              {tokens.map((line, i) => {
                const marker = lines[i]?.marker;
                const lineProps = getLineProps({ line });
                return (
                  <div
                    key={i}
                    {...lineProps}
                    className={cn('group/line grid grid-cols-[auto_1fr]', lineProps.className)}
                  >
                    {showLineNumbers && (
                      <span className="min-w-[2.5rem] border-r border-codeblock-gutter-border bg-codeblock-gutter-bg px-3 text-right text-codeblock-gutter-fg select-none group-hover/line:text-codeblock-gutter-fg-hover">
                        {marker?.type === 'add' ? '+' : marker?.type === 'remove' ? '−' : i + 1}
                      </span>
                    )}
                    <span
                      className={cn(
                        'px-4',
                        marker ? markerRowClass[marker.type] : 'border-l-2 border-transparent',
                      )}
                    >
                      {marker?.type === 'add' || marker?.type === 'remove' ? (
                        <span className={markerTextClass[marker.type]}>{lines[i].text}</span>
                      ) : (
                        line.map((token, key) => {
                          const tokenProps = getTokenProps({ token });
                          return <span key={key} {...tokenProps} />;
                        })
                      )}
                      {marker && (marker.type === 'error' || marker.type === 'warning') && (
                        <span
                          className={cn(
                            'ml-3 text-[11px] italic underline decoration-wavy',
                            marker.type === 'error'
                              ? 'text-codeblock-lint-error decoration-codeblock-lint-error'
                              : 'text-codeblock-lint-warning decoration-codeblock-lint-warning',
                          )}
                        >
                          {marker.message}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Highlight>
      </div>
    </div>
  );
}
