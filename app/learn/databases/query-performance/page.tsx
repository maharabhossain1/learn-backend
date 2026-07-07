import type { Metadata } from 'next';
import Link from 'next/link';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Query Performance',
  description:
    'How the Postgres planner thinks, how to read EXPLAIN ANALYZE, the four scan types, join strategies, and the query patterns that silently kill production.',
};

export default function QueryPerformancePage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 08"
        title="Query Performance"
        intro="A query that takes 2ms in development takes 40 seconds in production, and nobody changed the code. The difference is the query plan — the strategy Postgres picked for fetching your data. This lesson teaches you to read the planner's mind: why it picks a plan, how to see that plan with EXPLAIN ANALYZE, and how to recognize the handful of query shapes responsible for most slow endpoints."
      />

      <ConceptBlock title="How the planner thinks — a cost model, not magic">
        <p>
          For every query, Postgres generates candidate plans (which scan to use, which join
          strategy, in what order) and picks the one with the lowest <strong>estimated cost</strong>
          . Cost is measured in abstract units built from a few constants:{' '}
          <code>seq_page_cost = 1.0</code> (read one page sequentially) and{' '}
          <code>random_page_cost = 4.0</code> (jump to a random page). That 4× default assumes
          spinning disks — on SSD/NVMe the real ratio is closer to 1.1, and leaving the default
          biases the planner against indexes, because index scans are made of random jumps.
        </p>
        <p>
          The other input is <strong>statistics</strong>. <code>ANALYZE</code> samples each table
          and stores value distributions, most-common values, and physical-order correlation in{' '}
          <code>pg_statistic</code> (readable via <code>pg_stats</code>). From these the planner
          estimates <em>how many rows</em> each step will produce. Every plan decision — index vs
          seq scan, hash vs nested loop — flows from those row estimates. When the statistics are
          wrong (classic case: right after a bulk load, before autovacuum has run{' '}
          <code>ANALYZE</code>), the planner reasons perfectly from false premises and picks a
          terrible plan.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Reading EXPLAIN ANALYZE — a worked example">
        <p>
          <code>EXPLAIN</code> shows the plan and its estimates. <code>EXPLAIN ANALYZE</code>{' '}
          actually runs the query and adds real numbers next to the guesses — that side-by-side is
          the whole diagnostic. Add <code>BUFFERS</code> to see cache hits vs disk reads. Here is a
          real-shaped plan from a 1M-row orders table, straight after a bulk backfill changed half
          the statuses:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders
WHERE status = 'refunded' AND created_at > now() - interval '7 days';

Seq Scan on orders  (cost=0.00..25708.00 rows=498200 width=94)
                    (actual time=0.014..161.842 rows=1218 loops=1)
  Filter: ((status = 'refunded') AND (created_at > (now() - '7 days'::interval)))
  Rows Removed by Filter: 998782
  Buffers: shared hit=2112 read=11596
Planning Time: 0.196 ms
Execution Time: 162.310 ms`}</pre>
        <p>
          Read it line by line. <code>Seq Scan on orders</code> — the planner chose to read the
          whole table even though an index on <code>status</code> exists.{' '}
          <code>cost=0.00..25708.00</code> is <em>startup cost..total cost</em> in cost units, not
          milliseconds: 0.00 to produce the first row, 25708 to produce them all.{' '}
          <code>rows=498200</code> is the estimate — the planner believed <em>half the table</em>{' '}
          would match, and no sane planner uses an index to fetch 50% of a table.
        </p>
        <p>
          Now the parenthesis that actually ran: <code>actual … rows=1218</code>. Estimated 498,200,
          got 1,218 — a <strong>400× misestimate</strong>, and misestimates are the #1 clue in any
          slow plan. Whenever estimated and actual rows diverge by more than ~10×, stop reading and
          fix the statistics first, because every decision downstream of a bad estimate is suspect.{' '}
          <code>Rows Removed by Filter: 998782</code> confirms the waste: a million rows read and
          thrown away to keep 1,218. <code>Buffers: shared hit=2112 read=11596</code> says most
          pages came from disk (<code>read</code>), not the buffer cache (<code>hit</code>) — this
          query does real I/O. The fix here is one word: <code>ANALYZE orders;</code> — fresh
          statistics reveal that <code>refunded</code> is rare, and the replan becomes a Bitmap Heap
          Scan finishing in ~3ms.
        </p>
        <p>
          One more field to watch on nodes inside joins: <code>loops=N</code>. Actual rows and time
          are <em>per loop</em> — a node showing <code>rows=1 loops=50000</code> produced 50,000
          rows total and ran 50,000 times.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The four scan types — and why Seq Scan is not an insult">
        <p>
          Which scan appears in a plan is not a grade; it is arithmetic. An{' '}
          <strong>Index Scan</strong> walks the B-tree, then fetches each matching heap row
          individually — every fetch a random I/O. Great for 10 rows, disastrous for 200,000
          scattered rows, where 10,000 sequential page reads beat 200,000 random ones. That is why
          the planner flips to <strong>Seq Scan</strong> when a query matches more than roughly
          10–20% of a table, and for tiny tables that fit in a few pages regardless. The{' '}
          <strong>Bitmap Heap Scan</strong> is the bridge between them: the index pass builds an
          in-memory bitmap of which heap <em>pages</em> contain matches, then the heap is read once
          per page in physical order — sequential-ish I/O with index selectivity. It is also how
          Postgres combines two single-column indexes for an <code>OR</code> (<code>BitmapOr</code>
          ). Finally the <strong>Index Only Scan</strong> answers entirely from index pages — but
          only when the <strong>visibility map</strong> marks the underlying heap pages all-visible;
          otherwise MVCC forces a heap visit per row to check visibility.{' '}
          <code>Heap Fetches: 0</code> in the plan means you got the real thing; a big number means
          the table needs a <code>VACUUM</code>.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The four scan types"
        columns={['Scan type', 'How it reads', 'Wins when']}
        rows={[
          [
            'Seq Scan',
            'Every heap page front-to-back, pure sequential I/O',
            'A large fraction of the table matches (>~10–20%), the table is tiny, or an analytical query touches everything anyway',
          ],
          [
            'Index Scan',
            'B-tree walk, then one random heap fetch per matching row',
            'Few matching rows (high selectivity), or rows physically ordered like the index (high pg_stats.correlation)',
          ],
          [
            'Bitmap Heap Scan',
            'Index pass builds a page bitmap; heap read once per page in physical order',
            'Medium selectivity — too many rows for per-row random fetches, too few for a full scan; also OR across two indexes (BitmapOr)',
          ],
          [
            'Index Only Scan',
            'Answered from index pages alone; visibility map lets it skip the heap',
            'The query reads only indexed (or INCLUDE-d) columns and the table is well vacuumed — Heap Fetches: 0',
          ],
        ]}
      />

      <ConceptBlock title="Join strategies — nested loop, hash, merge">
        <p>
          Joins have the same cost-driven menu. A <strong>Nested Loop</strong> runs the inner side
          once per outer row — perfect when the outer side is small and the inner side has an index
          (10 outer rows × one index lookup each), catastrophic when the planner <em>thought</em>{' '}
          the outer side was 10 rows and it was 100,000. This is the plan shape that turns a row
          misestimate into a 1000× slowdown. A <strong>Hash Join</strong> builds an in-memory hash
          table from the smaller input, then probes it while streaming the larger — the workhorse
          for joining two big unsorted tables, needing enough <code>work_mem</code> to hold the
          hash. A <strong>Merge Join</strong> walks two sorted inputs in lockstep — chosen when both
          sides are already sorted, usually because indexes provide the order. You rarely pick a
          join strategy directly; you influence it by fixing estimates and providing indexes.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Query killers — the patterns that silently disable your indexes">
        <p>
          <strong>SELECT *</strong> hauls every column across the wire (dead weight your API
          discards) and, worse, makes Index Only Scans impossible — no index covers all columns.
          Select what you use. <strong>Functions wrapping indexed columns</strong>:{' '}
          <code>WHERE date(created_at) = &apos;2026-07-01&apos;</code> cannot use the index on{' '}
          <code>created_at</code> — the index stores timestamps, not the function&apos;s output.
          Rewrite as a range (
          <code>
            created_at &gt;= &apos;2026-07-01&apos; AND created_at &lt; &apos;2026-07-02&apos;
          </code>
          ) or build an expression index on <code>date(created_at)</code>. Same trap:{' '}
          <code>UPPER(email) = …</code>, <code>id::text = …</code>.
        </p>
        <p>
          <strong>Leading-wildcard LIKE</strong>: <code>LIKE &apos;%gmail.com&apos;</code>{' '}
          can&apos;t descend a B-tree, which sorts left-to-right —{' '}
          <code>LIKE &apos;user@%&apos;</code> can. (For genuine substring search: a trigram GIN
          index.) <strong>OR across columns</strong> often defeats a single index; Postgres may save
          you with a <code>BitmapOr</code> over two indexes, but when it doesn&apos;t, rewriting as
          two SELECTs glued with <code>UNION ALL</code> lets each branch use its own index cleanly.{' '}
          <strong>NOT IN with a nullable subquery</strong> is a correctness <em>and</em> performance
          trap: if the subquery returns a single NULL, <code>NOT IN</code> returns zero rows —
          three-valued logic says <code>x &lt;&gt; NULL</code> is unknown, never true. Use{' '}
          <code>NOT EXISTS</code>, which handles NULLs sanely and plans better.
        </p>
        <p>
          <strong>Correlated subqueries in SELECT</strong> —{' '}
          <code>(SELECT count(*) FROM orders WHERE customer_id = c.id)</code> — execute once per
          outer row: row-by-row work disguised as one query. Rewrite as a{' '}
          <code>LEFT JOIN … GROUP BY</code> (one hash aggregate over all orders), or{' '}
          <code>LEFT JOIN LATERAL</code> when you need &quot;top N per group&quot; shapes the plain
          join can&apos;t express. The same avoid-row-by-row rule powers analytics: push aggregation
          into one set-based statement instead of looping in Python, and pre-aggregate dashboard
          queries into a materialized view refreshed on a schedule instead of re-scanning millions
          of rows per page load.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pagination at scale — OFFSET is a treadmill">
        <p>
          <code>LIMIT 20 OFFSET 100000</code> does not skip to row 100,001. Postgres must{' '}
          <em>produce and discard</em> 100,000 rows, then return 20 — page 5,000 costs 5,000× more
          than page 1, and rows shifting underneath concurrent inserts make users see duplicates or
          gaps between pages. <strong>Keyset (cursor) pagination</strong> remembers where the last
          page ended and seeks straight there:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- index to support it
CREATE INDEX idx_orders_created_id ON orders (created_at DESC, id DESC);

-- first page
SELECT id, customer_id, total, created_at FROM orders
ORDER BY created_at DESC, id DESC LIMIT 20;

-- next page: cursor = (created_at, id) of the last row you returned
SELECT id, customer_id, total, created_at FROM orders
WHERE (created_at, id) < ('2026-06-30 10:30:00+00', 812345)
ORDER BY created_at DESC, id DESC LIMIT 20;`}</pre>
        <p>
          The <code>id</code> tiebreaker matters: <code>created_at</code> alone isn&apos;t unique,
          and a non-unique cursor skips or repeats rows that share a timestamp. The trade-off:
          keyset can&apos;t jump to an arbitrary page number — which is fine, because infinite
          scroll and next/prev are what users actually do.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="OFFSET vs keyset pagination"
        columns={['Aspect', 'OFFSET / LIMIT', 'Keyset (cursor)']}
        rows={[
          [
            'Cost of page N',
            'Grows linearly — produces and discards N×page_size rows',
            'Constant — index seek straight to the cursor position',
          ],
          [
            'Stability under concurrent writes',
            'Rows shift between requests: duplicates and gaps across pages',
            'Stable — the cursor is an absolute position, not a count',
          ],
          ['Random page access ("jump to page 371")', 'Trivial', 'Not supported — next/prev only'],
          [
            'Requirements',
            'None',
            'A unique, ordered cursor — e.g. (created_at, id) — with a matching index',
          ],
        ]}
      />

      <ConceptBlock title="The ops toolkit — finding and fixing the slow stuff">
        <p>
          <strong>pg_stat_statements</strong> answers &quot;which queries are actually slow in
          production&quot; — don&apos;t guess, measure. It aggregates every normalized query with
          calls, total and mean time. Sort by <code>total_exec_time</code>: a 5ms query called a
          million times an hour beats your 2-second report as the real problem.{' '}
          <strong>Stale statistics</strong>: after any bulk load, migration backfill or mass delete,
          run <code>ANALYZE</code> yourself — autovacuum will get there eventually, but
          &quot;eventually&quot; can be an hour of misplanned queries.
        </p>
        <p>
          <strong>work_mem and spilling</strong>: sorts and hashes get <code>work_mem</code>{' '}
          (default a tiny 4MB) per operation. A sort that doesn&apos;t fit spills to disk — in
          EXPLAIN ANALYZE it shows as <code>Sort Method: external merge Disk: 210400kB</code>{' '}
          instead of <code>quicksort Memory:</code>. Fixes, in order of preference: an index that
          provides the order so no sort happens at all; a session-level <code>SET work_mem</code>{' '}
          for the heavy query. Raising it globally is dangerous — it&apos;s per sort per connection,
          and 200 connections × several sorts can eat your RAM. For analytical workloads on
          append-only time-series, remember the cheap wins from earlier lessons: BRIN indexes on the
          timestamp, partitioning by date range so queries prune whole partitions, and partial
          indexes matching the <code>WHERE status = &apos;completed&apos;</code> your reports always
          carry.
        </p>
      </ConceptBlock>

      <ConceptBlock title='The investigation playbook — when "the app is slow" lands on you'>
        <p>
          Everything above is the toolbox; this is the order you reach into it during an incident.
          Skipping steps is how you spend an afternoon tuning a query that wasn&apos;t the problem.
        </p>
        <p>
          <strong>1. Confirm it&apos;s actually the database.</strong> &quot;The app is slow&quot;
          is not a database ticket yet. Check your APM&apos;s latency breakdown first — if the
          endpoint spends 40ms in SQL and 3 seconds in an external API call, you&apos;re done here.
          If the database is implicated, look at <code>pg_stat_activity</code>: lots of sessions
          with <code>wait_event</code> set (lock waits, I/O waits) tells you whether queries are
          slow or merely <em>queued</em> behind something else.
        </p>
        <p>
          <strong>2. Find the offender with pg_stat_statements.</strong> Never start from the query
          someone <em>suspects</em>; start from what the database measured:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT query, calls, mean_exec_time, total_exec_time, rows, shared_blks_read
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;`}</pre>
        <p>
          Read <strong>mean and total together</strong>. A 5ms query called 100,000 times an hour
          costs 500 seconds — it beats the 2-second report called twice, even though the report
          feels slower. Total time finds the aggregate burden your APM traces miss; mean time finds
          the individually painful ones. Attack by total first unless a specific endpoint is the
          complaint.
        </p>
        <p>
          <strong>3. Reproduce with EXPLAIN (ANALYZE, BUFFERS)</strong> — on production-shaped data
          and production-shaped parameters. The 8ms-in-dev, 12s-in-prod trap from the quiz is real:
          selectivity belongs to the value, so a plan verified against a 500-row dev table proves
          nothing.
        </p>
        <p>
          <strong>4. Classify the cause.</strong> Almost every slow plan is one of four shapes: a{' '}
          <strong>missing or unusable index</strong> (Seq Scan plus high <code>Buffers: read</code>{' '}
          — or an index defeated by a function-wrapped column); a <strong>bad row estimate</strong>{' '}
          (estimated vs actual off by 100× — run <code>ANALYZE</code>, or add extended statistics
          for correlated columns); <strong>bloat</strong> (huge Buffers to return a handful of rows
          — dead tuples, covered in{' '}
          <Link href="/learn/databases/mvcc-vacuum" className="text-primary underline">
            MVCC &amp; Vacuum
          </Link>
          ); or <strong>the query is fine and the app calls it N+1 times</strong> — a 2ms query with{' '}
          <code>calls</code> in the millions is an ORM loop, not a SQL problem (see{' '}
          <Link href="/learn/databases/orm-patterns" className="text-primary underline">
            ORM patterns
          </Link>
          ).
        </p>
        <p>
          <strong>5. Fix one thing, re-measure.</strong> One index, or one rewrite, or one{' '}
          <code>ANALYZE</code> — then run the same EXPLAIN and keep the before/after output. Change
          three things at once and you won&apos;t know which one worked, which matters the next time
          this pattern shows up. The before/after plan pair is also the artifact your incident
          writeup wants.
        </p>
      </ConceptBlock>

      <ConceptBlock title="auto_explain — plans for the queries you can't reproduce">
        <p>
          The worst slow queries are the ones that are only slow <em>sometimes</em> — a plan flip
          under a rare parameter, a lock wait, a cold cache at 3 AM. By the time you&apos;re at a
          psql prompt, the moment is gone. <strong>auto_explain</strong> fixes this by logging the
          actual plan of any query that exceeds a threshold, as it happens in production:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- postgresql.conf (or ALTER SYSTEM)
shared_preload_libraries = 'auto_explain'
auto_explain.log_min_duration = '500ms'  -- log plans of anything slower
auto_explain.log_analyze = on            -- include actual rows/times
auto_explain.log_buffers = on            -- include buffer counts`}</pre>
        <p>
          The caveats: <code>log_analyze</code> makes Postgres collect per-node timing for{' '}
          <em>every</em> query (it can&apos;t know in advance which ones will cross the threshold),
          which adds measurable overhead on hot systems — some teams run it with{' '}
          <code>auto_explain.sample_rate</code> below 1.0, or leave <code>log_analyze</code> off and
          settle for estimated plans. <code>log_buffers</code> only works with{' '}
          <code>log_analyze</code> on. The poor-man&apos;s version is{' '}
          <code>log_min_duration_statement = 500</code> — it logs the slow query <em>text</em> but
          not the plan, which still tells you what to feed into EXPLAIN yourself. Either way, the
          principle is the same one behind pg_stat_statements: instrument production, because
          that&apos;s the only place the truth lives.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'The planner picks the cheapest plan by cost model (seq_page_cost vs random_page_cost) fed by statistics from ANALYZE — bad statistics mean confident, terrible plans. Set random_page_cost ≈ 1.1 on SSDs.',
          'EXPLAIN ANALYZE shows estimates next to reality; a large estimated-vs-actual rows gap is the #1 clue. BUFFERS separates cache hits from disk reads, and actual rows/time are per loop.',
          'Seq Scan is not a bug: index scans pay random I/O per row, so above ~10–20% selectivity full scans win. Bitmap Heap Scan bridges the middle; Index Only Scan needs a fresh visibility map (Heap Fetches: 0).',
          'Index killers: functions wrapping columns (date(created_at) = …), leading-wildcard LIKE, SELECT * (blocks index-only scans), NOT IN with NULLs, correlated subqueries — rewrite as ranges, expression indexes, UNION ALL, NOT EXISTS, JOINs.',
          'OFFSET pagination produces and discards every skipped row; keyset pagination with (created_at, id) and a matching index makes every page cost the same.',
          'Find real problems with pg_stat_statements, re-ANALYZE after bulk loads, and watch for Sort Method: external merge — a sort spilling past work_mem to disk.',
        ]}
      />

      <PracticeLab
        title="Query performance"
        intro="This is the practice-heaviest lesson in the track — reading plans is a muscle. Run everything against a scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). The setup builds a 1M-row orders table; every exercise uses it."
        exercises={[
          {
            prompt:
              'Build the lab table: 1M orders across 10k customers and two years, with a skewed status column (99% completed). Then create the two indexes and run ANALYZE.',
            setup:
              "CREATE TABLE orders (\n  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,\n  customer_id int NOT NULL,\n  status text NOT NULL,\n  total numeric(10,2) NOT NULL,\n  created_at timestamptz NOT NULL\n);\n\nINSERT INTO orders (customer_id, status, total, created_at)\nSELECT (random() * 10000)::int,\n       CASE WHEN random() < 0.99 THEN 'completed' ELSE 'refunded' END,\n       (random() * 500)::numeric(10,2),\n       now() - (random() * interval '730 days')\nFROM generate_series(1, 1000000);",
            hint: 'CREATE INDEX takes seconds on 1M rows. ANALYZE afterwards so the planner knows the real distribution.',
            solution:
              "CREATE INDEX idx_orders_status ON orders (status);\nCREATE INDEX idx_orders_customer ON orders (customer_id);\nANALYZE orders;\n\n-- sanity check the skew the planner now knows about:\nSELECT most_common_vals, most_common_freqs\nFROM pg_stats WHERE tablename = 'orders' AND attname = 'status';",
            explanation:
              "pg_stats shows what the planner believes: 'completed' at ~0.99 frequency, 'refunded' at ~0.01. That belief is why the same WHERE status = ? query will get a Seq Scan for one value and a Bitmap Heap Scan for the other.",
          },
          {
            prompt:
              'Find a misestimate: delete the statistics view of reality by bulk-changing data without ANALYZE, then read the plan. UPDATE ~200k rows to a brand-new status, immediately EXPLAIN ANALYZE a query on that status, and identify the estimated-vs-actual gap. Then fix it.',
            setup:
              "UPDATE orders SET status = 'chargeback' WHERE id % 5 = 0;\n-- do NOT run ANALYZE yet",
            hint: "The planner has never heard of 'chargeback' — its most-common-values list predates the UPDATE. Compare rows= against actual rows in the top node.",
            solution:
              "EXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM orders WHERE status = 'chargeback';\n-- estimate is tiny (planner thinks the value barely exists),\n-- actual rows ≈ 200000 — a huge gap, and likely a bad plan shape.\n\nANALYZE orders;\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM orders WHERE status = 'chargeback';\n-- estimate now ≈ 200000, and the planner correctly picks Seq Scan\n-- (20% of the table — random index fetches would be slower).",
            explanation:
              'This is the after-a-bulk-load failure mode in miniature: statistics describe the table as it was. The fix is always ANALYZE, and note the corrected plan is a Seq Scan — the right answer for 20% selectivity, proving Seq Scan is a verdict, not a failure.',
          },
          {
            prompt:
              'The report query WHERE date(created_at) = current_date - 1 refuses to use any index on created_at. Prove it with EXPLAIN, then fix it two different ways.',
            hint: 'The index stores timestamptz values; date(created_at) is a different value the index has never seen. Either compare the raw column against a range, or index the expression itself.',
            solution:
              'EXPLAIN ANALYZE SELECT count(*) FROM orders\nWHERE date(created_at) = current_date - 1;   -- Seq Scan, always\n\n-- fix 1: sargable range on the raw column\nCREATE INDEX idx_orders_created ON orders (created_at);\nEXPLAIN ANALYZE SELECT count(*) FROM orders\nWHERE created_at >= (current_date - 1)::timestamptz\n  AND created_at <  current_date::timestamptz;  -- Index/Bitmap scan\n\n-- fix 2: expression index matching the query exactly\nCREATE INDEX idx_orders_created_date ON orders (date(created_at));\nEXPLAIN ANALYZE SELECT count(*) FROM orders\nWHERE date(created_at) = current_date - 1;      -- now uses the index',
            explanation:
              'Prefer fix 1: the range form works with every index on created_at and composes with other predicates. Expression indexes are for cases you cannot rewrite — like LOWER(email) lookups — and must match the query expression exactly.',
          },
          {
            prompt:
              'Paginate to page 5,001 (20 per page) with OFFSET and time it. Then convert to keyset pagination on (created_at DESC, id DESC) and compare EXPLAIN ANALYZE for both.',
            hint: 'Grab the (created_at, id) of the last row of an earlier page as your cursor. The keyset index must match the ORDER BY direction.',
            solution:
              "CREATE INDEX idx_orders_created_id ON orders (created_at DESC, id DESC);\n\n-- OFFSET: reads and discards 100,000 rows\nEXPLAIN ANALYZE\nSELECT id, total, created_at FROM orders\nORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 100000;\n\n-- keyset: pick a cursor from the data\nSELECT created_at, id FROM orders\nORDER BY created_at DESC, id DESC LIMIT 1 OFFSET 100000;\n\nEXPLAIN ANALYZE\nSELECT id, total, created_at FROM orders\nWHERE (created_at, id) < ('<cursor_ts>', <cursor_id>)\nORDER BY created_at DESC, id DESC LIMIT 20;",
            explanation:
              'The OFFSET plan shows the index scan producing 100,020 rows so the Limit node can throw away 100,000. The keyset plan seeks directly to the cursor and produces 20 — actual rows tells the whole story. The row-comparison (a, b) < (x, y) is one indexable predicate, not two ANDed ones.',
          },
          {
            prompt:
              'A dashboard runs a correlated subquery: for each of the first 100 customers, count their orders. Rewrite it as a join and compare the plans.',
            setup:
              "CREATE TABLE customers AS\nSELECT g AS id, 'customer_' || g AS name FROM generate_series(1, 10000) g;\nALTER TABLE customers ADD PRIMARY KEY (id);\nANALYZE customers;",
            hint: 'In the correlated version, look for a SubPlan executed with loops=100. The join version aggregates orders once.',
            solution:
              '-- row-by-row: the subquery runs once per customer\nEXPLAIN ANALYZE\nSELECT c.name,\n       (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS n\nFROM customers c WHERE c.id <= 100;\n\n-- set-based: one pass over orders\nEXPLAIN ANALYZE\nSELECT c.name, count(o.id) AS n\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id\nWHERE c.id <= 100\nGROUP BY c.id, c.name;',
            explanation:
              'With an index on customer_id and only 100 outer rows, the correlated form survives — but it scales linearly with the outer row count while the join scales with data size once. The loops= field in the plan is how you spot hidden row-by-row execution inside a single SQL statement.',
          },
          {
            prompt:
              'Make a sort spill to disk, catch it in the plan, then fix it twice: once with work_mem, once with an index that removes the sort entirely.',
            hint: "Default work_mem is 4MB; sorting 1M wide-ish rows blows past it. Look for 'Sort Method: external merge  Disk: …kB'.",
            solution:
              "SET work_mem = '4MB';\nEXPLAIN ANALYZE\nSELECT id, customer_id, total FROM orders ORDER BY total DESC;\n-- Sort Method: external merge  Disk: ~30000kB\n\n-- fix A: session-level memory for the heavy query\nSET work_mem = '128MB';\nEXPLAIN ANALYZE\nSELECT id, customer_id, total FROM orders ORDER BY total DESC;\n-- Sort Method: quicksort  Memory: …kB\nRESET work_mem;\n\n-- fix B: let an index provide the order — no Sort node at all\nCREATE INDEX idx_orders_total ON orders (total DESC);\nEXPLAIN ANALYZE\nSELECT id, customer_id, total FROM orders\nORDER BY total DESC LIMIT 100;",
            explanation:
              'The index fix only shines with a LIMIT — reading the whole table via an index is all random I/O, so the planner may still sort for unbounded results. work_mem is per sort per connection: raise it for the session running the report, never globally as a reflex.',
          },
          {
            prompt:
              'Chase an Index Only Scan: query only indexed columns, observe Heap Fetches, then VACUUM and watch them drop to zero.',
            hint: 'You need an index containing every column the query touches, and a visibility map made current by VACUUM. The chargeback UPDATE earlier dirtied many pages.',
            solution:
              'CREATE INDEX idx_orders_cust_created ON orders (customer_id, created_at);\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT customer_id, created_at FROM orders WHERE customer_id = 42;\n-- Index Only Scan … Heap Fetches: <nonzero> (pages not all-visible)\n\nVACUUM orders;\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT customer_id, created_at FROM orders WHERE customer_id = 42;\n-- Heap Fetches: 0 — the heap was never touched',
            explanation:
              'MVCC means the index alone cannot prove a row is visible to your snapshot; the visibility map is the shortcut, and VACUUM is what sets its bits. This is also the argument against SELECT * — one extra column not in the index and the index-only path is gone.',
          },
          {
            prompt:
              'Set up pg_stat_statements and write the two triage queries you would run in an incident: top queries by total time, and by mean time.',
            hint: "The extension needs shared_preload_libraries = 'pg_stat_statements' (docker: append -c shared_preload_libraries=pg_stat_statements to the run command), then CREATE EXTENSION in the database.",
            solution:
              'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;\n\n-- biggest aggregate burden (frequency × cost)\nSELECT left(query, 60) AS query, calls,\n       round(total_exec_time::numeric) AS total_ms,\n       round(mean_exec_time::numeric, 2) AS mean_ms\nFROM pg_stat_statements\nORDER BY total_exec_time DESC LIMIT 10;\n\n-- individually slowest\nSELECT left(query, 60) AS query, calls,\n       round(mean_exec_time::numeric, 2) AS mean_ms,\n       rows / GREATEST(calls, 1) AS avg_rows\nFROM pg_stat_statements\nORDER BY mean_exec_time DESC LIMIT 10;\n\nSELECT pg_stat_statements_reset();  -- after fixing, to measure fresh',
            explanation:
              'total_exec_time finds the death-by-a-thousand-cuts query your APM misses; mean_exec_time finds the reports. Queries are normalized (constants replaced by $1), so all pages of the same endpoint aggregate into one row — take that row and feed it to EXPLAIN ANALYZE.',
          },
          {
            prompt:
              'Triage drill: below is a pg_stat_statements top-10 from a production incident ("checkout is slow"). Decide which query you attack first, and write one sentence justifying it against the two runners-up.',
            setup:
              'query                                              | calls   | mean_ms | total_ms  | rows\n---------------------------------------------------+---------+---------+-----------+---------\nSELECT * FROM products WHERE id = $1               | 4200000 |    4.8  | 20160000  | 4200000\nSELECT ... FROM orders o JOIN ... (monthly report) |       2 | 2100.0  |     4200  |   90000\nUPDATE carts SET updated_at = $1 WHERE id = $2     |  980000 |    6.1  |  5978000  |  980000\nSELECT count(*) FROM sessions WHERE expires > $1   |  120000 |   41.0  |  4920000  |  120000\nINSERT INTO events (payload) VALUES ($1)           | 2100000 |    1.2  |  2520000  | 2100000',
            hint: 'Rank by total_ms, not mean_ms — then ask WHY the top query has 4.2M calls when checkout handles a few thousand orders an hour. mean 4.8ms is not the problem.',
            solution:
              '-- Attack: SELECT * FROM products WHERE id = $1\n--\n-- It owns ~56% of all database time (20,160s), triple the next query.\n-- But the fix is NOT SQL tuning: 4.8ms for a PK lookup is already good.\n-- 4.2M calls is the tell — checkout is fetching products one-by-one\n-- in a loop (N+1). Fix the app: batch into WHERE id = ANY($1),\n-- or eager-load through the ORM.\n--\n-- Runners-up, and why they wait:\n-- * monthly report (mean 2100ms): individually slowest, but 2 calls =\n--   4.2s total. Invisible to users at checkout. Tune it later.\n-- * UPDATE carts: second by total, but 6.1ms per call is reasonable;\n--   its call count matches real traffic.',
            explanation:
              'This is the total-vs-mean trap in both directions at once: the scariest mean (the 2.1s report) is irrelevant to the incident, and the biggest total is not slow per-call — its calls column is the smoking gun. pg_stat_statements tells you WHERE the time goes; whether the fix is an index, a rewrite, or an app-side N+1 repair is a separate diagnosis. A great query called 4 million times is an application bug wearing a database costume.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You created an index on orders.status, but EXPLAIN shows a Seq Scan for WHERE status = ‘completed’. Which explanation is NOT a legitimate reason for the planner’s choice?',
            options: [
              "'completed' matches ~95% of rows — reading the table sequentially is genuinely cheaper than millions of random heap fetches",
              'The table is small enough to fit in a handful of pages, so any index detour costs more than just reading it',
              'Postgres can only use one index per query, and the primary key index already claimed the slot',
            ],
            answer: 2,
            explanation:
              'The one-index-per-query rule is a myth — Bitmap scans routinely combine several indexes (BitmapAnd/BitmapOr). Low selectivity and tiny tables are the two classic legitimate reasons; the third is stale statistics or an inflated random_page_cost making index access look pricier than it is.',
          },
          {
            question:
              'A plan node reads (rows=5) (actual … rows=512000 loops=1), and the query joins that result with a Nested Loop that takes 90 seconds. What is broken and what do you do first?',
            options: [
              'The Nested Loop implementation is buggy — force a Hash Join with enable_nestloop = off in production config',
              'Statistics are stale or missing for that table/predicate — the planner sized a Nested Loop for 5 rows, then executed it 512,000 times; run ANALYZE and re-plan',
              'work_mem is too small — raise it so the loop fits in memory',
            ],
            answer: 1,
            explanation:
              'A 100,000× row misestimate upstream poisons every decision downstream — Nested Loop is only wrong because it was chosen for the wrong cardinality. Fix the estimate (ANALYZE, possibly raising the statistics target) and the plan usually fixes itself. Forcing planner flags in production config treats the symptom for every query at once.',
          },
          {
            question:
              'Your API paginates with LIMIT 20 OFFSET (page-1)*20. Page 1 returns in 4ms; page 5,000 takes 3 seconds and support says users see duplicate items while scrolling. Why, and what is the fix?',
            options: [
              'The connection pool is exhausted at high page numbers — add PgBouncer',
              'OFFSET 99,980 forces Postgres to produce and discard 99,980 rows first, and concurrent inserts shift rows between requests — switch to keyset pagination on (created_at, id) with a matching index',
              'The ORDER BY column needs a hash index for deep pages',
            ],
            answer: 1,
            explanation:
              'Both symptoms have the same root: OFFSET counts rows from the top on every request. Deep pages pay linearly growing cost, and any insert shifts the numbering so page boundaries move mid-scroll. A keyset cursor is an absolute position — constant cost, stable pages, at the price of no random page jumps.',
          },
          {
            question:
              'A query runs in 8ms in psql when you test it, but the same query in production takes 12 seconds — with a different parameter value. What is the most likely cause?',
            options: [
              'Data skew: your test value is rare (index-friendly) while the production value matches a huge share of rows, so the correct plans genuinely differ — reproduce with EXPLAIN ANALYZE using the production parameter',
              'psql has a faster wire protocol than application drivers',
              'Production disables indexes during business hours to reduce write amplification',
            ],
            answer: 0,
            explanation:
              'Selectivity belongs to the value, not the query. WHERE customer_id = ? might match 3 rows for you and 400,000 for a marketplace power-seller — different correct plans, wildly different times. Always benchmark with production-shaped parameters; a related trap is a cached generic plan in prepared statements serving the average case to an outlier value.',
          },
          {
            question:
              'WHERE date(created_at) = ‘2026-07-01’ does a Seq Scan despite an index on created_at. Why?',
            options: [
              'The B-tree indexes created_at values, not date(created_at) outputs — wrapping the column in a function makes the predicate unmatchable; rewrite as created_at >= ‘2026-07-01’ AND created_at < ‘2026-07-02’',
              'Date comparisons always require a GIN index',
              'The index is corrupted and needs REINDEX',
            ],
            answer: 0,
            explanation:
              'An index can only answer questions about the exact values it stores. The range rewrite keeps the raw column on the left (a "sargable" predicate) and works with any created_at index; the alternative is an expression index on date(created_at) matching the query text exactly.',
          },
          {
            question:
              'EXPLAIN ANALYZE on a report shows: Sort Method: external merge Disk: 480520kB. What is happening and what is the safest fix?',
            options: [
              'The table is bloated — run VACUUM FULL immediately',
              'The sort needs ~480MB but work_mem allows far less, so it spills to disk — SET work_mem higher for that session, or add an index that provides the order so the Sort node disappears',
              'The disk is failing; external merge indicates I/O errors',
            ],
            answer: 1,
            explanation:
              'external merge means an on-disk merge sort — often several times slower than in-memory quicksort. Scope the work_mem raise to the session or user running the report: it is allocated per sort operation per connection, so a global raise multiplied across a busy pool can exhaust RAM.',
          },
          {
            question:
              'SELECT * FROM customers WHERE id NOT IN (SELECT customer_id FROM orders) suddenly returns zero rows, though you know some customers have never ordered. What happened?',
            options: [
              'The planner chose a Hash Anti Join, which drops unmatched rows',
              'Some orders.customer_id is NULL — NOT IN against a set containing NULL can never be true under three-valued logic; rewrite with NOT EXISTS',
              'The subquery result exceeded work_mem and was truncated',
            ],
            answer: 1,
            explanation:
              'x NOT IN (1, 2, NULL) expands to x<>1 AND x<>2 AND x<>NULL — and x<>NULL is unknown, so the whole predicate is never true for any row. NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id) has no NULL trap and typically plans as an efficient anti-join. Results are never silently truncated by memory limits.',
          },
          {
            question:
              'You built an index on (customer_id, created_at) and query only those two columns, but the plan shows Index Only Scan with Heap Fetches: 89,000 and it is barely faster than before. Why?',
            options: [
              'The visibility map is stale — heavy updates left heap pages not marked all-visible, so MVCC forces a heap visit per row to check visibility; VACUUM the table and Heap Fetches drops toward 0',
              'Index Only Scans only work on single-column indexes',
              'The index needs INCLUDE (customer_id) to be covering',
            ],
            answer: 0,
            explanation:
              'The index has the data but cannot prove the rows are visible to your snapshot — only the visibility map (maintained by VACUUM) grants the heap-skipping shortcut. Multi-column indexes support index-only scans fine, and key columns never need to be repeated in INCLUDE.',
          },
          {
            question:
              'During an incident, pg_stat_statements shows query A: mean 3ms, 800,000 calls, 2,400s total; query B: mean 4s, 30 calls, 120s total. The on-call engineer starts optimizing query B because "4 seconds is obviously broken". What is wrong with that call?',
            options: [
              'Nothing — the slowest individual query is always the right first target',
              'Query A owns 20× more database time; at 3ms per call the fix is probably not SQL at all but the application calling it 800,000 times (N+1) — total_exec_time picks the target, and the calls column diagnoses it',
              'Query B should be killed with pg_cancel_backend before any analysis',
            ],
            answer: 1,
            explanation:
              'Mean time finds what feels slow; total time finds what the database actually spends its life doing. A 3ms query is usually already well-planned — 800,000 calls points at an application loop, so the fix lives in the ORM layer, not in an index. Query B is worth a look later, but during an incident you attack the biggest share of total time first.',
          },
          {
            question:
              'A query is slow in production a few times per night, but every time you run it by hand it finishes in 20ms and you cannot reproduce the slowness. What gets you the actual plan of the slow executions?',
            options: [
              'Run EXPLAIN ANALYZE in a loop overnight and hope to catch it',
              'Enable auto_explain with log_min_duration = 500ms so Postgres logs the real plan (with log_analyze for actual row counts) whenever an execution crosses the threshold — accepting the timing-instrumentation overhead, or sampling it',
              'Increase work_mem — intermittent slowness is always a sort spilling to disk',
            ],
            answer: 1,
            explanation:
              'auto_explain captures the plan of the execution that was actually slow — including plan flips from unlucky parameters or generic prepared-statement plans that a hand-run query will never show you. The cost is that log_analyze times every query, so busy systems sample or run without it. log_min_duration_statement is the lighter fallback: it logs the offending query text, which you then EXPLAIN yourself.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
