import type { PrismGrammar, PrismTheme } from 'prism-react-renderer';
import { Prism } from 'prism-react-renderer';

/**
 * prism-react-renderer's bundled grammar subset has no bash/shell entry —
 * this repo's lessons lean heavily on shell snippets (docker, curl, systemctl),
 * so a compact grammar is registered here rather than pulling in a second
 * highlighter just for one language.
 */
const bashGrammar: PrismGrammar = {
  comment: /#.*/,
  string: {
    pattern: /(["'])(?:\\.|(?!\1)[^\\\n])*\1/,
    greedy: true,
  },
  variable: /\$\{?\w+\}?/,
  keyword:
    /\b(?:if|then|else|elif|fi|for|do|done|while|until|case|esac|function|return|exit|export|local|readonly|in|select)\b/,
  builtin:
    /\b(?:cd|ls|echo|grep|awk|sed|curl|docker|psql|mysql|systemctl|kill|ps|cat|chmod|chown|mkdir|rm|mv|cp|tar|ssh|scp|git|npm|pnpm|python|python3|pip|sudo|apt|brew|nvm|jq)\b/,
  flag: {
    pattern: /(^|\s)-{1,2}[\w-]+/,
    lookbehind: true,
    alias: 'attr-name',
  },
  punctuation: /[{}[\];(),.:|&]/,
};

if (!Prism.languages.bash) {
  Prism.languages.bash = bashGrammar;
  Prism.languages.sh = bashGrammar;
  Prism.languages.shell = bashGrammar;
}

/** Same 5 code-syntax roles across every language — see globals.css `--code-*` tokens. */
export const codeBlockTheme: PrismTheme = {
  plain: {
    color: 'var(--code-identifier)',
    backgroundColor: 'transparent',
  },
  styles: [
    {
      types: ['comment', 'prolog', 'doctype', 'cdata'],
      style: { color: 'var(--code-comment)', fontStyle: 'italic' },
    },
    {
      types: ['string', 'char', 'attr-value', 'inserted', 'regex'],
      style: { color: 'var(--code-string)' },
    },
    {
      types: ['keyword', 'boolean', 'important', 'atrule', 'builtin', 'operator'],
      style: { color: 'var(--code-keyword)' },
    },
    {
      types: [
        'class-name',
        'function',
        'tag',
        'constant',
        'number',
        'symbol',
        'selector',
        'attr-name',
        'variable',
      ],
      style: { color: 'var(--code-type)' },
    },
    {
      types: ['punctuation', 'property', 'namespace', 'deleted', 'entity', 'url', 'plain'],
      style: { color: 'var(--code-identifier)' },
    },
  ],
};
