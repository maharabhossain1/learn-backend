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
  title: 'Advanced PostgreSQL',
  description:
    'JSONB, full-text search, window functions, CTEs, LATERAL, materialized views, arrays and more — the features that replace a second database.',
};

export default function AdvancedPostgresPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 12"
        title="Advanced PostgreSQL"
        intro="Postgres is quietly also a document store, a search engine, an analytics engine and a graph walker. This lesson is a tour: for each feature you get the problem it solves, a worked example, and the gotcha that bites in production. Master these and you delete a MongoDB, an Elasticsearch and half your Python reporting scripts."
      />

      <ConceptBlock title="JSONB — the document store inside your relational database">
        <p>
          <strong>The problem</strong>: some data has no fixed schema — product attributes that
          differ per product, webhook payloads, user preferences. Adding a column per possible field
          is madness; a separate key-value table (EAV) makes every query a join festival. JSONB
          stores the whole document in one column and still lets you query inside it.
        </p>
        <p>
          There are two JSON types. <code>json</code> stores the raw text and re-parses it on every
          read. <code>jsonb</code> parses once into a binary format: faster to read, indexable,
          supports the rich operators — at the cost of losing key order and being slightly slower to
          write. <strong>Always use JSONB</strong> unless you must preserve the exact input bytes.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE TABLE products (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  attributes jsonb NOT NULL DEFAULT '{}'
);
INSERT INTO products (name, attributes) VALUES
  ('Laptop', '{"brand":"Dell","ram":32,"tags":["portable"],"specs":{"cpu":"i9"}}');

SELECT attributes -> 'brand'  FROM products;   -- "Dell"  (jsonb, quoted)
SELECT attributes ->> 'brand' FROM products;   -- Dell    (text, for comparisons)
SELECT attributes #>> '{specs,cpu}' FROM products;         -- path access: i9

-- @> containment: "does this doc contain this sub-document?"
SELECT name FROM products WHERE attributes @> '{"brand":"Dell"}';
-- ? key existence
SELECT name FROM products WHERE attributes ? 'ram';

-- update one nested field without rewriting the app-side document
UPDATE products
SET attributes = jsonb_set(attributes, '{specs,cpu}', '"i9-13900K"')
WHERE id = 1;`}</pre>
        <p>
          The killer feature is the <strong>GIN index</strong>: one index makes containment and
          key-existence queries fast on <em>any</em> key, without knowing the keys in advance.{' '}
          <code>CREATE INDEX ON products USING GIN (attributes);</code> supports <code>@&gt;</code>,{' '}
          <code>?</code>, <code>?|</code>, <code>?&amp;</code>. The variant{' '}
          <code>GIN (attributes jsonb_path_ops)</code> supports only <code>@&gt;</code> but is much
          smaller and faster — pick it when containment is all you do.
        </p>
        <p>
          <strong>The gotcha</strong>: JSONB is not an excuse to skip schema design. A field you
          filter or sort on constantly (
          <code>WHERE attributes -&gt;&gt; &apos;user_id&apos; = &apos;42&apos;</code>) belongs in a
          typed, indexed column — it will always beat the JSONB path, and it gets constraints and
          foreign keys for free. Rule of thumb: known, queried fields → real columns; variable,
          document-shaped remainder → one JSONB column. Also beware &gt;8KB documents in hot tables
          — every read pays TOAST overhead.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Full-text search — why LIKE '%term%' can't compete">
        <p>
          <strong>The problem</strong>: <code>WHERE body LIKE &apos;%postgres%&apos;</code> has
          three fatal flaws. A leading wildcard can&apos;t use a B-tree index, so it scans every
          row. It matches substrings, not words (&quot;compostgresql&quot; matches). And it knows
          nothing about language — searching &quot;jump&quot; misses &quot;jumped&quot; and
          &quot;jumping&quot;.
        </p>
        <p>
          Postgres FTS works on two types: <code>tsvector</code> — the document reduced to sorted,
          stemmed <em>lexemes</em> with positions — and <code>tsquery</code> — a boolean query of
          lexemes. Stemming means &quot;jumped&quot;, &quot;jumping&quot; and &quot;jumps&quot; all
          become the lexeme <code>jump</code>, and stop words (&quot;the&quot;, &quot;over&quot;)
          vanish:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT to_tsvector('english', 'The quick brown foxes jumped over the lazy dogs');
-- 'brown':3 'dog':9 'fox':4 'jump':5 'lazi':8 'quick':2

-- The production pattern (PG12+): generated tsvector column + GIN index.
ALTER TABLE articles ADD COLUMN search_vector tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(body,  '')), 'B')
  ) STORED;
CREATE INDEX articles_search_gin ON articles USING GIN (search_vector);

-- Query with Google-like syntax: quoted phrases, - for NOT.
SELECT id, title,
       ts_rank(search_vector, q) AS rank
FROM   articles,
       websearch_to_tsquery('english', '"full text" search -mysql') AS q
WHERE  search_vector @@ q
ORDER BY rank DESC
LIMIT 10;`}</pre>
        <p>
          <code>@@</code> is the match operator; <code>ts_rank</code> scores relevance by term
          frequency (weights A&gt;B boost title hits over body hits);{' '}
          <code>websearch_to_tsquery</code> safely parses raw user input — never build tsquery
          strings by concatenation. <strong>The gotcha</strong>: <code>ts_headline</code> (snippet
          highlighting) re-processes the original text, so call it only on the final page of
          results, never across the whole match set. And when you need typo tolerance or indexed{' '}
          <code>ILIKE &apos;%term%&apos;</code> for short strings like usernames, that&apos;s a
          different tool: the <code>pg_trgm</code> extension with a trigram GIN index.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Window functions — aggregate without collapsing rows">
        <p>
          <strong>The mental model</strong>: <code>GROUP BY</code> collapses each group into one row
          — you get the total but lose the detail. A window function computes over a group (
          <code>PARTITION BY</code>) but <strong>keeps every row</strong>, attaching the result
          alongside. &quot;Show each order AND what fraction of its customer&apos;s total it
          represents&quot; is impossible with GROUP BY alone and one line with a window:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT id, customer_id, amount,
       amount / SUM(amount) OVER (PARTITION BY customer_id) AS share_of_customer
FROM   orders;
-- every order row survives; SUM is computed per-customer and repeated onto each row

-- Anatomy:  fn(...) OVER (PARTITION BY ... ORDER BY ... <frame>)
-- PARTITION BY: independent groups.  ORDER BY: ordering inside each group.
-- frame: which neighboring rows the function sees (running totals, moving averages).`}</pre>
        <p>
          The ranking trio all order rows within a partition but disagree about ties — and the
          difference is exactly what a &quot;top 10 leaderboard&quot; ticket turns into a bug:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Ranking functions: two rows tied for first, then a third row"
        columns={['Function', 'How ties are ranked', 'Sequence produced']}
        rows={[
          [
            'ROW_NUMBER()',
            'No ties allowed — equal rows get arbitrary distinct numbers',
            '1, 2, 3 — use for top-N per group (guaranteed N rows)',
          ],
          [
            'RANK()',
            'Equal rows share a rank; following rank skips',
            '1, 1, 3 — Olympic style, gap after the tie',
          ],
          [
            'DENSE_RANK()',
            'Equal rows share a rank; no gap after',
            '1, 1, 2 — use when the report says "no gaps on ties"',
          ],
        ]}
      />

      <ConceptBlock title="Window functions — LAG, running totals, frames, NTILE">
        <p>
          <strong>LAG/LEAD</strong> reach into neighboring rows — the month-over-month comparison
          every dashboard wants, with zero self-joins:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`WITH monthly AS (
  SELECT date_trunc('month', sold_at) AS month, SUM(amount) AS revenue
  FROM   sales GROUP BY 1
)
SELECT month, revenue,
       LAG(revenue) OVER (ORDER BY month) AS prev_month,
       ROUND(100.0 * (revenue - LAG(revenue) OVER (ORDER BY month))
             / NULLIF(LAG(revenue) OVER (ORDER BY month), 0), 1) AS mom_pct
FROM monthly ORDER BY month;

-- Running total + 3-month moving average: the FRAME clause picks the rows.
SELECT month, revenue,
       SUM(revenue) OVER (ORDER BY month) AS running_total,
       AVG(revenue) OVER (ORDER BY month
                          ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS moving_avg_3m
FROM monthly;

-- NTILE(4): split customers into spending quartiles (1 = lowest).
SELECT customer_id, total_spent,
       NTILE(4) OVER (ORDER BY total_spent) AS quartile
FROM (SELECT customer_id, SUM(amount) AS total_spent
      FROM sales GROUP BY customer_id) t;

-- Top-N per group: rank inside a subquery, filter outside.
SELECT * FROM (
  SELECT product, category, revenue,
         ROW_NUMBER() OVER (PARTITION BY category
                            ORDER BY revenue DESC) AS rn
  FROM product_revenue
) ranked WHERE rn <= 3;`}</pre>
        <p>
          <strong>The gotcha</strong>: with an <code>ORDER BY</code> and no explicit frame, the
          default frame is <code>RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW</code> — great
          for running totals, but it means <code>LAST_VALUE(...)</code> returns the <em>current</em>{' '}
          row&apos;s value, not the partition&apos;s last. To get the true last value, spell out{' '}
          <code>ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING</code>. Also note you
          can&apos;t put a window function in <code>WHERE</code> — windows are evaluated after
          filtering, which is why top-N-per-group needs the subquery wrapper.
        </p>
      </ConceptBlock>

      <ConceptBlock title="CTEs — readable pipelines, and the materialization fence">
        <p>
          <strong>The problem</strong>: nested subqueries four levels deep are unreadable. A CTE (
          <code>WITH step1 AS (...), step2 AS (...)</code>) names each step of a pipeline. But CTEs
          have a performance history: before PG12, every CTE was <em>always materialized</em> —
          executed fully into a temp result — which acted as an <strong>optimization fence</strong>:
          the planner could not push your outer <code>WHERE id = 42</code> into the CTE, so it
          scanned the whole table first.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- PG12+: inlined by default when referenced once — the filter is pushed down.
WITH recent AS (
  SELECT * FROM orders WHERE created_at > now() - interval '30 days'
)
SELECT * FROM recent WHERE user_id = 42;   -- can use an index on (user_id, created_at)

-- Override the planner when you need to:
WITH expensive AS MATERIALIZED (...)       -- force run-once (volatile fns, reused many times)
WITH cheap     AS NOT MATERIALIZED (...)   -- force inlining / predicate pushdown`}</pre>
        <p>
          <strong>Recursive CTEs</strong> walk hierarchies — org charts, category trees, threaded
          comments — the thing plain SQL famously &quot;can&apos;t do&quot;. An anchor row set,{' '}
          <code>UNION ALL</code>, then a member that references the CTE itself; Postgres iterates
          until the recursive member returns no rows:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`WITH RECURSIVE org AS (
  SELECT id, name, manager_id, 0 AS depth      -- anchor: the root
  FROM   employees WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.name, e.manager_id, org.depth + 1
  FROM   employees e
  JOIN   org ON org.id = e.manager_id           -- walk down one level per iteration
)
SELECT * FROM org ORDER BY depth;`}</pre>
        <p>
          <strong>The gotcha</strong>: a cycle in the data (A manages B manages A) loops forever.
          Guard with a visited-path array (<code>WHERE NOT e.id = ANY(path)</code>) or, on PG14+,
          the built-in <code>CYCLE id SET is_cycle USING path</code> clause. Data-modifying CTEs (
          <code>WITH moved AS (DELETE ... RETURNING *)</code>) are always materialized and make
          great atomic move-between-tables pipelines.
        </p>
      </ConceptBlock>

      <ConceptBlock title="LATERAL joins — for each row, run this subquery">
        <p>
          <strong>The problem</strong>: &quot;for each customer, the 3 most recent orders.&quot; A
          normal join can&apos;t say <em>per customer, LIMIT 3</em>; a correlated subquery in the
          SELECT list can return only one value. <code>LATERAL</code> lets the right side of a join
          reference columns from the left side — it&apos;s a subquery executed once per outer row
          that can return multiple rows and columns:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT c.name, recent.amount, recent.created_at
FROM   customers c
LEFT JOIN LATERAL (
  SELECT amount, created_at
  FROM   orders o
  WHERE  o.customer_id = c.id      -- references the OUTER row — that's the LATERAL part
  ORDER BY created_at DESC
  LIMIT 3
) AS recent ON TRUE;               -- ON TRUE is required syntax for LEFT JOIN LATERAL`}</pre>
        <p>
          <code>CROSS JOIN LATERAL</code> drops customers with no orders (inner-join semantics);{' '}
          <code>LEFT JOIN LATERAL ... ON TRUE</code> keeps them with NULLs. Versus the
          window-function top-N: the window ranks <em>everything</em> then filters — fine for a full
          report; LATERAL with <code>LIMIT</code> can stop early per group via an index on{' '}
          <code>(customer_id, created_at DESC)</code> — usually faster when the outer set is small.{' '}
          <strong>The gotcha</strong>: without that supporting index, LATERAL runs one full sort per
          outer row. LATERAL is also the idiomatic way to join against set-returning functions like{' '}
          <code>unnest()</code> and <code>jsonb_each()</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Materialized views — precomputed reports with a staleness dial">
        <p>
          <strong>The problem</strong>: the dashboard endpoint aggregates 50M rows and takes 12
          seconds, and it&apos;s hit on every page load. A materialized view runs the query once,
          stores the result like a real table (indexable!), and serves reads instantly — trading
          freshness for speed:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE MATERIALIZED VIEW monthly_revenue AS
  SELECT date_trunc('month', sold_at)::date AS month,
         category,
         SUM(amount) AS revenue,
         COUNT(*)    AS order_count
  FROM   sales GROUP BY 1, 2;

SELECT * FROM monthly_revenue WHERE month = '2025-06-01';  -- instant

-- Plain refresh recomputes everything AND takes ACCESS EXCLUSIVE:
REFRESH MATERIALIZED VIEW monthly_revenue;         -- readers BLOCK until done

-- CONCURRENTLY diffs in new data without blocking readers,
-- but REQUIRES a unique index on the view:
CREATE UNIQUE INDEX ON monthly_revenue (month, category);
REFRESH MATERIALIZED VIEW CONCURRENTLY monthly_revenue;`}</pre>
        <p>
          <strong>The gotcha</strong> is double. First, a plain <code>REFRESH</code> in a cron job
          silently blocks every dashboard read for the duration — always create the unique index and
          refresh <code>CONCURRENTLY</code>. Second, Postgres has no incremental refresh (as of
          PG16): every refresh recomputes the full query, so if the data changes faster than you can
          recompute, a matview is the wrong tool — reach for a summary table maintained by triggers,
          or TimescaleDB continuous aggregates. And accept the staleness honestly: if the product
          requirement is &quot;real-time&quot;, a matview by definition isn&apos;t.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Generated columns — computed once, stored, indexable">
        <p>
          <strong>The problem</strong>: you keep computing the same derived value —{' '}
          <code>first_name || &apos; &apos; || last_name</code>, a line-item total, a tsvector — in
          every query, and application code drifts out of sync with SQL. A generated column computes
          it in the table definition, on write, exactly once:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE TABLE order_items (
  id         bigserial PRIMARY KEY,
  quantity   int      NOT NULL,
  unit_price numeric  NOT NULL,
  line_total numeric  GENERATED ALWAYS AS (quantity * unit_price) STORED
);
-- line_total appears in SELECT *, can be indexed, cannot be written directly.
CREATE INDEX ON order_items (line_total);`}</pre>
        <p>
          Postgres supports only <code>STORED</code> (computed on INSERT/UPDATE and written to
          disk), not virtual-on-read. The expression must be <strong>immutable</strong> — same
          inputs, same output, no <code>now()</code>, no other rows. That&apos;s why an{' '}
          <code>age_years</code> generated column is a trap: it&apos;s only recomputed when the row
          is written, so it silently goes stale. The two patterns you&apos;ll actually use: the FTS{' '}
          <code>tsvector</code> column from earlier, and computed totals/normalized keys (
          <code>lower(email)</code>) that need to be indexed <em>and</em> selected by name. If you
          only need the fast lookup and never select the value, a plain expression index is cheaper
          — no per-row storage.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Arrays — tags without a junction table">
        <p>
          <strong>The problem</strong>: a post has tags. The normalized answer is a{' '}
          <code>post_tags</code> junction table — correct, but heavy for what is often just a bag of
          labels queried by existence. Postgres arrays are first-class: typed, GIN-indexable, with
          containment operators mirroring JSONB&apos;s:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE TABLE posts (id bigserial PRIMARY KEY, title text, tags text[] DEFAULT '{}');
CREATE INDEX posts_tags_gin ON posts USING GIN (tags);

SELECT title FROM posts WHERE tags @> ARRAY['postgres'];      -- contains (uses GIN)
SELECT title FROM posts WHERE tags && ARRAY['sql','db'];      -- overlaps any
SELECT title FROM posts WHERE 'postgres' = ANY(tags);         -- scalar vs elements

-- unnest: array -> rows, e.g. tag frequency count
SELECT tag, COUNT(*) FROM posts, unnest(tags) AS tag
GROUP BY tag ORDER BY 2 DESC;

-- array_agg: rows -> array (the inverse)
SELECT customer_id, array_agg(DISTINCT category) FROM sales GROUP BY 1;`}</pre>
        <p>
          <strong>When arrays vs a junction table</strong>: arrays win for small, bounded
          collections of plain values queried by membership (tags, flags, role lists). A junction
          table wins the moment elements need their own attributes, need to be foreign keys with
          referential integrity, grow unboundedly, or need cross-row filtering and aggregation as
          first-class rows. <strong>The gotcha</strong>: there&apos;s no FK from an array element to
          another table — <code>tags bigint[]</code> pointing at a <code>tags</code> table can
          silently hold orphaned ids. If elements are references, normalize.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Range types + exclusion constraints — double-booking made impossible">
        <p>
          <strong>The problem</strong>: a meeting-room booking system. The naive schema stores{' '}
          <code>starts_at</code> and <code>ends_at</code>, and the application checks for overlaps
          before inserting — <em>check-then-insert</em>, the same race you met with{' '}
          <code>get_or_create</code>: two requests both run the check, both see no conflict, both
          insert, and the room is double-booked. No amount of application code fixes a race the
          database doesn&apos;t enforce. Postgres has a type for &quot;an interval of values&quot; —{' '}
          <code>tstzrange</code> (timestamps), <code>daterange</code>, <code>int4range</code>,{' '}
          <code>numrange</code> — with operators that understand interval logic:{' '}
          <code>&amp;&amp;</code> (ranges overlap), <code>@&gt;</code> (range contains a value or
          another range), <code>-|-</code> (adjacent).
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE EXTENSION IF NOT EXISTS btree_gist;  -- lets GiST index plain columns like room_id

CREATE TABLE bookings (
  id      bigserial PRIMARY KEY,
  room_id int NOT NULL,
  during  tstzrange NOT NULL,
  -- THE feature: no two rows may have the same room AND overlapping ranges
  EXCLUDE USING gist (room_id WITH =, during WITH &&)
);

INSERT INTO bookings (room_id, during) VALUES
  (1, '[2025-06-01 09:00, 2025-06-01 10:00)');   -- ok

INSERT INTO bookings (room_id, during) VALUES
  (1, '[2025-06-01 09:30, 2025-06-01 11:00)');
-- ERROR: conflicting key value violates exclusion constraint
-- The database itself refuses the double-booking — no race window exists.

SELECT * FROM bookings WHERE during @> '2025-06-01 09:15'::timestamptz;  -- who's in the room now?`}</pre>
        <p>
          An exclusion constraint is a generalized unique constraint: UNIQUE says &quot;no two rows
          equal on these columns&quot;; EXCLUDE says &quot;no two rows for which{' '}
          <em>these operators</em> all return true&quot; — here, same room (<code>=</code>) and
          overlapping time (<code>&amp;&amp;</code>). It&apos;s enforced by a GiST index,
          atomically, under concurrency — which is exactly what the application-level check can
          never be. Note the bracket convention: <code>[start, end)</code> half-open ranges mean a
          10:00–11:00 booking doesn&apos;t conflict with 11:00–12:00. <strong>The gotcha</strong>:
          the constraint rejects with an error, so your API layer must catch the violation and
          return a friendly 409 — but a caught error beats a silently corrupted calendar every time.
        </p>
      </ConceptBlock>

      <ConceptBlock title="LISTEN/NOTIFY — pub/sub without another server">
        <p>
          <strong>The problem</strong>: your app caches product data, and the cache goes stale
          whenever a row changes — including changes made by <em>another</em> service, a migration
          script, or someone in psql. Polling for changes wastes queries; running Redis pub/sub just
          for invalidation adds a moving part. Postgres has pub/sub built in: any session can{' '}
          <code>NOTIFY channel, &apos;payload&apos;</code>, and every session that ran{' '}
          <code>LISTEN channel</code> receives it. Wire it to a trigger and the database announces
          its own changes:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE OR REPLACE FUNCTION notify_product_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('product_changed', NEW.id::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER product_changed_trg
  AFTER UPDATE OR DELETE ON products
  FOR EACH ROW EXECUTE FUNCTION notify_product_change();

-- App side (any driver: psycopg, asyncpg, node-postgres):
--   LISTEN product_changed;
--   on notification -> cache.delete(f"product:{payload}")
-- Every app instance listening gets the event — no matter WHO wrote the row.`}</pre>
        <p>
          Notifications are transactional: a <code>NOTIFY</code> inside a rolled-back transaction is
          never delivered, and delivery happens only at commit — so listeners never act on data that
          didn&apos;t make it. <strong>The honest caveats</strong>: the payload is capped at 8KB
          (send an id, not the row); there is <em>no delivery guarantee</em> — if no listener is
          connected when the NOTIFY fires, the notification is simply gone, and a listener that
          reconnects has no way to replay what it missed. That makes LISTEN/NOTIFY perfect for
          &quot;nice to know&quot; signals (cache eviction, live dashboard pokes — a missed event
          means slightly stale data until the next write) and wrong for anything that must be
          processed exactly once. For a real work queue, use a jobs table with{' '}
          <code>FOR UPDATE SKIP LOCKED</code> — the pattern from{' '}
          <Link href="/learn/databases/locks-deadlocks" className="text-primary underline">
            the locks lesson
          </Link>{' '}
          — optionally with NOTIFY as the wake-up call so workers don&apos;t poll on a tight loop.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Time-series patterns — DATE_TRUNC, gap filling, cumulative sums">
        <p>
          <strong>The problem</strong>: &quot;revenue per month&quot; sounds trivial until a month
          with zero sales silently disappears from the chart, and the frontend team files a bug.
          Grouping is <code>date_trunc</code>; the missing months need a scaffold generated by{' '}
          <code>generate_series</code> and a LEFT JOIN:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`WITH months AS (
  SELECT generate_series(
    date_trunc('month', (SELECT MIN(sold_at) FROM sales)),
    date_trunc('month', (SELECT MAX(sold_at) FROM sales)),
    interval '1 month'
  ) AS month
),
monthly AS (
  SELECT date_trunc('month', sold_at) AS month, SUM(amount) AS revenue
  FROM   sales GROUP BY 1
)
SELECT m.month,
       COALESCE(mo.revenue, 0) AS revenue,               -- 0, not a missing row
       SUM(COALESCE(mo.revenue, 0))
         OVER (ORDER BY m.month) AS cumulative_revenue   -- running total over the filled series
FROM   months m
LEFT JOIN monthly mo ON mo.month = m.month
ORDER BY m.month;`}</pre>
        <p>
          The same trio — truncate, scaffold, window — covers day-over-day deltas (
          <code>LAG(orders, 1)</code>), week-over-week (<code>LAG(orders, 7)</code> over a daily
          series), and sessionization (a new session when{' '}
          <code>occurred_at - LAG(occurred_at)</code> exceeds 30 minutes, then a running{' '}
          <code>SUM</code> of the new-session flags as the session id). <strong>The gotcha</strong>:
          compute LAG-based deltas on the <em>gap-filled</em> series — on the raw series,{' '}
          <code>LAG(x, 7)</code> means &quot;7 rows back&quot;, which is only &quot;7 days
          back&quot; if no day is missing.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pivoting — FILTER is the modern crosstab">
        <p>
          <strong>The problem</strong>: rows of <code>(month, status, total)</code> need to become
          one row per month with a column per status. The modern idiom is an aggregate with a{' '}
          <code>FILTER</code> clause per output column — standard SQL, no extension, readable:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT date_trunc('month', sold_at) AS month,
       SUM(amount) FILTER (WHERE category = 'electronics') AS electronics,
       SUM(amount) FILTER (WHERE category = 'clothing')    AS clothing,
       SUM(amount) FILTER (WHERE category = 'books')       AS books,
       SUM(amount)                                         AS total
FROM   sales
GROUP BY 1 ORDER BY 1;`}</pre>
        <p>
          The older <code>crosstab()</code> function from the <code>tablefunc</code> extension does
          the same pivot from a query string, but you must declare every output column and its type
          by hand, and it breaks when a category appears or disappears. Its one real advantage —
          you&apos;ll see it in legacy reporting code — is gone the moment the column set is
          dynamic; at that point pivot in the application layer (or pandas), not in SQL.{' '}
          <code>FILTER</code> also works outside pivots:{' '}
          <code>COUNT(*) FILTER (WHERE amount &gt; 100)</code> beats{' '}
          <code>SUM(CASE WHEN ... THEN 1 ELSE 0 END)</code> everywhere.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Short mentions — FDW, inheritance, parallel query">
        <p>
          <strong>Foreign data wrappers</strong>: query another server through a local &quot;foreign
          table&quot;. <code>postgres_fdw</code> maps a remote Postgres table into your schema and
          pushes WHERE clauses and aggregates to the remote side — check{' '}
          <code>EXPLAIN VERBOSE</code> for the <code>Remote SQL</code> line to confirm pushdown,
          because a join between a local and a foreign table can silently pull the entire remote
          table over the network. Useful for cross-service reporting; not a replacement for
          replication.
        </p>
        <p>
          <strong>Table inheritance</strong> (<code>CREATE TABLE child () INHERITS (parent)</code>)
          is the legacy pre-PG10 partitioning mechanism: no automatic row routing, no inherited
          unique constraints or foreign keys. It survives only for polymorphic hierarchies where
          subtypes genuinely have different columns. For anything partition-shaped, use declarative{' '}
          <code>PARTITION BY</code> (previous lesson).
        </p>
        <p>
          <strong>Parallel query</strong>: for big scans and aggregates the planner spawns worker
          processes (<code>Gather → Parallel Seq Scan</code> in EXPLAIN), capped by{' '}
          <code>max_parallel_workers_per_gather</code> (default 2). It only kicks in when the table
          is big enough to beat the worker-startup cost — which is why your 5ms OLTP queries never
          parallelize, by design. Blockers to know: <code>FOR UPDATE</code>, data-modifying CTEs,
          and any function not marked <code>PARALLEL SAFE</code> (the default for user functions is
          unsafe — one such function in the query disables parallelism entirely).
        </p>
      </ConceptBlock>

      <ConceptBlock title="The extension ecosystem — Postgres as a platform">
        <p>
          Everything so far ships in core Postgres. The larger story is that Postgres is a{' '}
          <strong>platform</strong>: <code>CREATE EXTENSION</code> bolts on whole subsystems, and
          the reflex of reaching for a specialized database — Elasticsearch for search, Pinecone for
          vectors, a geo service for maps — is often a second system you don&apos;t need. The ones
          worth knowing by name: <code>pg_trgm</code> (trigram fuzzy search and indexed{' '}
          <code>ILIKE &apos;%term%&apos;</code> — you met it in the FTS section),{' '}
          <code>pg_stat_statements</code> (aggregates timing per normalized query — the first thing
          to check when &quot;the database is slow&quot;, covered in{' '}
          <Link href="/learn/databases/query-performance" className="text-primary underline">
            the query performance lesson
          </Link>
          ), <code>uuid-ossp</code>/<code>pgcrypto</code> (UUID generation and hashing/encryption in
          SQL — though PG13+ has <code>gen_random_uuid()</code> built in), and{' '}
          <strong>PostGIS</strong>, the geospatial extension so complete that it, not any dedicated
          geo database, is the industry standard for &quot;find every store within 5km&quot;.
        </p>
        <p>
          The one reshaping architectures right now is <strong>pgvector</strong>: store embeddings
          next to your relational data and do similarity search with an operator —
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`CREATE EXTENSION vector;
ALTER TABLE documents ADD COLUMN embedding vector(1536);   -- one embedding per row
SELECT id, title FROM documents ORDER BY embedding <-> $query_embedding LIMIT 10;`}</pre>
        <p>
          <code>&lt;-&gt;</code> is nearest-neighbor distance; an HNSW index makes it fast at
          millions of rows. That&apos;s semantic search / RAG for an AI feature with zero new
          infrastructure — and because the embeddings live <em>in</em> your database, the similarity
          search composes with ordinary WHERE clauses (&quot;nearest documents{' '}
          <em>that this user can access</em>&quot;), which a separate vector store makes painful.
          The decision rule: exhaust <code>CREATE EXTENSION</code> before you add a database.
          Full-text search, fuzzy matching, vectors, geospatial, time-series (TimescaleDB) — for
          most applications at most scales, Postgres with the right extension is the boring, correct
          answer, and one system to back up, secure, and keep consistent instead of three.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'JSONB for variable, document-shaped data with a GIN index for @> containment — but fields you constantly filter or join on belong in real typed columns.',
          "Full-text search = generated tsvector column + GIN + websearch_to_tsquery + ts_rank. LIKE '%x%' can't use a B-tree index and doesn't understand words; pg_trgm covers the fuzzy/substring cases.",
          'Window functions aggregate without collapsing rows: ROW_NUMBER (unique), RANK (gaps on ties), DENSE_RANK (no gaps), LAG for period-over-period, frame clauses (ROWS BETWEEN) for running totals and moving averages, NTILE for quartiles.',
          'PG12+ inlines single-use CTEs (add MATERIALIZED / NOT MATERIALIZED to override); recursive CTEs walk hierarchies with anchor UNION ALL member; LATERAL runs a per-row subquery with LIMIT — the top-N-per-group tool.',
          'Materialized views trade freshness for speed; REFRESH ... CONCURRENTLY needs a unique index but keeps readers unblocked — plain REFRESH locks them all out.',
          'generate_series + LEFT JOIN fills time-series gaps before you LAG over them; FILTER-clause aggregates are the modern pivot; generated STORED columns keep derived values computed, indexed and honest.',
        ]}
      />

      <PracticeLab
        title="Advanced PostgreSQL"
        intro="One schema powers all exercises. Load it into a scratch database (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres), then work through — each exercise is a pattern you will ship in a real reporting endpoint."
        exercises={[
          {
            prompt:
              'Monthly revenue with month-over-month percentage change, using LAG. Months with no previous month should show NULL, and a zero-revenue previous month must not divide by zero.',
            setup:
              "CREATE TABLE sales (\n  id bigserial PRIMARY KEY,\n  product text NOT NULL,\n  category text NOT NULL,\n  customer_id int NOT NULL,\n  amount numeric NOT NULL,\n  attrs jsonb NOT NULL DEFAULT '{}',\n  sold_at date NOT NULL\n);\nINSERT INTO sales (product, category, customer_id, amount, attrs, sold_at) VALUES\n ('Laptop','electronics',1,1200,'{\"brand\":\"Dell\",\"ram\":32}','2025-01-10'),\n ('Mouse','electronics',2,25,'{\"brand\":\"Logitech\",\"wireless\":true}','2025-01-15'),\n ('Monitor','electronics',1,400,'{\"brand\":\"LG\",\"size\":27}','2025-02-05'),\n ('T-Shirt','clothing',3,20,'{\"size\":\"M\"}','2025-02-20'),\n ('Keyboard','electronics',2,90,'{\"brand\":\"Logitech\"}','2025-03-02'),\n ('Jeans','clothing',1,60,'{\"size\":\"32\"}','2025-03-18'),\n ('Novel','books',3,15,'{\"author\":\"Le Guin\"}','2025-05-01'),\n ('Headset','electronics',3,150,'{\"brand\":\"Sony\",\"wireless\":true}','2025-05-22');",
            hint: 'Aggregate to monthly first in a CTE, then LAG(revenue) OVER (ORDER BY month). Guard the division with NULLIF.',
            solution:
              "WITH monthly AS (\n  SELECT date_trunc('month', sold_at) AS month, SUM(amount) AS revenue\n  FROM   sales GROUP BY 1\n)\nSELECT month, revenue,\n       LAG(revenue) OVER (ORDER BY month) AS prev_revenue,\n       ROUND(100.0 * (revenue - LAG(revenue) OVER (ORDER BY month))\n             / NULLIF(LAG(revenue) OVER (ORDER BY month), 0), 1) AS mom_pct\nFROM monthly ORDER BY month;",
            explanation:
              'Aggregate first, window second: LAG over the monthly CTE reaches one row back per output row. NULLIF turns a zero denominator into NULL instead of an error, and the first month naturally gets NULL because LAG has nothing to reach. Note April is simply missing — exercise 6 fixes that.',
          },
          {
            prompt:
              'For each month: revenue, cumulative revenue to date, and the 3-month moving average. Use frame clauses.',
            setup: '-- same sales table',
            hint: 'SUM(...) OVER (ORDER BY month) gives the running total via the default frame. The moving average needs an explicit ROWS BETWEEN 2 PRECEDING AND CURRENT ROW.',
            solution:
              "WITH monthly AS (\n  SELECT date_trunc('month', sold_at) AS month, SUM(amount) AS revenue\n  FROM   sales GROUP BY 1\n)\nSELECT month, revenue,\n       SUM(revenue) OVER (ORDER BY month) AS cumulative,\n       ROUND(AVG(revenue) OVER (ORDER BY month\n             ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS moving_avg_3m\nFROM monthly ORDER BY month;",
            explanation:
              'The bare ORDER BY gives the default frame (everything up to the current row) — exactly a running total. The moving average must narrow the frame to the last 3 rows with ROWS BETWEEN. First and second months average over fewer rows — decide explicitly whether that is acceptable for your report or whether those rows should be NULLed.',
          },
          {
            prompt:
              'Top-2 products per category by total revenue — twice. Once with a window function, once with LATERAL. Compare the shapes.',
            setup: '-- same sales table',
            hint: 'Window version: ROW_NUMBER() OVER (PARTITION BY category ORDER BY SUM(amount) DESC) inside a subquery, filter rn <= 2 outside. LATERAL version: SELECT DISTINCT category, then a LATERAL subquery with LIMIT 2.',
            solution:
              '-- window version\nSELECT category, product, revenue FROM (\n  SELECT category, product, SUM(amount) AS revenue,\n         ROW_NUMBER() OVER (PARTITION BY category\n                            ORDER BY SUM(amount) DESC) AS rn\n  FROM sales GROUP BY category, product\n) t WHERE rn <= 2;\n\n-- LATERAL version\nSELECT c.category, top.product, top.revenue\nFROM  (SELECT DISTINCT category FROM sales) c\nCROSS JOIN LATERAL (\n  SELECT product, SUM(amount) AS revenue\n  FROM   sales s\n  WHERE  s.category = c.category\n  GROUP BY product\n  ORDER BY revenue DESC\n  LIMIT 2\n) AS top;',
            explanation:
              'Same answer, different execution: the window version ranks every product then discards most rows — one pass, good for full reports. The LATERAL version runs a small LIMIT 2 query per category — with a supporting index it can stop early per group, which wins when there are few groups over huge detail tables. Window functions cannot appear in WHERE, hence the subquery wrapper.',
          },
          {
            prompt:
              'Segment customers into spending quartiles with NTILE(4), labeling quartile 4 as "top spender".',
            setup: '-- same sales table',
            hint: 'Aggregate per customer first, then NTILE(4) OVER (ORDER BY total_spent). CASE on the NTILE value for the label.',
            solution:
              "SELECT customer_id, total_spent,\n       NTILE(4) OVER (ORDER BY total_spent) AS quartile,\n       CASE NTILE(4) OVER (ORDER BY total_spent)\n         WHEN 4 THEN 'top spender' ELSE 'regular'\n       END AS segment\nFROM (\n  SELECT customer_id, SUM(amount) AS total_spent\n  FROM sales GROUP BY customer_id\n) t\nORDER BY total_spent DESC;",
            explanation:
              'NTILE(n) deals rows into n buckets as evenly as possible — with ORDER BY total_spent ascending, bucket 4 is the highest spenders. This is the core of RFM segmentation: NTILE(5) over recency, frequency and monetary gives each customer three 1–5 scores in one query.',
          },
          {
            prompt:
              'The monthly revenue report from exercise 1 silently skips April (no sales). Produce a row for every month between the first and last sale, with 0 for empty months.',
            setup: '-- same sales table',
            hint: "generate_series(min_month, max_month, interval '1 month') as the scaffold, LEFT JOIN the monthly aggregate onto it, COALESCE the revenue.",
            solution:
              "WITH months AS (\n  SELECT generate_series(\n    date_trunc('month', (SELECT MIN(sold_at) FROM sales)),\n    date_trunc('month', (SELECT MAX(sold_at) FROM sales)),\n    interval '1 month') AS month\n),\nmonthly AS (\n  SELECT date_trunc('month', sold_at) AS month, SUM(amount) AS revenue\n  FROM sales GROUP BY 1\n)\nSELECT m.month, COALESCE(mo.revenue, 0) AS revenue\nFROM   months m\nLEFT JOIN monthly mo ON mo.month = m.month\nORDER BY m.month;",
            explanation:
              'GROUP BY can only produce rows for data that exists; the scaffold provides the complete calendar and the LEFT JOIN preserves it. April 2025 now appears with 0. Any LAG- or moving-average-based metric should be computed on this filled series, otherwise "one row back" is not "one month back".',
          },
          {
            prompt:
              'Find all wireless products with a JSONB containment query, then create the index that serves it and verify with EXPLAIN.',
            setup: '-- same sales table (attrs jsonb)',
            hint: 'Containment: attrs @> \'{"wireless": true}\'. The index is GIN; jsonb_path_ops is the compact variant if @> is all you need. Tiny tables seq-scan regardless — SET enable_seqscan = off to see the index chosen.',
            solution:
              'SELECT product, attrs\nFROM   sales\nWHERE  attrs @> \'{"wireless": true}\';\n\nCREATE INDEX sales_attrs_gin ON sales USING GIN (attrs jsonb_path_ops);\n\nSET enable_seqscan = off;  -- force it on a tiny table, just to observe\nEXPLAIN SELECT product FROM sales WHERE attrs @> \'{"wireless": true}\';\n-- Bitmap Index Scan on sales_attrs_gin',
            explanation:
              'One GIN index accelerates containment on any key — no need to predict which attributes you will query. jsonb_path_ops indexes only value paths, so it is smaller and faster but supports only @>; the default operator class also serves ? key-existence. Note ->> extraction with = does NOT use a GIN index — that pattern needs a B-tree expression index or, better, a real column.',
          },
          {
            prompt:
              'Build full-text search over a small articles table: generated tsvector column, GIN index, then a ranked query for the words "index performance" using websearch_to_tsquery.',
            setup:
              "CREATE TABLE articles (id bigserial PRIMARY KEY, title text, body text);\nINSERT INTO articles (title, body) VALUES\n ('Indexing Deep Dive', 'B-tree and GIN indexes drive query performance in PostgreSQL.'),\n ('Vacuum Internals', 'Autovacuum reclaims dead tuples and keeps tables healthy.'),\n ('Query Performance', 'The planner picks indexes based on statistics and cost.');",
            hint: "ADD COLUMN ... tsvector GENERATED ALWAYS AS (to_tsvector('english', ...)) STORED, then GIN on it. Match with @@ and order by ts_rank.",
            solution:
              "ALTER TABLE articles ADD COLUMN search_vector tsvector\n  GENERATED ALWAYS AS (\n    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||\n    setweight(to_tsvector('english', coalesce(body,  '')), 'B')\n  ) STORED;\nCREATE INDEX articles_fts ON articles USING GIN (search_vector);\n\nSELECT id, title, ts_rank(search_vector, q) AS rank\nFROM   articles, websearch_to_tsquery('english', 'index performance') AS q\nWHERE  search_vector @@ q\nORDER BY rank DESC;",
            explanation:
              'The generated column keeps the tsvector current on every write with no trigger code; the GIN index makes @@ a lexeme lookup instead of a scan. Stemming means "index" matches "indexes" and "indexing" — articles 1 and 3 both match, and the title weight (A) pushes "Query Performance" and "Indexing Deep Dive" appropriately. websearch_to_tsquery never throws on weird user input, unlike to_tsquery.',
          },
          {
            prompt:
              'Walk an employees(manager_id) tree with a recursive CTE: every employee with their depth and the path from the CEO, protected against cycles.',
            setup:
              "CREATE TABLE employees (\n  id int PRIMARY KEY, name text, manager_id int REFERENCES employees(id));\nINSERT INTO employees VALUES\n (1,'CEO',NULL),(2,'CTO',1),(3,'CFO',1),\n (4,'Dev Lead',2),(5,'Engineer',4),(6,'Engineer',4),(7,'Accountant',3);",
            hint: 'Anchor: WHERE manager_id IS NULL. Recursive member joins employees to the CTE on manager_id. Carry an ARRAY[id] path and guard with NOT e.id = ANY(path).',
            solution:
              "WITH RECURSIVE org AS (\n  SELECT id, name, manager_id, 0 AS depth,\n         name::text AS path, ARRAY[id] AS visited\n  FROM   employees WHERE manager_id IS NULL\n  UNION ALL\n  SELECT e.id, e.name, e.manager_id, org.depth + 1,\n         org.path || ' > ' || e.name, org.visited || e.id\n  FROM   employees e\n  JOIN   org ON org.id = e.manager_id\n  WHERE  NOT e.id = ANY(org.visited)   -- cycle guard\n)\nSELECT id, name, depth, path FROM org ORDER BY path;",
            explanation:
              'Each iteration finds the direct reports of the previous level; recursion stops when a level has no children. The visited array makes a corrupt cycle (A manages B manages A) terminate instead of looping forever — on PG14+ the built-in CYCLE clause does this declaratively. Start the anchor at any id to answer "everyone under this manager" for permission checks and rollup reports.',
          },
          {
            prompt:
              'Make double-booking a meeting room impossible at the database level: build a bookings table with a tstzrange column and an exclusion constraint, insert a booking, then prove a conflicting insert fails while an adjacent one succeeds.',
            setup: 'CREATE EXTENSION IF NOT EXISTS btree_gist;',
            hint: 'EXCLUDE USING gist (room_id WITH =, during WITH &&). Use half-open ranges [start, end) so back-to-back bookings do not conflict.',
            solution:
              "CREATE TABLE bookings (\n  id      bigserial PRIMARY KEY,\n  room_id int NOT NULL,\n  during  tstzrange NOT NULL,\n  EXCLUDE USING gist (room_id WITH =, during WITH &&)\n);\n\nINSERT INTO bookings (room_id, during) VALUES\n  (1, '[2025-06-01 09:00, 2025-06-01 10:00)');           -- ok\n\nINSERT INTO bookings (room_id, during) VALUES\n  (1, '[2025-06-01 09:30, 2025-06-01 10:30)');           -- ERROR: exclusion constraint\n\nINSERT INTO bookings (room_id, during) VALUES\n  (1, '[2025-06-01 10:00, 2025-06-01 11:00)');           -- ok: [,) means 10:00 end ≠ 10:00 start\n\nINSERT INTO bookings (room_id, during) VALUES\n  (2, '[2025-06-01 09:30, 2025-06-01 10:30)');           -- ok: different room",
            explanation:
              'The constraint says: no two rows where room_id is equal AND the ranges overlap — a generalized unique constraint enforced by a GiST index, atomically, under any concurrency. An application-level "check for overlaps, then insert" has a race window between the check and the insert that two simultaneous requests will eventually hit; the exclusion constraint has none, because the conflict test and the insert are one operation inside the database. btree_gist is needed so plain int columns like room_id can participate in the GiST index.',
          },
          {
            prompt:
              'Wire up cache invalidation with LISTEN/NOTIFY: a trigger that announces every product price change on a channel, then verify delivery with a second psql session. State what happens to the notification if no session is listening.',
            setup:
              "CREATE TABLE products_cache_demo (id bigserial PRIMARY KEY, name text, price numeric);\nINSERT INTO products_cache_demo (name, price) VALUES ('Laptop', 1200);",
            hint: "pg_notify('channel', payload) inside an AFTER UPDATE trigger function. In session 2 run LISTEN price_changed; then update in session 1. In psql, notifications print after the next command (or use \\watch).",
            solution:
              'CREATE OR REPLACE FUNCTION notify_price_change() RETURNS trigger AS $$\nBEGIN\n  PERFORM pg_notify(\'price_changed\', NEW.id::text);\n  RETURN NEW;\nEND;\n$$ LANGUAGE plpgsql;\n\nCREATE TRIGGER price_changed_trg\n  AFTER UPDATE OF price ON products_cache_demo\n  FOR EACH ROW EXECUTE FUNCTION notify_price_change();\n\n-- session 2:\nLISTEN price_changed;\n\n-- session 1:\nUPDATE products_cache_demo SET price = 999 WHERE id = 1;\n\n-- session 2 (after its next command):\n-- Asynchronous notification "price_changed" with payload "1" received ...',
            explanation:
              'The trigger makes the database announce its own writes, so the cache gets evicted no matter which service, script, or human changed the row. Delivery is at-commit (a rolled-back UPDATE notifies nobody) — but there is no queue behind it: if session 2 was not listening at commit time, the notification is gone forever, and a reconnecting listener cannot replay missed events. Acceptable for cache invalidation (worst case: stale until the next write); unacceptable for jobs that must run exactly once — that is a SKIP LOCKED queue table’s job.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A leaderboard spec says: "tied scores share a rank, and the rank sequence must have no gaps — two players tied at 1st means the next player is 2nd." Which function?',
            options: [
              'ROW_NUMBER() — it always produces a clean 1, 2, 3 sequence',
              'RANK() — ties share a rank',
              'DENSE_RANK() — ties share a rank and the following rank does not skip',
            ],
            answer: 2,
            explanation:
              'DENSE_RANK produces 1, 1, 2 for a two-way tie at first. RANK produces 1, 1, 3 (Olympic-style gap), and ROW_NUMBER breaks the tie arbitrarily into 1, 2 — which is unfair on a leaderboard but exactly what you want for top-N-per-group where you need a guaranteed row count.',
          },
          {
            question:
              'Your API filters events with WHERE payload @> \'{"type": "purchase"}\' and it\'s doing a sequential scan over 40M rows. What index fixes it?',
            options: [
              "A B-tree on payload — it's the default index type",
              'A GIN index on payload (jsonb_path_ops is the compact option) — GIN is what serves @> containment',
              "A B-tree expression index on (payload ->> 'type')",
            ],
            answer: 1,
            explanation:
              "Containment (@>) is served by GIN, which indexes the keys and values inside the document; B-tree cannot index into JSONB structure at all. The expression B-tree in option 3 would serve the different query payload ->> 'type' = 'purchase' — a fine pattern for one known hot field, but it does not help the @> operator, and only GIN generalizes to arbitrary keys.",
          },
          {
            question:
              "Product search uses WHERE title ILIKE '%wireless mouse%'. It's slow and misses \"wireless mice\". What's the right replacement?",
            options: [
              'Add a B-tree index on title — ILIKE will use it',
              'Full-text search: a generated tsvector column with a GIN index, queried via @@ websearch_to_tsquery — stemming matches word variants and the index kills the scan',
              'Rewrite as two separate LIKE clauses joined with AND',
            ],
            answer: 1,
            explanation:
              "A B-tree can only serve prefix patterns ('wireless%') — a leading % forces a full scan, and no LIKE variant understands that mice is the plural of mouse. FTS stems both to the same lexeme and the GIN index turns matching into a lookup. (For typo-tolerant or substring matching on short strings, pg_trgm is the complementary tool.)",
          },
          {
            question:
              'A cron job runs REFRESH MATERIALIZED VIEW dashboard_stats every 10 minutes. During each refresh, dashboard requests hang for ~40 seconds. What is the fix?',
            options: [
              'Create a unique index on the view and use REFRESH MATERIALIZED VIEW CONCURRENTLY — readers keep hitting the old data while the diff is applied',
              'Run the refresh inside a transaction so readers see a snapshot',
              'Increase the refresh interval to reduce how often reads block',
            ],
            answer: 0,
            explanation:
              'Plain REFRESH takes an ACCESS EXCLUSIVE lock — every SELECT queues behind it. CONCURRENTLY computes the new result side by side and applies a diff without blocking readers; the cost is the required unique index and a slower refresh. Option 2 changes nothing (the lock is the problem, not visibility) and option 3 just makes the outage less frequent.',
          },
          {
            question:
              'A teammate writes SELECT customer_id, amount, SUM(amount) FROM orders GROUP BY customer_id and gets an error, because they want each order row PLUS the customer total on it. What do you tell them?',
            options: [
              'Add amount to the GROUP BY — then the query is valid',
              'GROUP BY collapses each group to one row, so per-row detail is gone; use a window — SUM(amount) OVER (PARTITION BY customer_id) — to keep every row and attach the group total',
              'Run two queries and merge them in application code',
            ],
            answer: 1,
            explanation:
              'This is the core GROUP BY vs PARTITION BY distinction: GROUP BY produces one row per group; a window function computes over the same group but preserves every input row. Adding amount to GROUP BY (option 1) parses but silently changes the meaning — it groups by (customer, amount) pairs. The self-join/two-query workaround is what windows were invented to replace.',
          },
          {
            question:
              "LAST_VALUE(price) OVER (PARTITION BY product ORDER BY day) keeps returning the current row's price instead of the latest price. Why?",
            options: [
              'LAST_VALUE requires DESC ordering to find the last row',
              'The default frame with ORDER BY ends at the current row, so the "last value" of the frame IS the current row — add ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING',
              'LAST_VALUE ignores the PARTITION BY clause unless a frame is given',
            ],
            answer: 1,
            explanation:
              'With ORDER BY and no explicit frame, the frame is RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW — perfect for running totals, useless for LAST_VALUE. Extending the frame to UNBOUNDED FOLLOWING lets it see the whole partition. (FIRST_VALUE dodges the bug by accident, which is why the mistake survives code review.)',
          },
          {
            question:
              "On PostgreSQL 11, a query wraps a huge table in a CTE and then filters: WITH t AS (SELECT * FROM events) SELECT * FROM t WHERE user_id = 42. It's far slower than querying the table directly. Why, and what changed in PG12?",
            options: [
              'CTEs disable indexes on the underlying table permanently',
              'Pre-PG12 every CTE is materialized — an optimization fence, so the whole table is computed before the filter applies; PG12+ inlines single-reference CTEs (and NOT MATERIALIZED forces it) so the predicate pushes into the scan',
              'The CTE runs in a separate worker process, adding transfer overhead',
            ],
            answer: 1,
            explanation:
              'Pre-PG12, CTE = fence: the planner executed it fully, then filtered the materialized result — no predicate pushdown, no index use for the outer WHERE. PG12 made inlining the default for side-effect-free, singly-referenced CTEs, with MATERIALIZED / NOT MATERIALIZED as explicit overrides. This is why old "CTEs are slow in Postgres" advice no longer applies wholesale.',
          },
          {
            question:
              'You need each of 50 customers with their 3 most recent orders from a 100M-row orders table with an index on (customer_id, created_at DESC). The window-function version ranks all 100M rows. What is the better shape?',
            options: [
              'LEFT JOIN LATERAL (SELECT ... WHERE o.customer_id = c.id ORDER BY created_at DESC LIMIT 3) ON TRUE — 50 tiny index-backed lookups that each stop after 3 rows',
              'GROUP BY customer_id with MAX(created_at) called three times',
              'Fetch all orders for the 50 customers and slice the top 3 in application code',
            ],
            answer: 0,
            explanation:
              'LATERAL runs the inner query once per outer row, and with the (customer_id, created_at DESC) index each run reads exactly 3 index entries — about 150 rows touched instead of ranking 100M. GROUP BY with MAX cannot return whole rows, let alone three of them. Option 3 works but hauls potentially thousands of rows per customer over the wire to throw most away.',
          },
          {
            question:
              'A booking API checks "SELECT ... WHERE room overlaps" and inserts only if no conflict exists. Under load, two users occasionally book the same room for the same hour. Where does the real fix belong?',
            options: [
              'Wrap the check and the insert in a transaction — the transaction makes them atomic',
              'An EXCLUDE USING gist (room_id WITH =, during WITH &&) exclusion constraint on a tstzrange column — the database refuses the overlapping insert, closing the race no application code can close',
              'Add a Redis lock around the booking endpoint so only one request checks at a time',
            ],
            answer: 1,
            explanation:
              'Check-then-insert races even inside a transaction: under READ COMMITTED both transactions run the check, see no conflict, and both insert — a plain transaction does not serialize them. A distributed lock adds a moving part and still fails if anything writes to the table without the lock. The exclusion constraint makes the overlap test part of the insert itself, enforced by the GiST index atomically — a double-booking becomes as impossible as a duplicate primary key.',
          },
          {
            question:
              'A team uses LISTEN/NOTIFY as their background-job queue: the API NOTIFYs "new_job" with the payload, workers LISTEN and process. Jobs go missing whenever workers restart or deploy. Why, and what is the right design?',
            options: [
              'The payload exceeded 8KB and was truncated — compress the job data',
              'Notifications are fire-and-forget: with no listener connected at commit time the event is dropped and can never be replayed — put jobs in a table consumed with FOR UPDATE SKIP LOCKED, and keep NOTIFY only as a wake-up signal',
              'The workers need to re-run LISTEN inside a transaction to receive missed events',
            ],
            answer: 1,
            explanation:
              'LISTEN/NOTIFY has no persistence and no delivery guarantee — it is a doorbell, not a mailbox. Anything sent while a worker is disconnected (restart, deploy, network blip) is gone, and reconnecting cannot replay history. Durable work belongs in a jobs table: rows survive restarts, SKIP LOCKED lets many workers claim jobs without blocking each other, and a NOTIFY on insert is a fine optimization so idle workers wake instantly instead of polling — but the table is the source of truth, not the notification.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
