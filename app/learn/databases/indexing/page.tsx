import type { Metadata } from 'next';
import Link from 'next/link';

import { BtreeExplorer } from '@/components/features/learn/btree-explorer';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Indexing',
  description:
    'How B-trees actually work, when the planner ignores your index, and the full toolbox — partial, covering, expression, GIN, BRIN — plus when not to index at all.',
};

export default function IndexingPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 07"
        title="Indexing"
        intro="An index is a bet: you're wagering that the cost of maintaining it will be paid back by the queries that use it. Most engineers place too many bets without doing the math. This lesson is the math — how a B-tree really finds a row in four page reads, why the planner sometimes ignores a perfectly good index, and when the right answer is no index at all."
      />

      <ConceptBlock title="The B-tree: three kinds of pages">
        <p>
          A Postgres B-tree index is a balanced tree of fixed-size 8&nbsp;KB pages. The{' '}
          <strong>root page</strong> is the single entry point. <strong>Branch pages</strong> hold
          only key separators and pointers to children — pure navigation, never data.{' '}
          <strong>Leaf pages</strong> hold the actual entries and are chained in a{' '}
          <strong>doubly-linked list in key order</strong> — once a range scan finds its starting
          leaf, it walks siblings without ever re-touching the tree. The balancing invariant (every
          leaf at the same depth) is what gives you O(log&nbsp;n): a 100-million-row table with an
          8-byte key is a tree of height 4–5, so <em>any</em> lookup is ~4–5 index page reads plus
          one heap page — regardless of table size.
        </p>
        <p>
          What a leaf entry actually stores: the key value plus a <strong>TID</strong> — a physical
          pointer <code>(block_number, item_offset)</code> into the heap, 6 bytes. The index never
          contains the row; the final step of almost every index scan is fetching the heap page the
          TID points at. Because the TID is a physical address, anything that moves rows (VACUUM
          FULL) must rewrite every index — that&apos;s why it locks the table.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Walk the tree yourself">
        <p>
          Run all four queries below and watch the page counter — three point lookups (including one
          for a key that doesn&apos;t exist) and a range scan that rides the leaf linked list. The
          counter barely moving is the entire value proposition of an index:
        </p>
      </ConceptBlock>

      <BtreeExplorer title="B-tree page walk" />

      <ConceptBlock title="Page splits — why UUID primary keys bloat">
        <p>
          Inserting into a full leaf forces a <strong>page split</strong>: allocate a new page, move
          half the entries over, add a separator key to the parent (which may itself split,
          propagating up to the root). Each split writes two leaves, the parent, and the linked-list
          pointers — all WAL-logged. With a <strong>sequential key</strong> (BIGSERIAL,{' '}
          <code>GENERATED ALWAYS AS IDENTITY</code>), every insert lands on the rightmost leaf: one
          hot page, clean rightward growth, minimal splits. With a <strong>random key</strong>{' '}
          (UUID&nbsp;v4), inserts land anywhere, splitting pages all over the tree; over time pages
          sit half-empty and the index is far larger than it needs to be. That fragmentation is
          index bloat, and it&apos;s the strongest argument for sequential PKs on high-insert tables
          — random PKs pay a permanent split-and-WAL tax.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Why the planner sometimes refuses your index">
        <p>
          An index scan fetches heap pages in <em>random</em> order — one random I/O per matching
          row. A sequential scan reads every page, but sequentially. If a filter matches 20% of a
          10,000-page table, the index costs ~200,000 random reads versus 10,000 sequential ones:
          the seq scan wins, and the planner knows it. Rules of thumb: an index pays off when the
          query returns roughly <strong>under 10% of rows</strong>; tiny tables always seq scan;
          stale statistics (fix: <code>ANALYZE</code>) and a spinning-disk default of{' '}
          <code>random_page_cost = 4.0</code> on SSDs (set ~1.1) both bias the planner wrongly. For
          medium selectivity, Postgres uses a <strong>bitmap scan</strong>: collect all matching
          TIDs from the index, then read each needed heap page exactly once in physical order — and
          it can combine several single-column indexes with BitmapAnd/BitmapOr. Your debugging tool
          is always <code>EXPLAIN (ANALYZE, BUFFERS)</code>: compare estimated vs actual rows, and
          shared <code>read</code> (disk) vs <code>hit</code> (cache).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Multicolumn indexes: equality first, range last">
        <p>
          A composite index sorts by column 1, then column 2 within equal firsts, and so on — one
          concatenated sort key. Two consequences. First, the <strong>leftmost-prefix rule</strong>:
          for an index on <code>(a, b, c)</code>, queries on <code>a</code>, on <code>a AND b</code>
          , or on <code>a AND b AND c</code> use it fully; <code>a AND c</code> seeks on{' '}
          <code>a</code> and merely filters <code>c</code>; and <code>b</code> or <code>c</code>{' '}
          alone can&apos;t use it at all — there&apos;s no way to seek into the middle of someone
          else&apos;s sort order. Second,{' '}
          <strong>equality columns first, range columns last</strong>: equality lets the tree seek
          to an exact prefix, a range starts the linear scan — and any column <em>after</em> a range
          condition can&apos;t narrow the scan, only get filtered row by row. So for{' '}
          <code>WHERE customer_id = 42 AND created_at BETWEEN … </code>, the right index is{' '}
          <code>(customer_id, created_at)</code>, never the reverse. Bonus: because leaves are
          sorted, that same index satisfies <code>ORDER BY created_at</code> with no sort node —
          match the direction (<code>created_at DESC</code>) if the query mixes ASC and DESC. When
          queries hit columns independently, two narrow indexes the planner can BitmapAnd/BitmapOr
          often beat one wide composite.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Partial indexes — index only the rows you query">
        <p>
          <code>
            CREATE INDEX … ON jobs (priority DESC, created_at) WHERE status = &apos;pending&apos;
          </code>{' '}
          builds an index containing <em>only</em> pending rows. A jobs table with 10&nbsp;million
          completed jobs and 5,000 pending ones gets an index 2,000× smaller; a 10M-row orders table
          where 0.1% are pending sees ~1,000× (214&nbsp;MB → 224&nbsp;kB). A tiny index fits in{' '}
          <code>shared_buffers</code>, so worker polling stays constant-time no matter how much
          history accumulates. Same trick for soft deletes (<code>WHERE deleted_at IS NULL</code> —
          which can also be UNIQUE, enforcing uniqueness only among live rows) and sparse columns (
          <code>WHERE coupon_code IS NOT NULL</code>).
        </p>
        <p>
          <strong>The catch</strong>: the query&apos;s WHERE clause must provably imply the index
          predicate <em>at plan time</em>. A parameterized query kills it:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Uses the partial index (literal matches predicate):
SELECT * FROM jobs WHERE status = 'pending' AND created_at < NOW();

-- Does NOT use it — the planner can't prove $1 = 'pending':
SELECT * FROM jobs WHERE status = $1 AND created_at < NOW();

-- Fix: put the literal in the SQL text, parameterize the rest:
SELECT * FROM jobs WHERE status = 'pending' AND created_at < $1;`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Covering indexes and index-only scans">
        <p>
          If every column a query touches lives in the index, Postgres can answer from the index
          alone — an <strong>index-only scan</strong>, skipping the heap fetch entirely. Since
          Postgres&nbsp;11, <code>INCLUDE</code> adds non-key payload columns to leaf pages only:
          they don&apos;t bloat branch pages and don&apos;t affect sort order.{' '}
          <code>CREATE INDEX ON users (username) INCLUDE (id, password_hash, role)</code> turns the
          login lookup into three buffer hits (root, branch, leaf), zero heap access — at any table
          size.
        </p>
        <p>
          <strong>The MVCC fine print</strong>: index entries can point at dead or uncommitted rows,
          so Postgres consults the <strong>visibility map</strong> — one bit per heap page saying
          &quot;every row here is visible to all transactions.&quot; Pages not marked all-visible
          force a heap fetch anyway. <code>Heap Fetches: 0</code> in EXPLAIN means the map was fully
          set (common right after VACUUM); on update-heavy tables an &quot;index-only scan&quot; can
          quietly do many heap fetches until vacuum catches up.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Expression indexes">
        <p>
          A plain index on <code>email</code> is useless to{' '}
          <code>WHERE LOWER(email) = &apos;alice@example.com&apos;</code> — the function call on the
          column breaks index use. Index the expression instead:{' '}
          <code>CREATE INDEX ON users (LOWER(email))</code>. The rule is exact-match: the query must
          use the <em>identical</em> expression — <code>LOWER(email) = …</code> hits the index, but{' '}
          <code>email = …</code> and even <code>email ILIKE …</code> do not. The expression must be
          IMMUTABLE (no <code>NOW()</code>, no <code>random()</code>), and every write pays the cost
          of evaluating it — trivial for <code>LOWER()</code>, worth profiling for heavy JSON
          transforms. For time buckets, prefer a plain range predicate (
          <code>
            created_at &gt;= &apos;2024-06-01&apos; AND created_at &lt; &apos;2024-07-01&apos;
          </code>
          ) over indexing <code>DATE_TRUNC</code>; for computed values, a STORED generated column
          with a normal index avoids the exact-expression requirement altogether.
        </p>
      </ConceptBlock>

      <ConceptBlock title="GIN — the inverted index for JSONB, arrays, full-text">
        <p>
          B-trees need a total ordering; containment questions (&quot;which rows have this
          key?&quot;) don&apos;t have one. GIN flips the mapping like a search engine: instead of
          row → attributes, it stores <strong>element → set of rows containing it</strong>. A JSONB
          value is decomposed into keys and values, each with a postings list of matching rows;{' '}
          <code>
            WHERE metadata @&gt; &apos;{'{'}&quot;role&quot;: &quot;admin&quot;{'}'}&apos;
          </code>{' '}
          intersects two postings lists without touching the heap. GIN serves JSONB containment (
          <code>@&gt;</code>, <code>?</code>, <code>?|</code>, <code>?&amp;</code> — but{' '}
          <em>not</em> <code>-&gt;&gt;</code> extraction; use a B-tree expression index for a hot
          key), array containment/overlap (<code>@&gt;</code>, <code>&amp;&amp;</code>,{' '}
          <code>= ANY(tags)</code>), full-text (<code>tsvector @@ tsquery</code>), and trigram fuzzy
          matching via <code>pg_trgm</code>. The <code>jsonb_path_ops</code> operator class is
          30–50% smaller if you only ever need <code>@&gt;</code>.
        </p>
        <p>
          The cost: every write must update one postings list <em>per element</em>. To soften this,{' '}
          <code>fastupdate</code> (on by default) parks new entries in a pending list and flushes in
          bulk — which means <strong>unpredictable latency spikes</strong> when the flush fires, and
          every query must scan the pending list too. With a latency SLA, create the index{' '}
          <code>WITH (fastupdate = false)</code> or flush manually with{' '}
          <code>gin_clean_pending_list()</code>. (Cousin GiST is smaller and cheaper to update but
          slower to query — it&apos;s the pick for write-heavy full-text, and the only option for
          spatial data, range types, and nearest-neighbor.)
        </p>
      </ConceptBlock>

      <ConceptBlock title="GiST — overlap, distance, and the constraint B-tree can't enforce">
        <p>
          Where GIN answers &quot;which rows <em>contain</em> X&quot;, GiST answers &quot;which rows{' '}
          <strong>overlap, contain, or are near</strong> X&quot; — questions about extent, not
          membership. It&apos;s a generalized tree where each branch entry is a bounding predicate
          (&quot;everything below here fits inside this range/box&quot;), which is why it handles
          things a B-tree&apos;s total ordering can&apos;t: <strong>range types</strong> (
          <code>tstzrange</code>, <code>daterange</code> — see{' '}
          <Link href="/learn/databases/advanced-postgres" className="text-primary underline">
            Advanced PostgreSQL
          </Link>{' '}
          for the full range-type treatment), <strong>geometry</strong> (PostGIS lives on GiST), and{' '}
          <strong>nearest-neighbor</strong> ordering (<code>ORDER BY location &lt;-&gt; point</code>{' '}
          walks the tree best-first instead of scanning everything).
        </p>
        <p>
          The killer feature is the <strong>exclusion constraint</strong> — a UNIQUE constraint
          generalized from &quot;no two equal values&quot; to &quot;no two <em>overlapping</em>{' '}
          values&quot;. Double-booking a meeting room is unpreventable with app code (two requests
          race, both SELECT no conflict, both INSERT) and unpreventable with UNIQUE (the time ranges
          differ). GiST enforces it atomically:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE bookings (
  room_id  INT NOT NULL,
  during   TSTZRANGE NOT NULL,
  EXCLUDE USING gist (room_id WITH =, during WITH &&)
);
-- same room (=) AND overlapping time (&&) → rejected at write time
INSERT INTO bookings VALUES (1, '[2024-06-01 10:00, 2024-06-01 11:00)');
INSERT INTO bookings VALUES (1, '[2024-06-01 10:30, 2024-06-01 11:30)');
-- ERROR: conflicting key value violates exclusion constraint`}</pre>
        <p>
          Versus GIN: GiST is smaller and cheaper to update but generally slower to query, making it
          the pick for write-heavy full-text — and the <em>only</em> pick for ranges, spatial, and
          nearest-neighbor. If your mental question is &quot;does this row&apos;s JSONB contain this
          key?&quot;, GIN; if it&apos;s &quot;does this booking overlap that one?&quot;, GiST.
        </p>
      </ConceptBlock>

      <ConceptBlock title="BRIN — min/max per block range">
        <p>
          BRIN doesn&apos;t index rows at all. It slices the heap into ranges of pages (128 by
          default, tunable via <code>pages_per_range</code>) and stores just the{' '}
          <strong>min and max</strong> of the column per range. A query for August&nbsp;15 skips
          every range whose min/max excludes that date and seq-scans only the survivors. On a
          100M-row time-series table the B-tree is 2,142&nbsp;MB; the BRIN is 48&nbsp;kB — about{' '}
          <strong>44,000× smaller</strong>, fitting in a page or two. The hard requirement:{' '}
          <strong>physical order must correlate with the column</strong> (append-only logs, IoT
          readings, ledgers). Check <code>pg_stats.correlation</code> — near 1.0, BRIN shines; near
          0 (random inserts, heavy updates), every range&apos;s min/max overlaps every other and
          BRIN is useless. After bulk loads, run <code>brin_summarize_new_values()</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Hash — equality only, rarely worth it">
        <p>
          A hash index stores a 4-byte hash per key and supports exactly one operator:{' '}
          <code>=</code>. No ranges, no <code>LIKE</code>, no ORDER BY, no NULL checks. Crash-safe
          only since Postgres&nbsp;10. Its one real niche: pure-equality lookups on very wide keys
          (a 200-byte session token costs 200+ bytes per B-tree entry, 4 bytes per hash entry).
          Everywhere else, B-tree&apos;s versatility wins — default to B-tree unless you&apos;ve
          measured otherwise.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Picking an index type"
        columns={['Index type', 'Built for', 'Watch out for']}
        rows={[
          [
            'B-tree (default)',
            'Equality, ranges, ORDER BY, prefix LIKE — anything sortable',
            'Random-key (UUID) inserts cause page splits and bloat; suffix LIKE and function-wrapped columns bypass it',
          ],
          [
            'Partial',
            'Hot subset of a big table: pending jobs, non-deleted rows — often 1000x smaller',
            "Query must contain the predicate as a literal; status = $1 can't be proven at plan time",
          ],
          [
            'Covering / INCLUDE',
            'Index-only scans: hot-path queries answered without touching the heap',
            'Depends on the visibility map — heavy churn means heap fetches anyway until VACUUM runs',
          ],
          [
            'Expression',
            'LOWER(email), computed values — indexing what queries actually compare',
            'Query must repeat the exact expression; expression must be IMMUTABLE; evaluated on every write',
          ],
          [
            'GIN',
            'JSONB containment, array membership, full-text, trigram fuzzy search',
            'Expensive writes; fastupdate pending list causes read-latency spikes when it flushes',
          ],
          [
            'BRIN',
            'Huge append-only tables with physical ordering — ~44,000x smaller than B-tree',
            'Needs pg_stats.correlation near 1.0; random inserts or updates make it worthless',
          ],
          [
            'Hash',
            'Pure equality on very wide keys (long tokens) where entry size matters',
            'Equality only — no ranges, sorting, or LIKE; B-tree is almost always the better bet',
          ],
        ]}
      />

      <ConceptBlock title="Index bloat — the silent killer">
        <p>
          MVCC never updates in place: an UPDATE or DELETE leaves the old index entry pointing at a
          dead heap tuple. VACUUM marks those entries dead, but the space in index pages isn&apos;t
          compacted — gaps accumulate, pages sit half-full, the index grows to 3–10× its necessary
          size on high-churn tables, and every scan reads more pages. Diagnose with{' '}
          <code>pgstattuple</code>: <code>avg_leaf_density</code> below ~70% or significant{' '}
          <code>deleted_pages</code> means real bloat. The fix is{' '}
          <strong>REINDEX CONCURRENTLY</strong> (Postgres&nbsp;12+): builds a fresh index in the
          background and swaps atomically — slower and briefly double the disk, but the only safe
          option in production (plain REINDEX locks the table). Prevention: a lower{' '}
          <code>fillfactor</code> on the <em>heap table</em> leaves room for HOT updates — updates
          that don&apos;t touch indexed columns and stay on the same heap page never touch the index
          at all.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Index health &amp; maintenance — the recurring audit">
        <p>
          Indexes accumulate like dependencies: every migration adds one, none ever removes one. Two
          categories silently tax every write. <strong>Redundant indexes</strong>: an index on{' '}
          <code>(a)</code> is redundant when <code>(a, b)</code> exists — the composite&apos;s
          leftmost prefix serves every query the single-column index serves. The classic version is
          an ORM adding an index on <code>customer_id</code> while a hand-written{' '}
          <code>(customer_id, created_at)</code> already exists; the narrow one is pure overhead.
          (The exception worth checking: the narrow index is much smaller, and if the composite is
          huge and the single-column queries are extremely hot, keeping both can be defensible —
          measure, don&apos;t assume.) <strong>Unused indexes</strong>: <code>idx_scan = 0</code>{' '}
          after weeks of real traffic means no query has ever touched it — drop it. Both kinds cost
          the same as a useful index on every INSERT, UPDATE, and VACUUM cycle; they just buy
          nothing back.
        </p>
        <p>
          Make it a cadence, not a heroic one-off: quarterly (or after each big feature ships), run
          the duplicate-index and unused-index queries from the previous section, and check bloat
          with <code>pgstattuple</code> on your highest-churn tables — <code>avg_leaf_density</code>{' '}
          drifting below ~70% means the index is mostly air. For tables with heavy UPDATE/DELETE
          traffic, treat <strong>REINDEX CONCURRENTLY</strong> as routine maintenance (a scheduled
          job in a quiet window), not an emergency response — it rebuilds compact indexes in the
          background with no table lock, at the cost of temporary double disk usage. A high-churn
          queue table left unreindexed for a year can carry indexes 5–10× their necessary size, and
          every poll pays the reading tax.
        </p>
      </ConceptBlock>

      <ConceptBlock title="When NOT to index">
        <p>
          Every index taxes every write: an INSERT into a table with 10 indexes updates 11
          structures, each with WAL records and potential page splits; UPDATEs on indexed columns
          double-touch (kill old entry, insert new); VACUUM has more to clean and can fall behind.
          Skip the index when: the <strong>table is tiny</strong> (&lt;~1,000 rows fits in a page or
          two — seq scan wins anyway); the <strong>column is low-selectivity</strong> (a{' '}
          <code>status</code> column where &apos;completed&apos; is 95% of rows — for the rare
          values, use a partial index instead of indexing the column); the table is{' '}
          <strong>write-heavy and rarely read</strong> (a 50k-inserts/sec log table — BRIN if you
          need anything); the column <strong>never appears in WHERE/JOIN/ORDER BY</strong>{' '}
          (SELECT-only columns belong in INCLUDE, not as keys); or every query{' '}
          <strong>wraps the column in a function</strong> the index doesn&apos;t match.
        </p>
        <p>
          And audit what you already have — Postgres counts every index use, so unused indexes are
          measurable, not a matter of opinion:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Unused indexes: pure write overhead, zero benefit
SELECT s.relname AS table_name, s.indexrelname AS index_name,
       s.idx_scan, pg_size_pretty(pg_relation_size(s.indexrelid)) AS wasted
FROM pg_stat_user_indexes s
JOIN pg_index i ON s.indexrelid = i.indexrelid
WHERE s.idx_scan = 0 AND NOT i.indisprimary AND NOT i.indisunique
ORDER BY pg_relation_size(s.indexrelid) DESC;
-- Caveat: stats reset with pg_stat_reset() — trust only after
-- 1-2 weeks of production load.

-- Missing indexes: big tables being seq-scanned constantly
SELECT relname, seq_scan, idx_scan, n_live_tup
FROM pg_stat_user_tables
WHERE seq_scan > 100 AND n_live_tup > 10000
ORDER BY seq_scan DESC;

-- Duplicate indexes (same column set):
SELECT a.indrelid::regclass AS table_name,
       a.indexrelid::regclass AS index_a, b.indexrelid::regclass AS index_b
FROM pg_index a
JOIN pg_index b ON a.indrelid = b.indrelid
  AND a.indexrelid < b.indexrelid
  AND a.indkey::int[] @> b.indkey::int[]
  AND a.indkey::int[] <@ b.indkey::int[];

-- Index overhead per table:
SELECT relname, pg_size_pretty(pg_relation_size(oid)) AS table_size,
       pg_size_pretty(pg_indexes_size(oid)) AS indexes_size
FROM pg_class WHERE relkind = 'r'
  AND relnamespace = 'public'::regnamespace
ORDER BY pg_indexes_size(oid) DESC LIMIT 20;`}</pre>
      </ConceptBlock>

      <ConceptBlock title="The indexing strategy — a workflow, not a vibe">
        <p>
          Most teams index by folklore: someone guesses a column, adds an index, and it lives
          forever. The professional version is a loop. <strong>1) Collect real query shapes</strong>
          : enable <code>pg_stat_statements</code> and rank by <code>total_exec_time</code> — the
          queries actually burning your database, not the ones you <em>think</em> are slow. Never
          design indexes from guesses. <strong>2) Order compound-index columns</strong> equality →
          sort → range: columns tested with <code>=</code> first, the ORDER BY column next, the
          range condition last (a range starts the linear scan; everything after it can only be
          filtered, never sought). <strong>3) Verify with</strong>{' '}
          <code>EXPLAIN (ANALYZE, BUFFERS)</code> — confirm the planner uses the index <em>and</em>{' '}
          that buffer reads actually dropped; an index the planner ignores is worse than none.{' '}
          <strong>4) Watch usage over weeks</strong>: <code>pg_stat_user_indexes.idx_scan</code>{' '}
          tells you whether production traffic agrees with your theory —{' '}
          <strong>5) and drop what isn&apos;t used</strong>, because every index is a write tax paid
          on every INSERT and UPDATE forever.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Step 4/5: candidates for dropping — zero scans, sorted by wasted size
SELECT s.relname          AS table_name,
       s.indexrelname     AS index_name,
       s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) AS size
FROM pg_stat_user_indexes s
JOIN pg_index i ON s.indexrelid = i.indexrelid
WHERE s.idx_scan = 0
  AND NOT i.indisprimary AND NOT i.indisunique
ORDER BY pg_relation_size(s.indexrelid) DESC;
-- run after 1-2+ weeks of production traffic; on replicas, check
-- their stats too — an index may serve read replicas only`}</pre>
        <p>
          Then the loop repeats: query shapes drift as features ship, and the index set that was
          right last quarter quietly stops being right. The teams that treat this as a scheduled
          review — not a one-time setup — are the ones whose write throughput doesn&apos;t decay.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The decision framework">
        <p>
          Before creating any index: <strong>1)</strong> Get the exact queries and their{' '}
          <code>EXPLAIN (ANALYZE, BUFFERS)</code> plans. <strong>2)</strong> Check whether an
          existing index could serve with a small change (an INCLUDE column, a tighter predicate) —
          cheaper than a new index. <strong>3)</strong> Confirm selectivity: under ~10% of rows, or
          the index won&apos;t be used. <strong>4)</strong> Pick the type: scalar equality/range →
          B-tree; JSONB/arrays/full-text → GIN; huge sequential tables → BRIN; spatial/ranges →
          GiST; wide-key pure equality → Hash. <strong>5)</strong> Order composite columns: equality
          first, range/sort last, INCLUDE the projection. <strong>6)</strong> Consider a partial
          index if only a subset is ever queried. <strong>7)</strong> Measure size and
          write-throughput impact after creation. <strong>8)</strong> Verify with EXPLAIN ANALYZE
          that the planner actually uses it. <strong>9)</strong> Monitor{' '}
          <code>pg_stat_user_indexes</code> weekly and drop what&apos;s unused. <strong>10)</strong>{' '}
          Watch for bloat on high-churn tables; REINDEX CONCURRENTLY periodically.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'A B-tree finds any row in a 100M-row table in ~4-5 page reads: root → branch → leaf (key + TID) → heap. Linked leaves make range scans and ORDER BY nearly free.',
          'Sequential PKs (BIGSERIAL) split only the rightmost hot page; random UUIDs split pages everywhere and permanently bloat the index. The planner skips indexes when a query matches more than ~10% of rows — random heap I/O would cost more than a seq scan.',
          'Composite indexes: equality columns first, range/sort columns last, and only leftmost-prefix queries can use them. INCLUDE projected columns to get index-only scans (which still depend on the visibility map).',
          "Partial indexes can be 1000x smaller but the query must contain the predicate as a literal — status = $1 defeats them. Expression indexes require the query to repeat the exact expression — email ILIKE won't hit LOWER(email).",
          'Beyond B-tree: GIN for JSONB/arrays/full-text (watch fastupdate latency spikes), BRIN for huge physically-ordered tables (44,000x smaller, needs correlation ≈ 1), Hash almost never.',
          'Every index taxes every write. Audit with pg_stat_user_indexes (idx_scan = 0 → drop it), fix bloat with REINDEX CONCURRENTLY, and always verify with EXPLAIN ANALYZE that the planner actually uses what you built.',
        ]}
      />

      <PracticeLab
        title="Indexing"
        intro="Run these on a scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). Build the million-row table once in exercise 1 — the rest reuse it. Read every EXPLAIN output; the plans are the lesson."
        exercises={[
          {
            prompt:
              'Create a 1M-row orders table with generate_series, run EXPLAIN ANALYZE on a customer lookup, then add an index and run it again. Compare the plans and the execution times.',
            setup:
              "CREATE TABLE orders AS\nSELECT g AS id,\n       (random() * 100000)::int AS customer_id,\n       (ARRAY['pending','processing','shipped','delivered'])[ceil(random()*4)] AS status,\n       (random() * 500)::numeric(10,2) AS total,\n       NOW() - (random() * INTERVAL '365 days') AS created_at\nFROM generate_series(1, 1000000) g;\nANALYZE orders;",
            hint: 'Run EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 42 before and after CREATE INDEX. Watch the Buffers line, not just the time.',
            solution:
              'EXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM orders WHERE customer_id = 42;\n-- Seq Scan, reads ~all pages, tens of ms\n\nCREATE INDEX idx_orders_customer ON orders (customer_id);\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM orders WHERE customer_id = 42;\n-- Bitmap Index Scan (or Index Scan), a handful of buffer hits, sub-ms',
            explanation:
              'customer_id = 42 matches ~10 rows out of a million — extremely selective, so the index wins by orders of magnitude. The Buffers line tells the real story: thousands of page reads collapse to a handful. This is the O(log n) guarantee made visible.',
          },
          {
            prompt:
              "Design the right multicolumn index for: SELECT * FROM orders WHERE customer_id = 42 AND created_at >= NOW() - INTERVAL '90 days' ORDER BY created_at DESC. Then create the columns in the WRONG order too and use EXPLAIN to prove order matters.",
            hint: 'Equality column first, range/sort column last. The wrong-order index (created_at, customer_id) forces the planner to scan the whole date range and filter customers.',
            solution:
              "CREATE INDEX idx_right ON orders (customer_id, created_at DESC);\nCREATE INDEX idx_wrong ON orders (created_at, customer_id);\n\nEXPLAIN ANALYZE SELECT * FROM orders\nWHERE customer_id = 42 AND created_at >= NOW() - INTERVAL '90 days'\nORDER BY created_at DESC;\n-- Uses idx_right: Index Cond on BOTH columns, no Sort node\n\nDROP INDEX idx_right;\n-- Re-run: planner falls back to idx_wrong or seq scan,\n-- scanning ~25% of the table (the date range) to find one customer",
            explanation:
              'With (customer_id, created_at) the tree seeks straight to customer 42 and scans its ~90-day slice — all matches physically adjacent, already in ORDER BY order. With (created_at, customer_id) the matching rows are scattered across every leaf in the date range: equality first, range last.',
          },
          {
            prompt:
              "Build a partial index for a pending-jobs polling query and verify with EXPLAIN that it's used. Then show the parameterized version that skips it.",
            setup:
              "CREATE TABLE jobs AS\nSELECT g AS id,\n       CASE WHEN random() < 0.001 THEN 'pending' ELSE 'done' END AS status,\n       (random() * 10)::int AS priority,\n       NOW() - (random() * INTERVAL '30 days') AS created_at\nFROM generate_series(1, 1000000) g;\nANALYZE jobs;",
            hint: 'Compare pg_relation_size of a full index vs the partial one. Then use PREPARE to simulate a parameterized query: PREPARE q(text) AS SELECT ... WHERE status = $1.',
            solution:
              "CREATE INDEX idx_jobs_pending ON jobs (priority DESC, created_at)\n  WHERE status = 'pending';\n\nSELECT pg_size_pretty(pg_relation_size('idx_jobs_pending'));\n-- ~tens of kB for ~1,000 pending rows\n\nEXPLAIN SELECT id FROM jobs\nWHERE status = 'pending'\nORDER BY priority DESC, created_at LIMIT 10;\n-- Index Scan using idx_jobs_pending — literal matches predicate\n\nPREPARE poll(text) AS SELECT id FROM jobs WHERE status = $1 LIMIT 10;\nEXPLAIN EXECUTE poll('pending');\n-- Seq Scan — the planner can't prove $1 = 'pending' at plan time",
            explanation:
              "The partial index holds only ~1,000 of a million rows — it fits in a few pages and polling stays constant-time forever. But its predicate is checked at plan time against the SQL text: a parameter is opaque, so the plan can't rely on the index. Hard-code the status literal and parameterize everything else.",
          },
          {
            prompt:
              'Create an expression index for case-insensitive email lookup, and demonstrate that the query only uses it when the expression matches exactly.',
            setup:
              "CREATE TABLE users AS\nSELECT g AS id,\n       'User' || g || '@Example.com' AS email,\n       md5(g::text) AS password_hash\nFROM generate_series(1, 500000) g;\nANALYZE users;",
            hint: 'Create the index on LOWER(email), then EXPLAIN three variants: LOWER(email) = ..., email = ..., email ILIKE ... — only one hits the index.',
            solution:
              "CREATE INDEX idx_users_email_lower ON users (LOWER(email));\nANALYZE users;\n\nEXPLAIN SELECT id FROM users WHERE LOWER(email) = 'user42@example.com';\n-- Index Scan using idx_users_email_lower\n\nEXPLAIN SELECT id FROM users WHERE email = 'user42@example.com';\n-- Seq Scan — indexes LOWER(email), not email\n\nEXPLAIN SELECT id FROM users WHERE email ILIKE 'user42@example.com';\n-- Seq Scan — ILIKE is not LOWER(col) = LOWER(val) to the planner",
            explanation:
              'Expression matching is textual, not semantic: the planner uses the index only when the query repeats the indexed expression exactly. Your application must consistently write LOWER(email) = LOWER($1) — or store lowercased emails and skip the expression index entirely.',
          },
          {
            prompt:
              'Turn the login lookup into an index-only scan with INCLUDE, and confirm Heap Fetches: 0 in the plan.',
            hint: 'The query is SELECT id, password_hash FROM users WHERE LOWER(email) = ... — put the selected columns in INCLUDE and VACUUM first so the visibility map is set.',
            solution:
              "CREATE INDEX idx_users_auth ON users (LOWER(email))\n  INCLUDE (id, password_hash);\nVACUUM users;  -- sets the visibility map\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT id, password_hash FROM users\nWHERE LOWER(email) = 'user42@example.com';\n-- Index Only Scan ... Heap Fetches: 0, Buffers: shared hit=3",
            explanation:
              'Every column the query needs lives in the index leaf, so the heap is never touched — three page reads at any table size. Skip the VACUUM and rerun: Heap Fetches goes non-zero, because pages not marked all-visible force a visibility check against the heap. Index-only scans are a partnership between your index and autovacuum.',
          },
          {
            prompt:
              'Find every unused index in your scratch database with pg_stat_user_indexes, then confirm the counter moves when an index is used.',
            hint: 'idx_scan is cumulative since the last stats reset. Query the view, run a SELECT that uses one of your indexes, query the view again.',
            solution:
              "SELECT s.indexrelname, s.idx_scan,\n       pg_size_pretty(pg_relation_size(s.indexrelid)) AS size\nFROM pg_stat_user_indexes s\nJOIN pg_index i ON s.indexrelid = i.indexrelid\nWHERE s.idx_scan = 0 AND NOT i.indisprimary AND NOT i.indisunique\nORDER BY pg_relation_size(s.indexrelid) DESC;\n\nSELECT * FROM orders WHERE customer_id = 42;  -- use an index\n\nSELECT indexrelname, idx_scan FROM pg_stat_user_indexes\nWHERE indexrelname = 'idx_orders_customer';\n-- idx_scan incremented",
            explanation:
              'This is the production audit: any non-constraint index still at idx_scan = 0 after 1-2 weeks of real traffic is pure write overhead and should be dropped. The primary/unique exclusions matter — those indexes enforce correctness even if no query ever scans them.',
          },
          {
            prompt:
              "Index audit: a teammate left the orders table with the index set below (plus stats from two weeks of production traffic). Identify the redundant index, the unused index, and propose the consolidated set. The hot queries are: (a) WHERE customer_id = ? ORDER BY created_at DESC, (b) WHERE status = 'pending'.",
            setup:
              '-- The current index set:\nCREATE INDEX idx_orders_customer ON orders (customer_id);\nCREATE INDEX idx_orders_customer_created ON orders (customer_id, created_at DESC);\nCREATE INDEX idx_orders_total ON orders (total);\nCREATE INDEX idx_orders_status ON orders (status);\n\n-- pg_stat_user_indexes after two weeks:\n--  idx_orders_customer          idx_scan = 41,203\n--  idx_orders_customer_created  idx_scan = 38,417\n--  idx_orders_total             idx_scan = 0\n--  idx_orders_status            idx_scan = 12,850',
            hint: 'Redundant: which index is a leftmost prefix of another? Unused: which has idx_scan = 0? Then reconsider idx_orders_status against the 10%-selectivity rule — pending is ~0.1% of rows in this table.',
            solution:
              "-- Redundant: idx_orders_customer — (customer_id) is the leftmost\n-- prefix of (customer_id, created_at DESC); the composite serves\n-- every query the narrow one does. Its 41k scans will simply\n-- move to the composite after the drop.\nDROP INDEX idx_orders_customer;\n\n-- Unused: idx_orders_total — zero scans in two weeks of traffic.\nDROP INDEX idx_orders_total;\n\n-- Better: replace the full status index with a partial one —\n-- only the rare 'pending' value is ever queried.\nDROP INDEX idx_orders_status;\nCREATE INDEX idx_orders_pending ON orders (created_at)\n  WHERE status = 'pending';\n\n-- Consolidated set: idx_orders_customer_created + idx_orders_pending\n-- 4 indexes → 2, every hot query still served.",
            explanation:
              'Three findings, three different reasons. The narrow customer index is redundant because of the leftmost-prefix rule — its healthy idx_scan count is misleading; the planner will happily switch to the composite. The total index is measurably dead: zero scans across two weeks is data, not opinion. And the status index works but overpays — indexing a million rows to find the 0.1% that are pending is what partial indexes exist for. Halving the index count roughly halves the per-write index maintenance on this table.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              "You have an index on orders(status). EXPLAIN shows the planner using it for WHERE status = 'refunded' (0.2% of rows) but choosing a Seq Scan for WHERE status = 'completed' (93% of rows). Is the planner broken?",
            options: [
              'Yes — an existing index should always be used; run ANALYZE to fix the statistics',
              'No — fetching 93% of rows via the index means ~one random heap read per row, far more expensive than one sequential pass; the planner is doing the math correctly',
              'No — but only because the index is bloated; REINDEX would make the planner use it for both queries',
            ],
            answer: 1,
            explanation:
              "Index scans pay one random heap I/O per matching row. Past roughly 10-20% selectivity, reading the whole table sequentially is cheaper — and the planner's cost model knows it. The real design fix for the rare value is a partial index (WHERE status = 'refunded') and no index at all for the common value.",
          },
          {
            question:
              "You created CREATE INDEX ON users (LOWER(email)), but EXPLAIN shows a Seq Scan for SELECT * FROM users WHERE email ILIKE 'alice@example.com'. Why?",
            options: [
              'ILIKE requires a GIN index with pg_trgm in all cases',
              'The expression index only matches queries using the exact expression LOWER(email); ILIKE on the raw column is a different expression, so the query must be rewritten as WHERE LOWER(email) = LOWER($1)',
              'Expression indexes only work on numeric columns',
            ],
            answer: 1,
            explanation:
              'Expression-index matching is exact and textual: the planner will not rewrite ILIKE into LOWER() = LOWER() for you. Either standardize application queries on LOWER(email) = LOWER($1), or store emails lowercased and use a plain index. (pg_trgm GIN is for pattern/fuzzy matching, not needed for a full-string equality.)',
          },
          {
            question:
              'A high-volume payments table uses UUID v4 primary keys. Insert throughput has degraded over months and the PK index is 4x larger than a colleague expected. What is the mechanism?',
            options: [
              'UUIDs hash poorly, so the B-tree must rebalance on every insert',
              'Random UUIDs insert into arbitrary leaf pages, causing page splits throughout the tree; split pages stay half-empty, bloating the index and generating extra WAL on every insert — sequential keys (BIGSERIAL) would only ever split the rightmost leaf',
              'UUIDs are stored as text, and text indexes cannot be vacuumed',
            ],
            answer: 1,
            explanation:
              'Sequential keys concentrate inserts on one hot rightmost page — clean growth, minimal splits. Random keys spray inserts across the whole tree: every full leaf split writes two leaves plus the parent to WAL, and the half-empty halves never refill evenly. This is the standard argument for BIGSERIAL / IDENTITY on high-insert tables (or UUIDv7, which is time-ordered).',
          },
          {
            question:
              'After adding 6 new indexes to the events table to speed up various dashboards, the ingestion pipeline (INSERT-heavy) slowed down 40%. What happened?',
            options: [
              'The indexes consumed shared_buffers, evicting the WAL',
              'Every INSERT must now update the heap plus all 7 index structures — each a WAL-logged write with potential page splits — and autovacuum has 7x the index pages to clean; every index taxes every write',
              'PostgreSQL rebuilds all indexes after each batch of inserts',
            ],
            answer: 1,
            explanation:
              "An index is never free: each one adds an entry per INSERT, dead entries per UPDATE/DELETE, WAL volume, and vacuum work. The audit question is whether each dashboard query actually needs its own index or whether fewer composite/partial indexes could serve them — then check pg_stat_user_indexes after two weeks and drop what's unused.",
          },
          {
            question:
              "Your worker polls with a prepared statement: SELECT id FROM jobs WHERE status = $1 AND run_at <= NOW() — $1 is always 'pending'. The partial index (run_at) WHERE status = 'pending' exists but EXPLAIN shows a Seq Scan. Why?",
            options: [
              'Partial indexes cannot be used by prepared statements at all',
              "At plan time the planner only sees $1, a parameter — it cannot prove $1 = 'pending', so the query's WHERE clause doesn't imply the index predicate; fix: hard-code status = 'pending' in the SQL text",
              'The index needs run_at as the leading column before the predicate applies',
            ],
            answer: 1,
            explanation:
              "A partial index is only a candidate when the query provably implies its predicate, and that proof happens at plan time against the SQL text. A parameter is opaque even if it's always the same value. Put the literal in the query and parameterize the other values — the most common partial-index gotcha in ORMs and query builders.",
          },
          {
            question:
              'You add a BRIN index on created_at to a 200M-row table to speed up date-range reports, but queries barely improve. pg_stats shows correlation = 0.04 for created_at. What went wrong?',
            options: [
              'BRIN requires pages_per_range = 1 for date columns',
              "BRIN stores only min/max per block range, so it can only exclude ranges when physical row order tracks the column; with correlation near 0, every block range's min/max spans nearly the full date range and nothing is excluded",
              'BRIN indexes must be manually summarized after every insert or they return wrong results',
            ],
            answer: 1,
            explanation:
              'BRIN is a bet on physical ordering. On an append-only table, correlation sits near 1.0 and BRIN eliminates almost every block range at 1/44,000th the size of a B-tree. This table was bulk-loaded or update-churned out of order, so every range overlaps every date — BRIN can exclude nothing. Fix the physical order (CLUSTER, or rebuild ordered) or use a B-tree.',
          },
          {
            question:
              'Your JSONB search endpoint (GIN-indexed) shows p99 latency spikes every few minutes while p50 stays flat. Writes to the table are steady. What is the most likely cause?',
            options: [
              "GIN's fastupdate pending list: writes accumulate in a buffer that periodically flushes into the main index, stalling queries during the flush and slowing reads that must scan the pending list — disable fastupdate or flush with gin_clean_pending_list()",
              'The GIN index is bloated and needs REINDEX every few minutes',
              'JSONB values above 8KB are TOASTed, and TOAST reads spike periodically',
            ],
            answer: 0,
            explanation:
              'GIN writes are expensive (one postings-list update per element), so fastupdate batches them in a pending list — trading steady write cost for periodic flush stalls, exactly the p99-spikes-with-flat-p50 signature. With a latency SLA, create the index WITH (fastupdate = false) and absorb the per-write cost, or schedule gin_clean_pending_list() during quiet periods.',
          },
          {
            question:
              'You have an index on orders (customer_id, status, created_at). Which query CANNOT use it effectively?',
            options: [
              "WHERE customer_id = 42 AND status = 'shipped' AND created_at > '2024-01-01'",
              "WHERE customer_id = 42 AND created_at > '2024-01-01' (no status filter)",
              "WHERE status = 'shipped' AND created_at > '2024-01-01' (no customer_id filter)",
            ],
            answer: 2,
            explanation:
              'The leftmost-prefix rule: the index is sorted by customer_id first, so any query without a customer_id condition cannot seek into it — shipped orders are scattered across every customer. Option B still seeks on customer_id and filters created_at within that slice (skipping status costs some efficiency, not the index). Option C needs its own index starting with status, or better, a partial index.',
          },
          {
            question:
              'A meeting-room booking app checks for conflicts with a SELECT before every INSERT, yet double-bookings still appear a few times a week under load. Adding a UNIQUE constraint on (room_id, start_time) did not help. What actually closes the race?',
            options: [
              'Wrap the SELECT and INSERT in a transaction — transactions prevent concurrent inserts',
              'An exclusion constraint: EXCLUDE USING gist (room_id WITH =, during WITH &&) on a tstzrange column — the database rejects any overlapping booking atomically, which UNIQUE cannot express because conflicting ranges are not equal',
              'A trigger that re-runs the conflict check after each insert',
            ],
            answer: 1,
            explanation:
              "Two requests can both SELECT no conflict, then both INSERT — a plain transaction doesn't serialize them (under READ COMMITTED both checks pass). UNIQUE only rejects equal values, and '10:00-11:00' vs '10:30-11:30' are different values that still overlap. The GiST exclusion constraint generalizes uniqueness from equality to any operator — here && (overlaps) — and enforces it with the same atomicity UNIQUE gets. A trigger has the identical race as the app-level check.",
          },
          {
            question:
              'During an audit you find orders has both idx_a ON (customer_id) with idx_scan = 52,000 and idx_b ON (customer_id, created_at) with idx_scan = 47,000. A teammate argues idx_a is clearly earning its keep — 52k scans! Safe to drop it anyway?',
            options: [
              'No — dropping an index with 52,000 scans will send those queries to seq scans',
              'Yes — (customer_id) is the leftmost prefix of (customer_id, created_at), so every query using idx_a can be served by idx_b; after the drop the planner reroutes those scans to the composite, and the table sheds one full index of write overhead',
              'Only if you first REINDEX idx_b so it can absorb the extra traffic',
            ],
            answer: 1,
            explanation:
              "idx_scan measures which index the planner picked, not which indexes are necessary — given two candidates, it often picks the smaller single-column one, inflating its count. Because of the leftmost-prefix rule the composite serves every customer_id-only query too (marginally more pages per scan, since the index is wider). Verify with EXPLAIN that plans switch to idx_b, drop idx_a, and every write to orders now maintains one fewer tree. Redundant indexes are the audit finding usage stats alone won't show you.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
