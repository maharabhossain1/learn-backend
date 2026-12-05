import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { curriculum, lessonPath, trackForSection } from '@/config/curriculum';
import { type SearchDoc, slugify } from '@/lib/search/types';

/**
 * Builds the search corpus straight from the lesson source files, so the index can
 * never drift from the content: every lesson page is split into chunks at each
 * ConceptBlock / PracticeLab / KeyTakeaways / Quiz, and each chunk is reduced to
 * plain text (JSX tags, class names and entities stripped).
 */

const ENTITIES: Record<string, string> = {
  '&apos;': "'",
  '&quot;': '"',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&#123;': '{',
  '&#125;': '}',
  '&nbsp;': ' ',
};

function decode(s: string): string {
  return s
    .replace(/&(?:apos|quot|amp|lt|gt|#123|#125|nbsp);/g, m => ENTITIES[m] ?? m)
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\n/g, ' ')
    .replace(/\\(['"`\\])/g, '$1');
}

/** JSX source → readable text. Rough on purpose: the tokenizer ignores punctuation anyway. */
function toText(src: string): string {
  return (
    decode(
      src
        .replace(/^import .*$/gm, ' ')
        .replace(/export (?:const metadata: Metadata =|default function \w+\(\))|return \(/g, ' ')
        .replace(/\b(?:className|href|language|style|key|aria-[a-z]+)=(?:"[^"]*"|\{[^}]*\})/g, ' ')
        .replace(/\{' '\}/g, ' ')
        .replace(/\b[a-zA-Z]+=(?=["{])/g, ' ')
        .replace(/<\/?[A-Za-z][\w.]*/g, ' ')
        .replace(/\/>/g, ' ')
        .replace(
          /\b(?:prompt|setup|hint|solution|explanation|question|options|answer|points|code|caption|columns|rows|title|description|intro|section|exercises|questions):/g,
          ' ',
        ),
    )
      .replace(/[{}`[\]]|\s>|>\s/g, ' ')
      // leftovers of string arrays in quiz/lab props: ', ' / "answer: 0," / stray quotes
      .replace(/['"]\s*,\s*['"]/g, ' · ')
      .replace(/,\s*\d+\s*,/g, ' ')
      .replace(/(^|\s)['"]+|['"]+,?(?=\s|$)/g, '$1')
      .replace(/(?:^|\s)[,·](?=\s)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const SPLIT =
  /<(ConceptBlock)\s+title=(?:"([^"]*)"|\{\s*['"`]([^'"`]*)['"`]\s*\})\s*>|<(PracticeLab|KeyTakeaways|Quiz|LessonPager)\b/g;

const FIXED_HEADINGS: Record<string, string> = {
  PracticeLab: 'Practice',
  KeyTakeaways: 'Key takeaways',
  Quiz: 'Quiz',
};

function chunk(source: string): Array<{ heading: string; anchor?: string; body: string }> {
  const marks: Array<{ at: number; end: number; heading: string; anchor?: string }> = [];
  for (const m of source.matchAll(SPLIT)) {
    const at = m.index;
    if (m[1]) {
      const heading = decode(m[2] ?? m[3] ?? '');
      marks.push({ at, end: at + m[0].length, heading, anchor: slugify(heading) });
    } else if (m[4] === 'LessonPager') {
      marks.push({ at, end: at, heading: '' });
    } else {
      marks.push({ at, end: at + m[0].length, heading: FIXED_HEADINGS[m[4]] });
    }
  }

  const out: Array<{ heading: string; anchor?: string; body: string }> = [];
  // Everything before the first block: metadata description + LessonHeader intro
  const firstAt = marks[0]?.at ?? source.length;
  out.push({ heading: 'Introduction', body: source.slice(0, firstAt) });
  marks.forEach((mark, i) => {
    if (!mark.heading) return;
    const next = marks[i + 1]?.at ?? source.length;
    out.push({ heading: mark.heading, anchor: mark.anchor, body: source.slice(mark.end, next) });
  });
  return out;
}

export async function buildSearchDocs(): Promise<SearchDoc[]> {
  const docs: SearchDoc[] = [];
  for (const section of curriculum) {
    const track = trackForSection(section.slug)?.title ?? section.title;
    for (const lesson of section.lessons.filter(l => l.ready)) {
      const file = path.join(process.cwd(), 'app/learn', section.slug, lesson.slug, 'page.tsx');
      let source: string;
      try {
        source = await readFile(file, 'utf8');
      } catch {
        continue; // listed as ready but no page yet
      }
      const href = lessonPath(section.slug, lesson.slug);
      for (const c of chunk(source)) {
        const text = toText(c.body);
        if (!text && c.heading !== 'Introduction') continue;
        docs.push({
          href,
          anchor: c.anchor,
          track,
          section: section.title,
          lesson: lesson.title,
          heading: c.heading,
          text: c.heading === 'Introduction' ? `${lesson.description} ${text}` : text,
        });
      }
    }
  }
  return docs;
}
