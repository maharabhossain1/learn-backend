import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { EditorView } from '@uiw/react-codemirror';

/**
 * Matches the CodeBlock component's palette (app/globals.css `--codeblock-*`
 * and `--code-*` tokens) so the live editor and the read-only lesson code
 * blocks feel like the same surface. Language-agnostic — shared by every
 * adapter in `features/sql-practice-hub/languages/`.
 */
const chrome = EditorView.theme(
  {
    '&': {
      backgroundColor: 'var(--codeblock-bg)',
      color: 'var(--code-identifier)',
      height: '100%',
    },
    '.cm-content': {
      caretColor: 'var(--accent)',
      padding: '12px 0',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--accent)',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'var(--codeblock-highlight-bg)',
    },
    '.cm-activeLine': {
      backgroundColor: 'var(--codeblock-highlight-bg)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'var(--codeblock-gutter-bg)',
      color: 'var(--codeblock-gutter-fg-hover)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--codeblock-gutter-bg)',
      color: 'var(--codeblock-gutter-fg)',
      border: 'none',
      borderRight: '1px solid var(--codeblock-gutter-border)',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 12px',
    },
    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'var(--codeblock-highlight-bg)',
      outline: '1px solid var(--codeblock-highlight-border)',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--popover)',
      color: 'var(--popover-foreground)',
      border: '1px solid var(--border)',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'var(--accent)',
      color: 'var(--accent-foreground)',
    },
    '.cm-placeholder': {
      color: 'var(--text-muted)',
    },
  },
  { dark: true },
);

/** Same 5 code-syntax roles as CodeBlock — see globals.css `--code-*`. */
const highlightStyle = HighlightStyle.define([
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--code-comment)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--code-string)' },
  {
    tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.bool, tags.null],
    color: 'var(--code-keyword)',
  },
  {
    tag: [tags.typeName, tags.className, tags.definition(tags.typeName), tags.number],
    color: 'var(--code-type)',
  },
  {
    tag: [tags.variableName, tags.propertyName, tags.punctuation, tags.operator],
    color: 'var(--code-identifier)',
  },
]);

export const codeEditorTheme = [chrome, syntaxHighlighting(highlightStyle)];
