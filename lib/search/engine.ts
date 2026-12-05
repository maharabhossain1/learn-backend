import type { SearchDoc } from '@/lib/search/types';

/**
 * A small full-text search engine — no dependencies, ~200 lines.
 *
 * 1. Tokenize: lowercase, strip accents, split on non-alphanumerics, drop stopwords,
 *    light stemming ("locks" → "lock", "indexes" → "index").
 * 2. Inverted index: term → [(chunk, weight)], where weight sums field boosts
 *    (a term in the lesson title counts 8×, in a heading 4×, in body text 1×).
 * 3. Query: each query term expands to exact (1.0), prefix (0.8, for search-as-you-type)
 *    and typo-tolerant matches (0.45, edit distance ≤ 1, or ≤ 2 for long words).
 * 4. Score: BM25 — idf ("rare words matter more") × a saturating term weight that is
 *    normalised by chunk length, so a long quiz that mentions a word in passing doesn't
 *    outrank the short section that explains it. Chunks are grouped per lesson; a lesson must match every
 *    query term (falls back to "most terms" when nothing matches all).
 */

const STOPWORDS = new Set(
  'a an and are as at be but by can do does for from has have how i if in into is it its of on or so than that the their then there these they this to was what when where which who why will with you your'.split(
    ' ',
  ),
);

const BOOST = { lesson: 8, heading: 4, meta: 2, text: 1 } as const;

// BM25 parameters: k1 = how fast repetition stops helping, b = how much long chunks are penalised
const K1 = 1.2;
const B = 0.75;

export function stem(t: string): string {
  if (t.length > 4 && t.endsWith('ies')) return `${t.slice(0, -3)}y`;
  if (t.length > 4 && /(?:ss|x|ch|sh)es$/.test(t)) return t.slice(0, -2);
  if (t.length > 4 && t.endsWith('s') && !/(?:ss|us|is)$/.test(t)) return t.slice(0, -1);
  if (t.length > 6 && t.endsWith('ing')) return t.slice(0, -3);
  if (t.length > 5 && t.endsWith('ed')) return t.slice(0, -2);
  return t;
}

function normalize(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

export function tokenize(s: string): string[] {
  return normalize(s)
    .split(/[^a-z0-9]+/)
    .filter(t => t && !STOPWORDS.has(t))
    .map(stem);
}

/** Levenshtein distance with an early exit once it exceeds `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export type ChunkHit = { doc: SearchDoc; score: number };
export type LessonHit = {
  href: string;
  lesson: string;
  track: string;
  section: string;
  score: number;
  chunks: ChunkHit[];
  /** total chunks in this lesson that matched */
  matches: number;
};
export type SearchResult = { lessons: LessonHit[]; terms: Set<string> };

export class SearchEngine {
  private readonly postings = new Map<string, Array<{ doc: number; w: number }>>();
  private readonly vocab: string[];
  private readonly lengths: number[] = [];
  private readonly avgLength: number;
  readonly lessonCount: number;

  constructor(private readonly docs: SearchDoc[]) {
    docs.forEach((doc, i) => {
      const weights = new Map<string, number>();
      const add = (text: string, boost: number) => {
        for (const t of tokenize(text)) weights.set(t, (weights.get(t) ?? 0) + boost);
      };
      add(doc.lesson, BOOST.lesson);
      add(doc.heading, BOOST.heading);
      add(`${doc.track} ${doc.section}`, BOOST.meta);
      add(doc.text, BOOST.text);
      this.lengths.push(tokenize(doc.text).length + 1);
      for (const [t, w] of weights) {
        const list = this.postings.get(t) ?? [];
        list.push({ doc: i, w });
        this.postings.set(t, list);
      }
    });
    this.vocab = [...this.postings.keys()].sort();
    this.lessonCount = new Set(docs.map(d => d.href)).size;
    this.avgLength = this.lengths.reduce((a, b) => a + b, 0) / Math.max(1, this.lengths.length);
  }

  /** Index terms a query term matches, with a confidence factor per match type. */
  private expand(q: string, isLast: boolean): Map<string, number> {
    const out = new Map<string, number>();
    if (this.postings.has(q)) out.set(q, 1);

    // Prefix: binary-search the sorted vocabulary, then walk forward
    if (q.length >= 2 && (isLast || q.length >= 3)) {
      let lo = 0;
      let hi = this.vocab.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.vocab[mid] < q) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo, n = 0; i < this.vocab.length && n < 60; i++, n++) {
        const term = this.vocab[i];
        if (!term.startsWith(q)) break;
        // weaker when the exact word exists: "lock" shouldn't drown in "locker", "locking"…
        if (!out.has(term)) out.set(term, out.has(q) ? 0.5 : 0.8);
      }
    }

    // Typo tolerance, only when the word isn't known as-is
    if (!out.has(q) && q.length >= 4) {
      const max = q.length >= 8 ? 2 : 1;
      for (const term of this.vocab) {
        if (out.has(term) || Math.abs(term.length - q.length) > max) continue;
        if (editDistance(q, term, max) <= max) out.set(term, 0.45);
      }
    }
    return out;
  }

  search(query: string, limit = 20): SearchResult {
    const qTerms = [...new Set(tokenize(query))];
    const terms = new Set<string>();
    if (qTerms.length === 0) return { lessons: [], terms };

    const n = this.docs.length;
    // per chunk: total score, and which query terms it matched (bitmask)
    const score = new Map<number, number>();
    const mask = new Map<number, number>();

    qTerms.forEach((q, qi) => {
      const best = new Map<number, number>(); // best contribution per chunk for this term
      for (const [term, factor] of this.expand(q, qi === qTerms.length - 1)) {
        terms.add(term);
        const list = this.postings.get(term) ?? [];
        const idf = Math.log(1 + n / list.length);
        for (const { doc, w } of list) {
          const norm = K1 * (1 - B + (B * this.lengths[doc]) / this.avgLength);
          const s = factor * idf * ((w * (K1 + 1)) / (w + norm));
          if (s > (best.get(doc) ?? 0)) best.set(doc, s);
        }
      }
      for (const [doc, s] of best) {
        score.set(doc, (score.get(doc) ?? 0) + s);
        mask.set(doc, (mask.get(doc) ?? 0) | (1 << qi));
      }
    });

    // Exact phrase bonus: "select_for_update" or "sticky session" verbatim beats scattered words
    const phrase = normalize(query).trim();
    const phraseBonus = qTerms.length > 1 || /[^a-z0-9]/.test(phrase);

    // Group chunks by lesson
    const byLesson = new Map<string, { hits: ChunkHit[]; mask: number }>();
    for (const [i, raw] of score) {
      const doc = this.docs[i];
      const s =
        phraseBonus && normalize(`${doc.heading} ${doc.text}`).includes(phrase) ? raw * 1.6 : raw;
      const g = byLesson.get(doc.href) ?? { hits: [], mask: 0 };
      g.hits.push({ doc, score: s });
      g.mask |= mask.get(i) ?? 0;
      byLesson.set(doc.href, g);
    }

    const bits = (m: number) => m.toString(2).replace(/0/g, '').length;
    const groups = [...byLesson.values()];
    const bestCoverage = Math.max(0, ...groups.map(g => bits(g.mask)));

    const lessons = groups
      .filter(g => bits(g.mask) === bestCoverage)
      .map(g => {
        g.hits.sort((a, b) => b.score - a.score);
        const [top, ...rest] = g.hits;
        const d = top.doc;
        return {
          href: d.href,
          lesson: d.lesson,
          track: d.track,
          section: d.section,
          // best chunk dominates; other matching chunks add a little ("covers it in depth")
          score: top.score + 0.25 * rest.slice(0, 4).reduce((sum, h) => sum + h.score, 0),
          chunks: g.hits.slice(0, 3),
          matches: g.hits.length,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return { lessons, terms };
  }
}

export type Snippet = { text: string; ranges: Array<[number, number]> };

/** A window of `text` around the first matched word, with highlight ranges. */
export function snippet(text: string, terms: Set<string>, radius = 90): Snippet {
  const words = [...text.matchAll(/[A-Za-z0-9À-ɏ]+/g)];
  const isHit = (w: string) => {
    const t = normalize(w);
    return terms.has(t) || terms.has(stem(t));
  };
  const first = words.find(m => isHit(m[0]));
  let start = 0;
  if (first) {
    start = Math.max(0, first.index - radius);
    if (start > 0) {
      const space = text.indexOf(' ', start);
      start = space === -1 || space > first.index ? start : space + 1;
    }
  }
  let end = Math.min(text.length, start + radius * 2.4);
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space > start) end = space;
  }
  const prefix = start > 0 ? '… ' : '';
  const suffix = end < text.length ? ' …' : '';
  const ranges: Array<[number, number]> = [];
  for (const m of words) {
    if (m.index < start || m.index + m[0].length > end) continue;
    if (isHit(m[0])) {
      const s = m.index - start + prefix.length;
      ranges.push([s, s + m[0].length]);
    }
  }
  return { text: prefix + text.slice(start, end) + suffix, ranges };
}
