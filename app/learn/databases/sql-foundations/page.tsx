import { Activity, Hash, Layers, Trophy } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'SQL Foundations',
  description:
    'SELECT anatomy, joins, aggregation, NULL logic, subqueries, CTEs and Postgres power tools — the queries behind every backend endpoint.',
};

export default function SqlFoundationsPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 01"
        title="SQL Foundations"
        intro="Every API endpoint you'll ever write ends in a query. ORMs generate SQL for you until the day they generate the wrong SQL — and then the only way out is reading and writing it yourself. This lesson builds the mental model: how a SELECT actually executes, where NULL will lie to you, and the handful of query shapes that cover 90% of real backend work."
      />

      <ConceptBlock title="The anatomy of SELECT — written order vs. execution order">
        <p>
          You write a query top-to-bottom, but the database executes it in a completely different
          order. This single fact explains half the &quot;why doesn&apos;t this work&quot; moments
          in SQL:
        </p>
        <CodeBlock
          code={`-- Written order:          -- Logical execution order:
SELECT category, AVG(price)   -- 5. pick & compute columns
FROM products                 -- 1. get the table
JOIN ...                      -- 2. combine rows
WHERE price > 10              -- 3. filter individual rows
GROUP BY category             -- 4. collapse into groups
HAVING AVG(price) > 100       -- 4b. filter the groups
ORDER BY 2 DESC               -- 6. sort the result
LIMIT 5;                      -- 7. cut it off`}
          language="sql"
          className="mt-3"
        />
        <p>
          Consequences you&apos;ll hit immediately: a column alias defined in SELECT (step 5){' '}
          <strong>does not exist yet</strong> in WHERE (step 3) — <code>WHERE total &gt; 100</code>{' '}
          fails with &quot;column does not exist&quot; even though <code>total</code> is right there
          in your SELECT. It <em>does</em> work in ORDER BY, because sorting happens after
          projection. And WHERE can never see an aggregate, because aggregates don&apos;t exist
          until GROUP BY runs — that&apos;s the entire reason HAVING exists.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Filtering, sorting, limiting — the workhorse trio">
        <p>
          <strong>WHERE</strong> filters row by row. Beyond <code>=</code> and comparisons you get{' '}
          <code>IN (...)</code> (cleaner and often faster than chained ORs),{' '}
          <code>BETWEEN a AND b</code> (inclusive on both ends — a classic off-by-one source with
          timestamps), <code>LIKE &apos;j%&apos;</code> for pattern matching, and Postgres&apos;s{' '}
          <code>ILIKE</code> for case-insensitive matching. One production note: a leading wildcard
          (<code>LIKE &apos;%gmail.com&apos;</code>) can never use a normal index — the database has
          to scan everything.
        </p>
        <p>
          <strong>ORDER BY</strong> sorts — multiple keys allowed (
          <code>ORDER BY category ASC, price DESC</code>), and without it row order is{' '}
          <strong>undefined</strong>. A query that &quot;always came back sorted&quot; in dev will
          reorder itself in production the day the planner picks a different plan.{' '}
          <strong>LIMIT / OFFSET</strong> gives you pagination: <code>LIMIT 10 OFFSET 20</code> is
          page 3. But know the trap early: OFFSET still reads and throws away every skipped row, so{' '}
          <code>OFFSET 100000</code> is brutally slow. The fix (keyset pagination —{' '}
          <code>WHERE (created_at, id) &lt; (last_seen...)</code>) gets its own treatment in the
          performance lesson.
        </p>
        <p>
          <strong>DISTINCT</strong> removes duplicate rows from the result — useful, but often a
          smell: if you need DISTINCT to fix a query, a join is usually multiplying your rows and
          you&apos;re treating the symptom.
        </p>
      </ConceptBlock>

      <ConceptBlock title="NULL — the value that isn't, and the logic it breaks">
        <p>
          NULL means <em>unknown</em>, not zero and not empty string. SQL therefore runs on{' '}
          <strong>three-valued logic</strong>: comparisons involving NULL evaluate to{' '}
          <code>UNKNOWN</code>, and WHERE only keeps rows where the condition is <code>TRUE</code>.
          So <code>WHERE email = NULL</code> returns <strong>zero rows, always</strong> — and so
          does <code>WHERE email != NULL</code>. Neither is an error; both are silently wrong. The
          correct forms are <code>IS NULL</code> and <code>IS NOT NULL</code>.
        </p>
        <p>
          The subtler version: <code>WHERE status != &apos;cancelled&apos;</code>{' '}
          <strong>excludes rows where status is NULL</strong>, because{' '}
          <code>NULL != &apos;cancelled&apos;</code> is UNKNOWN, not TRUE. If NULL should count as
          &quot;not cancelled&quot;, you need{' '}
          <code>status IS DISTINCT FROM &apos;cancelled&apos;</code> — Postgres&apos;s NULL-safe
          comparison that treats NULL as an ordinary value. Every &quot;the report is missing
          rows&quot; bug you&apos;ll debug in your first year is one of these two patterns.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Joins — combining tables without lying to yourself">
        <p>
          A join matches rows from two tables on a condition, almost always <code>fk = pk</code>.
          The join type decides what happens to rows that <em>don&apos;t</em> match — and that
          decision is where correctness lives:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Join types — what survives, and when to reach for each"
        columns={['Join', 'What you get', 'Reach for it when']}
        rows={[
          [
            'INNER JOIN',
            'Only rows with a match on both sides',
            'Both records must exist — e.g. order lines with their product',
          ],
          [
            'LEFT JOIN',
            'Every left row; right columns become NULL when unmatched',
            '"All customers, with their orders if any" — counts that must include zeros',
          ],
          [
            'RIGHT JOIN',
            'Mirror of LEFT — every right row survives',
            'Almost never; swap the table order and write LEFT JOIN instead',
          ],
          [
            'FULL OUTER JOIN',
            'Every row from both sides, NULLs where unmatched',
            'Reconciliation — comparing two datasets to find orphans on either side',
          ],
          [
            'CROSS JOIN',
            'Every combination (Cartesian product)',
            'Deliberately generating combinations — e.g. every city × every date',
          ],
          [
            'Self-join',
            'A table joined to itself under two aliases',
            'Rows relating to rows in the same table — employee → manager, this-day vs. previous-day',
          ],
        ]}
      />

      <ConceptBlock title="Two join patterns you'll use weekly">
        <p>
          <strong>The anti-join</strong> — &quot;which customers have <em>never</em> ordered?&quot;
          — is a LEFT JOIN where you keep only the failures:
        </p>
        <CodeBlock
          code={`SELECT c.*
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;   -- unmatched left rows have NULL right columns`}
          language="sql"
          className="mt-3"
        />
        <p>
          <strong>The LEFT-JOIN-that-silently-became-INNER trap</strong>: put a filter on the right
          table in WHERE and you destroy the LEFT JOIN, because unmatched rows have{' '}
          <code>o.total = NULL</code> and <code>NULL &gt; 100</code> is UNKNOWN — filtered out.
          Customers with zero orders vanish from your &quot;all customers&quot; report. The fix is
          moving the condition into the join itself:
        </p>
        <CodeBlock
          code={`-- broken: drops customers with no orders at all
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.total > 100

-- correct: filter is part of the match condition
LEFT JOIN orders o ON o.customer_id = c.id AND o.total > 100`}
          language="sql"
          className="mt-3"
        />
        <p>
          Also know that one order with three line items joins into <strong>three rows</strong> —
          joins multiply. Sum an order total after joining its items and you&apos;ll triple-count
          unless you aggregate at the right level first.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Aggregation — GROUP BY, HAVING, and the COUNT() family">
        <p>
          <code>GROUP BY</code> collapses rows into one row per group; aggregate functions (
          <code>COUNT</code>, <code>SUM</code>, <code>AVG</code>, <code>MIN</code>, <code>MAX</code>
          ) summarize each group. Rule: every column in SELECT must be either inside an aggregate or
          listed in GROUP BY — Postgres enforces this and the error is your friend.
        </p>
        <p>
          <strong>WHERE vs. HAVING</strong> falls straight out of the execution order: WHERE filters{' '}
          <em>rows before</em> grouping, HAVING filters <em>groups after</em>. &quot;Categories
          where the average price of in-stock products exceeds 100&quot; needs both:{' '}
          <code>WHERE stock &gt; 0 ... HAVING AVG(price) &gt; 100</code>. Putting a row filter in
          HAVING works but forces the database to group rows you were going to throw away.
        </p>
        <p>
          The COUNT family is where NULL strikes again: <code>COUNT(*)</code> counts{' '}
          <strong>rows</strong>, <code>COUNT(col)</code> counts rows where <code>col</code>{' '}
          <strong>is not NULL</strong>, and <code>COUNT(DISTINCT col)</code> counts unique non-NULL
          values. <code>AVG</code> and <code>SUM</code> also skip NULLs — so{' '}
          <code>AVG(rating)</code> averages only the products that <em>have</em> a rating, which may
          be exactly right or a silent lie depending on the question. And <code>SUM</code> over zero
          rows returns NULL, not 0 — wrap it: <code>COALESCE(SUM(amount), 0)</code>. One handy
          corollary: <code>COUNT(o.id)</code> after a LEFT JOIN correctly returns 0 for customers
          with no orders, while <code>COUNT(*)</code> would return 1 — it counts the row of NULLs.
        </p>
      </ConceptBlock>

      <ConceptBlock title="CASE — if/else inside a query">
        <p>
          <code>CASE WHEN ... THEN ... ELSE ... END</code> is an expression, so it goes anywhere a
          value goes: SELECT, WHERE, ORDER BY, inside aggregates, in an UPDATE&apos;s SET. Labeling
          is the obvious use (<code>CASE WHEN price &lt; 50 THEN &apos;Budget&apos; ...</code>). The
          pattern worth memorizing is <strong>conditional aggregation</strong> — one pass over the
          table, many counters, instead of five separate queries:
        </p>
        <CodeBlock
          code={`SELECT
  category,
  COUNT(*)                                    AS total,
  COUNT(CASE WHEN price < 100 THEN 1 END)     AS budget,
  COUNT(CASE WHEN price >= 100 THEN 1 END)    AS premium
FROM products
GROUP BY category;
-- works because CASE without ELSE yields NULL,
-- and COUNT(col) skips NULLs — the gotcha, used as a tool`}
          language="sql"
          className="mt-3"
        />
        <p>
          This is how you build a pivot-style dashboard query, and it&apos;s the first time
          NULL-skipping behavior works <em>for</em> you instead of against you.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Subqueries — scalar, IN, EXISTS, correlated">
        <p>
          A subquery is a query used as a value. Four shapes cover everything.{' '}
          <strong>Scalar</strong>: returns one value —{' '}
          <code>WHERE price &gt; (SELECT AVG(price) FROM products)</code>. <strong>IN</strong>:
          membership against a returned column. <strong>EXISTS</strong>: &quot;does at least one
          matching row exist?&quot; — it stops at the first hit, making it the right tool for
          existence checks (never <code>COUNT(*) &gt; 0</code>, which counts everything just to
          compare with zero). <strong>Correlated</strong>: the inner query references the outer row
          (<code>WHERE o.customer_id = c.id</code>), so conceptually it re-runs per row — fine when
          the planner can optimize it, a performance trap in a SELECT list over a million rows.
        </p>
        <p>
          The one that bites hardest: <strong>NOT IN with NULLs</strong>. If the subquery returns
          even a single NULL, <code>x NOT IN (...)</code> can never be TRUE for any row —
          three-valued logic again: &quot;is x different from all values, one of which is
          unknown?&quot; is unknowable. Your query returns zero rows with no error. Use{' '}
          <code>NOT EXISTS</code> instead — it handles NULLs correctly and usually plans better:
        </p>
        <CodeBlock
          code={`SELECT p.* FROM products p
WHERE NOT EXISTS (
  SELECT 1 FROM order_items oi WHERE oi.product_id = p.id
);`}
          language="sql"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="CTEs — naming your steps with WITH">
        <p>
          A Common Table Expression gives a subquery a name, turning a nested one-liner nobody can
          review into a readable pipeline:
        </p>
        <CodeBlock
          code={`WITH category_stats AS (
  SELECT category, COUNT(*) AS n, AVG(price) AS avg_price
  FROM products
  GROUP BY category
),
premium AS (
  SELECT category FROM category_stats WHERE avg_price > 100
)
SELECT p.* FROM products p
JOIN premium ON p.category = premium.category;`}
          language="sql"
          className="mt-3"
        />
        <p>
          Each CTE can reference the ones before it, and the whole thing reads top-to-bottom like
          code. Default to CTEs for anything with more than one derived step — your reviewer (and
          future you) will thank you. There&apos;s also <code>WITH RECURSIVE</code> for walking
          hierarchies (org charts, category trees, threaded comments): a base case, UNION ALL, and a
          recursive part that joins back to the CTE itself. File it away — you&apos;ll want it the
          first time someone stores a tree in a table with a <code>parent_id</code> column.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Set operations — stacking result sets">
        <p>
          Joins combine tables <em>sideways</em>; set operations stack results <em>vertically</em>.
          Both queries must return the same number of compatible columns:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Set operations"
        columns={['Operator', 'Result', 'The production note']}
        rows={[
          [
            'UNION',
            'Both sets combined, duplicates removed',
            'The dedup requires sorting/hashing the entire result — real cost on big sets',
          ],
          [
            'UNION ALL',
            'Both sets combined, duplicates kept',
            'No dedup work — your default unless you specifically need duplicate removal',
          ],
          [
            'INTERSECT',
            'Only rows present in both sets',
            'Handy for "users matching filter A AND filter B" across different queries',
          ],
          [
            'EXCEPT',
            'Rows in the first set but not the second',
            'The reconciliation tool: "in the export but not in the database"',
          ],
        ]}
      />

      <ConceptBlock title="Constraints — the schema defends itself">
        <p>
          Constraints are rules the database enforces on every write, no matter which app, script,
          or fat-fingered psql session does the writing. <strong>PRIMARY KEY</strong>: unique,
          non-NULL row identity. <strong>FOREIGN KEY</strong> (<code>REFERENCES</code>): the
          referenced row must exist — no orphan order pointing at a deleted customer.{' '}
          <strong>UNIQUE</strong>: no duplicates (and it&apos;s what upserts target).{' '}
          <strong>NOT NULL</strong>: the column must have a value. <strong>CHECK</strong>: arbitrary
          predicate — <code>CHECK (total_amount &gt; 0)</code>,{' '}
          <code>
            CHECK (status IN (&apos;pending&apos;, &apos;paid&apos;, &apos;shipped&apos;))
          </code>
          . <strong>DEFAULT</strong>: the value when none is supplied, classically{' '}
          <code>created_at TIMESTAMPTZ DEFAULT now()</code>.
        </p>
        <p>
          The opinionated take: validate in application code for good error messages, but{' '}
          <strong>enforce in the database</strong> for truth. App-level validation has raced,
          regressed, and been bypassed in every codebase ever; a constraint has not.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Postgres power tools: RETURNING, ON CONFLICT, generate_series">
        <p>
          <strong>RETURNING</strong> makes a write also a read:{' '}
          <code>INSERT ... RETURNING id, created_at</code> hands back the generated values in the
          same statement — one round trip instead of insert-then-select, and no race between them.
          Works on UPDATE and DELETE too (<code>DELETE ... RETURNING *</code> tells you exactly what
          you removed).
        </p>
        <p>
          <strong>ON CONFLICT</strong> is the upsert. &quot;Insert this row; if it already exists,
          update it instead&quot; — atomically, targeting a unique constraint:
        </p>
        <CodeBlock
          code={`INSERT INTO page_views (page, views) VALUES ('/home', 1)
ON CONFLICT (page)
DO UPDATE SET views = page_views.views + EXCLUDED.views;
-- EXCLUDED = the row you tried to insert
-- ON CONFLICT DO NOTHING = insert-if-absent`}
          language="sql"
          className="mt-3"
        />
        <p>
          This kills the SELECT-then-INSERT-or-UPDATE pattern, which has a race window: two
          concurrent requests both SELECT nothing, both INSERT, one dies on the unique violation.
          The database does get-or-create correctly; your application code cannot.
        </p>
        <p>
          <strong>generate_series</strong> manufactures rows: <code>generate_series(1, 10000)</code>{' '}
          for numbers, or a date per day between two dates. Two killer uses: generating realistic
          test data volumes (an index that&apos;s pointless at 50 rows is essential at 5 million —
          you can&apos;t performance-test without volume), and LEFT-JOINing a date series against
          your data so a daily-sales chart shows zero-sales days instead of silently skipping them.
        </p>
      </ConceptBlock>

      <ConceptBlock title="4 shapes that cover most real query problems">
        <p>
          Almost every &quot;interesting&quot; query — at work or in a LeetCode-style interview — is
          one of these four shapes. Learn to recognize the shape first; the query nearly writes
          itself once you know which one you&apos;re looking at.
        </p>

        <Callout variant="pattern" icon={Trophy} title="Top-N per group">
          <p>
            &quot;Top 3 products by revenue, in each category.&quot; Rank rows <em>inside</em> each
            group, then keep the top ranks.
          </p>
        </Callout>
        <CodeBlock
          code={`WITH ranked AS (
  SELECT
    product_id, category, revenue,
    ROW_NUMBER() OVER (PARTITION BY category ORDER BY revenue DESC) AS rnk
  FROM product_sales
)
SELECT * FROM ranked WHERE rnk <= 3;
-- PARTITION BY category = restart the ranking for each category
-- ORDER BY revenue DESC = rank 1 is the top earner in its category`}
          language="sql"
          className="mt-3"
        />

        <Callout variant="pattern" icon={Layers} title="Deduplication">
          <p>
            Keep the earliest row per email. Delete the rest. Lock it down so it can&apos;t happen
            again.
          </p>
        </Callout>
        <CodeBlock
          code={`DELETE FROM users
WHERE id NOT IN (
  SELECT MIN(id) FROM users GROUP BY email
);
-- keeps the lowest id (earliest row) per email, deletes the rest

ALTER TABLE users ADD CONSTRAINT users_email_unique UNIQUE (email);
-- makes the duplicate impossible going forward, not just cleaned up once`}
          language="sql"
          className="mt-3"
        />

        <Callout variant="pattern" icon={Activity} title="Gaps and streaks">
          <p>
            &quot;Higher than yesterday.&quot; &quot;Three logins in a row.&quot; Pull the previous
            row alongside the current one, then compare.
          </p>
        </Callout>
        <CodeBlock
          code={`WITH with_previous AS (
  SELECT
    recorded_on, temperature,
    LAG(temperature) OVER (ORDER BY recorded_on) AS prev_temperature
  FROM weather
)
SELECT recorded_on, temperature
FROM with_previous
WHERE temperature > prev_temperature;
-- Postgres has no QUALIFY clause, so window functions get filtered in a
-- CTE like this rather than in the same SELECT that computes them.

-- Equivalent self-join, no window function at all:
SELECT today.recorded_on, today.temperature
FROM weather today
JOIN weather yesterday ON yesterday.recorded_on = today.recorded_on - INTERVAL '1 day'
WHERE today.temperature > yesterday.temperature;`}
          language="sql"
          className="mt-3"
        />

        <Callout variant="pattern" icon={Hash} title="Nth-highest">
          <p>
            The 2nd-highest salary means the 2nd-highest <em>distinct</em> value — not the 2nd row.{' '}
            <code>DISTINCT</code> collapses ties before <code>OFFSET</code> counts them off.
          </p>
        </Callout>
        <CodeBlock
          code={`SELECT DISTINCT salary
FROM employees
ORDER BY salary DESC
LIMIT 1 OFFSET 1;
-- OFFSET 1 = skip the 1st-highest, so this returns the 2nd-highest
-- OFFSET n-1 for the nth-highest

-- DENSE_RANK when you need every tied row returned, not just one value:
SELECT * FROM (
  SELECT *, DENSE_RANK() OVER (ORDER BY salary DESC) AS rnk
  FROM employees
) ranked
WHERE rnk = 2;`}
          language="sql"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="Window functions — aggregates that don't collapse rows">
        <p>
          The mental model in one sentence:{' '}
          <strong>aggregates collapse rows, window functions don&apos;t</strong>.{' '}
          <code>GROUP BY customer_id</code> turns 50 orders into one row per customer and the
          individual orders are gone. A window function computes the same kind of answer — a rank, a
          running total, the previous row&apos;s value — but <em>alongside every row</em>, with
          nothing collapsed. The magic words are <code>OVER (PARTITION BY ... ORDER BY ...)</code>:
          PARTITION BY says which rows form each group, ORDER BY says how to order rows{' '}
          <em>within</em> the group.
        </p>
        <CodeBlock
          code={`SELECT
  customer_id, id, total, created_at,
  ROW_NUMBER() OVER w                    AS order_rank,   -- 1 = latest
  RANK()       OVER w                    AS rank_w_ties,  -- ties share a rank
  LAG(total)   OVER w                    AS next_older,   -- previous row's value
  total - LAG(total) OVER w              AS delta         -- spend vs last order
FROM orders
WINDOW w AS (PARTITION BY customer_id ORDER BY created_at DESC);
-- every order row survives, now annotated with its position
-- and its neighbor — wrap in a CTE and keep order_rank = 1
-- for "latest order per customer"`}
          language="sql"
          className="mt-3"
        />
        <p>
          <code>ROW_NUMBER</code> numbers rows 1, 2, 3 with no ties; <code>RANK</code> lets ties
          share a number (then skips); <code>LAG</code>/<code>LEAD</code> reach into the previous or
          next row — the tool for &quot;compared to yesterday&quot; and streak questions without a
          self-join. You already met <code>ROW_NUMBER</code> in top-N-per-group above; that pattern
          plus latest-row-per-group covers most production uses. Frames, running totals, and{' '}
          <code>ROWS BETWEEN</code> get the full treatment in{' '}
          <Link href="/learn/databases/advanced-postgres" className="text-primary underline">
            Advanced PostgreSQL
          </Link>
          .
        </p>
      </ConceptBlock>

      <ConceptBlock title="FILTER — conditional aggregation, the Postgres way">
        <p>
          The CASE-inside-COUNT trick from earlier works everywhere, but Postgres has a cleaner
          spelling: <code>FILTER (WHERE ...)</code> attaches a condition directly to an aggregate.
          One pass over the table, one counter per condition, and it reads like what it means:
        </p>
        <CodeBlock
          code={`SELECT
  COUNT(*)                                        AS total_orders,
  COUNT(*) FILTER (WHERE status = 'paid')         AS paid,
  COUNT(*) FILTER (WHERE status = 'pending')      AS pending,
  COUNT(*) FILTER (WHERE status = 'cancelled')    AS cancelled,
  SUM(total) FILTER (WHERE status = 'paid')       AS paid_revenue
FROM orders;
-- one table scan; the naive version is 5 separate queries`}
          language="sql"
          className="mt-3"
        />
        <p>
          Compare that to five round trips, or to{' '}
          <code>SUM(CASE WHEN status = &apos;paid&apos; THEN 1 ELSE 0 END)</code> — which works but
          buries the intent. FILTER works on every aggregate (<code>SUM</code>, <code>AVG</code>,{' '}
          <code>ARRAY_AGG</code>, ...) and combines with GROUP BY for a per-group status breakdown.
          Every &quot;dashboard with counts per status&quot; endpoint you&apos;ll ever build is this
          one query shape.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Queries you'll actually write — a pattern gallery">
        <p>
          Five shapes that come up in real backend work weekly. Recognize the shape, paste the
          skeleton, adapt the names. <strong>1. Latest row per group</strong> — Postgres&apos;s{' '}
          <code>DISTINCT ON</code> is the shortest spelling of &quot;one row per customer, the
          newest one&quot;:
        </p>
        <CodeBlock
          code={`SELECT DISTINCT ON (customer_id) *
FROM orders
ORDER BY customer_id, created_at DESC;
-- ORDER BY must start with the DISTINCT ON columns;
-- the first row per group (here: newest) wins`}
          language="sql"
          className="mt-3"
        />
        <p>
          <strong>2. Conditional aggregation with FILTER</strong> — the status-dashboard query from
          the previous section; one scan, many counters. <strong>3. Upsert counter</strong> — the
          race-free increment behind view counters, rate limiters, and idempotent webhook handlers:
        </p>
        <CodeBlock
          code={`INSERT INTO api_calls (api_key, day, count)
VALUES ('key_123', CURRENT_DATE, 1)
ON CONFLICT (api_key, day)
DO UPDATE SET count = api_calls.count + 1
RETURNING count;`}
          language="sql"
          className="mt-3"
        />
        <p>
          <strong>4. Date bucketing with date_trunc</strong> — every &quot;signups per day&quot;
          chart is a <code>date_trunc</code> plus GROUP BY (add a generate_series spine if
          zero-signup days must appear):
        </p>
        <CodeBlock
          code={`SELECT date_trunc('day', created_at) AS day, COUNT(*) AS signups
FROM users
WHERE created_at >= now() - INTERVAL '30 days'
GROUP BY 1
ORDER BY 1;
-- swap 'day' for 'week' / 'month' / 'hour' and the chart re-buckets`}
          language="sql"
          className="mt-3"
        />
        <p>
          <strong>5. EXISTS anti-join</strong> — &quot;users with no orders&quot;, the NULL-safe way
          you learned in the subquery section, worth having as muscle memory:
        </p>
        <CodeBlock
          code={`SELECT u.* FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM orders o WHERE o.customer_id = u.id
);`}
          language="sql"
          className="mt-3"
        />
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'SQL executes FROM → JOIN → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT — this order explains why aliases fail in WHERE and why HAVING exists.',
          'NULL runs on three-valued logic: = NULL matches nothing, != excludes NULLs, NOT IN with a NULL returns zero rows. Use IS NULL, IS DISTINCT FROM, and NOT EXISTS.',
          'LEFT JOIN keeps unmatched rows — but a WHERE filter on the right table silently turns it back into an INNER JOIN; put the filter in the ON clause.',
          'COUNT(*) counts rows; COUNT(col) counts non-NULL values; AVG/SUM skip NULLs and SUM of nothing is NULL, not 0 — COALESCE it.',
          'WHERE filters rows before grouping; HAVING filters groups after. CTEs (WITH) turn nested subqueries into readable top-to-bottom pipelines.',
          'Postgres essentials: RETURNING avoids a second round trip, ON CONFLICT is the only race-free get-or-create, generate_series builds test data and gap-free date spines.',
        ]}
      />

      <PracticeLab
        title="SQL Foundations"
        intro="Run these against any scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). Exercise 1's setup builds a small e-commerce schema — every later exercise uses it. Type the queries yourself; the mistakes are the lesson."
        exercises={[
          {
            prompt:
              'Create the schema and seed it, then write a query for: the 3 most expensive in-stock Electronics products, ordered price descending.',
            setup:
              "CREATE TABLE customers (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  email TEXT UNIQUE NOT NULL,\n  referrer_id INT REFERENCES customers(id)\n);\nCREATE TABLE products (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  category TEXT NOT NULL,\n  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),\n  stock INT NOT NULL DEFAULT 0\n);\nCREATE TABLE orders (\n  id SERIAL PRIMARY KEY,\n  customer_id INT NOT NULL REFERENCES customers(id),\n  status TEXT NOT NULL DEFAULT 'pending',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT now()\n);\nCREATE TABLE order_items (\n  id SERIAL PRIMARY KEY,\n  order_id INT NOT NULL REFERENCES orders(id),\n  product_id INT NOT NULL REFERENCES products(id),\n  quantity INT NOT NULL CHECK (quantity > 0),\n  unit_price NUMERIC(10,2) NOT NULL\n);\n\nINSERT INTO customers (name, email, referrer_id) VALUES\n  ('Ayesha', 'ayesha@ex.com', NULL), ('Bilal', 'bilal@ex.com', 1),\n  ('Chen', 'chen@ex.com', 1), ('Dina', 'dina@ex.com', NULL),\n  ('Emon', 'emon@ex.com', 2);\nINSERT INTO products (name, category, price, stock) VALUES\n  ('Phone', 'Electronics', 999, 12), ('Laptop', 'Electronics', 1899, 4),\n  ('Earbuds', 'Electronics', 129, 0), ('Monitor', 'Electronics', 349, 7),\n  ('Kettle', 'Home', 49, 30), ('Lamp', 'Home', 29, 15),\n  ('Blender', 'Home', 89, 0), ('Sneakers', 'Fashion', 119, 22);\nINSERT INTO orders (customer_id, status) VALUES\n  (1,'paid'), (1,'paid'), (2,'paid'), (2,'cancelled'), (3,'paid'), (1,'pending');\nINSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES\n  (1,1,1,999), (1,3,2,129), (2,2,1,1899), (3,4,2,349),\n  (3,5,1,49), (4,1,1,999), (5,5,3,49), (5,6,2,29), (6,8,1,119);",
            hint: 'WHERE handles both conditions (category and stock), ORDER BY + LIMIT do the rest.',
            solution:
              "SELECT name, price\nFROM products\nWHERE category = 'Electronics' AND stock > 0\nORDER BY price DESC\nLIMIT 3;",
            explanation:
              'The trio in its natural habitat. Note the execution order at work: WHERE trims to in-stock Electronics first, then the survivors are sorted, then cut to 3. Earbuds (stock 0) never reaches the sort.',
          },
          {
            prompt:
              'Every customer with their number of paid orders — customers with zero paid orders must appear with 0. Then break it: change one thing so the zero-order customers vanish, and explain why.',
            hint: 'LEFT JOIN with the status filter in the ON clause. To break it, move that filter to WHERE.',
            solution:
              "SELECT c.name, COUNT(o.id) AS paid_orders\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'\nGROUP BY c.id, c.name\nORDER BY paid_orders DESC;\n\n-- broken version: WHERE o.status = 'paid'\n-- unmatched customers have o.status = NULL,\n-- NULL = 'paid' is UNKNOWN → row filtered → INNER JOIN in disguise",
            explanation:
              'Two lessons in one: COUNT(o.id) skips the NULL from unmatched rows so zero-order customers correctly show 0 (COUNT(*) would show 1), and the ON-vs-WHERE placement decides whether the LEFT JOIN survives. This exact bug ships to production constantly.',
          },
          {
            prompt:
              'Using one query: per category, the product count and average price of in-stock products, but only for categories whose in-stock average exceeds 100. Get the WHERE/HAVING split right.',
            hint: 'stock > 0 is a row condition; AVG(price) > 100 is a group condition.',
            solution:
              'SELECT category,\n       COUNT(*) AS in_stock_products,\n       ROUND(AVG(price), 2) AS avg_price\nFROM products\nWHERE stock > 0\nGROUP BY category\nHAVING AVG(price) > 100;',
            explanation:
              'WHERE removes out-of-stock rows before grouping — so Earbuds and Blender never pollute the averages. HAVING then filters the finished groups. Writing stock > 0 in HAVING would error (stock is neither grouped nor aggregated); writing the AVG test in WHERE would error too. The execution order forces your hand.',
          },
          {
            prompt:
              'The marketing team asks: how many customers were referred by someone vs. total customers? Answer with a single query using the COUNT family, then compute the referral rate as a percentage.',
            hint: 'COUNT(*) vs COUNT(referrer_id) on the same table. For the rate, beware integer division.',
            solution:
              'SELECT COUNT(*)            AS total_customers,\n       COUNT(referrer_id)  AS referred,\n       ROUND(100.0 * COUNT(referrer_id) / COUNT(*), 1) AS referral_pct\nFROM customers;\n-- 5 total, 3 referred, 60.0%',
            explanation:
              'COUNT(referrer_id) counts only non-NULL values — NULL-skipping used deliberately. The 100.0 (not 100) forces numeric division; 100 * 3 / 5 in integer math truncates at each step and integer-division bugs in rate calculations are a rite of passage.',
          },
          {
            prompt:
              'Find products that have never been ordered — three ways: NOT EXISTS, LEFT JOIN anti-join, and NOT IN. Then explain why the NOT IN version is the one you should never ship.',
            hint: 'All three give the same answer on this data. The danger is what happens to NOT IN if the subquery could ever return a NULL.',
            solution:
              'SELECT p.name FROM products p\nWHERE NOT EXISTS (\n  SELECT 1 FROM order_items oi WHERE oi.product_id = p.id\n);\n\nSELECT p.name FROM products p\nLEFT JOIN order_items oi ON oi.product_id = p.id\nWHERE oi.id IS NULL;\n\n-- works here, but fragile:\nSELECT p.name FROM products p\nWHERE p.id NOT IN (SELECT product_id FROM order_items);',
            explanation:
              'If product_id were nullable and one NULL crept in, NOT IN would return zero rows for the entire query — x NOT IN (…, NULL) can never be TRUE under three-valued logic, and there is no error to warn you. NOT EXISTS has no such failure mode and the planner typically converts it to an efficient anti-join. Expected answer: Kettle is ordered, Blender/Lamp/Sneakers — check against the seed data yourself.',
          },
          {
            prompt:
              'Someone imported customers twice: run the setup to create duplicates, then delete them keeping only the lowest id per email, and add the constraint that makes recurrence impossible. (The seed table already has UNIQUE — this exercise uses a fresh staging table.)',
            setup:
              "CREATE TABLE staging_customers (id SERIAL PRIMARY KEY, email TEXT);\nINSERT INTO staging_customers (email) VALUES\n  ('a@ex.com'), ('b@ex.com'), ('a@ex.com'), ('c@ex.com'), ('b@ex.com'), ('a@ex.com');",
            hint: 'GROUP BY email and keep MIN(id). DELETE everything whose id is not in that set. RETURNING shows you what died.',
            solution:
              'DELETE FROM staging_customers\nWHERE id NOT IN (\n  SELECT MIN(id) FROM staging_customers GROUP BY email\n)\nRETURNING *;\n\nALTER TABLE staging_customers\n  ADD CONSTRAINT staging_customers_email_key UNIQUE (email);',
            explanation:
              "LeetCode #196, and a real Tuesday at work. NOT IN is safe here because MIN(id) over a GROUP BY can't produce NULL rows. RETURNING gives you an audit trail of exactly which rows were removed — log it. The UNIQUE constraint is the actual fix; the DELETE just cleans up history.",
          },
          {
            prompt:
              'Top-N per group: for each category, the top 2 products by total revenue (quantity × unit_price across all order items). Categories with unordered products should simply rank the ordered ones.',
            hint: 'CTE first: revenue per product via JOIN + GROUP BY. Then ROW_NUMBER() OVER (PARTITION BY category ORDER BY revenue DESC), then keep rn <= 2.',
            solution:
              'WITH product_revenue AS (\n  SELECT p.id, p.name, p.category,\n         SUM(oi.quantity * oi.unit_price) AS revenue\n  FROM products p\n  JOIN order_items oi ON oi.product_id = p.id\n  GROUP BY p.id, p.name, p.category\n),\nranked AS (\n  SELECT *,\n         ROW_NUMBER() OVER (\n           PARTITION BY category ORDER BY revenue DESC\n         ) AS rn\n  FROM product_revenue\n)\nSELECT category, name, revenue\nFROM ranked\nWHERE rn <= 2\nORDER BY category, rn;',
            explanation:
              'The single most-asked SQL interview pattern, and the shape of every "top sellers per section" endpoint. GROUP BY can\'t do it — it collapses to one row per group. The CTE pipeline reads as two clean steps: compute revenue, rank within category. Swap ROW_NUMBER for DENSE_RANK if ties should share a rank.',
          },
          {
            prompt:
              'Build a race-free page-view counter: an upsert that inserts a page with views = 1 on first sight and increments on every subsequent hit, returning the new count each time. Run it three times for the same page and watch the count climb.',
            setup:
              'CREATE TABLE page_views (\n  page TEXT PRIMARY KEY,\n  views INT NOT NULL DEFAULT 0\n);',
            hint: "ON CONFLICT (page) DO UPDATE. Inside DO UPDATE, the existing row is page_views and the attempted insert is EXCLUDED. Don't forget RETURNING.",
            solution:
              "INSERT INTO page_views (page, views)\nVALUES ('/pricing', 1)\nON CONFLICT (page)\nDO UPDATE SET views = page_views.views + 1\nRETURNING page, views;\n-- run 1 → views = 1, run 2 → 2, run 3 → 3",
            explanation:
              'The SELECT-then-INSERT-or-UPDATE version of this has a race: two requests both find no row, both INSERT, one crashes on the primary key. ON CONFLICT resolves the conflict inside the database atomically — and RETURNING hands back the fresh count without a second query. This exact statement pattern backs counters, get-or-create, and idempotent webhook handlers.',
          },
          {
            prompt:
              "Latest row per group: each customer's most recent order (id, status, created_at) — one row per customer, customers with no orders excluded. Solve it with DISTINCT ON, then explain what the ORDER BY is doing.",
            hint: 'DISTINCT ON (customer_id) keeps the first row it sees per customer — so the ORDER BY must put the row you want first: customer_id, then created_at DESC.',
            solution:
              'SELECT DISTINCT ON (o.customer_id)\n       c.name, o.id AS order_id, o.status, o.created_at\nFROM orders o\nJOIN customers c ON c.id = o.customer_id\nORDER BY o.customer_id, o.created_at DESC;',
            explanation:
              "DISTINCT ON keeps exactly one row per distinct value of the listed columns — whichever sorts first. The ORDER BY therefore does double duty: customer_id groups the rows, created_at DESC puts the newest first so it's the survivor. Forget the DESC and you silently get the oldest order instead — the query still runs, the answer is just wrong. The portable alternative is ROW_NUMBER() ... WHERE rn = 1, but on Postgres DISTINCT ON is shorter and usually faster.",
          },
          {
            prompt:
              'The ops dashboard needs, in one query: total orders, paid orders, cancelled orders, and pending orders — as four columns of a single row. Write it with FILTER, then extend it to a per-customer breakdown.',
            hint: 'COUNT(*) FILTER (WHERE status = ...) once per status. For the breakdown, add customer_id and GROUP BY.',
            solution:
              "SELECT\n  COUNT(*)                                     AS total,\n  COUNT(*) FILTER (WHERE status = 'paid')      AS paid,\n  COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled,\n  COUNT(*) FILTER (WHERE status = 'pending')   AS pending\nFROM orders;\n\n-- per customer:\nSELECT c.name,\n  COUNT(o.id)                                        AS total,\n  COUNT(o.id) FILTER (WHERE o.status = 'paid')       AS paid,\n  COUNT(o.id) FILTER (WHERE o.status = 'cancelled')  AS cancelled\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id\nGROUP BY c.id, c.name;",
            explanation:
              'One scan replaces four queries — at a million rows that is the difference between one table read and four. Note the per-customer version keeps the LEFT JOIN lessons alive: COUNT(o.id) with FILTER still skips the NULL rows of order-less customers, so they show 0 across the board instead of vanishing.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A cleanup script runs DELETE FROM users WHERE last_login = NULL, reports success, and deletes nothing — the stale accounts are all still there. What happened?',
            options: [
              'NULL comparisons need the IS NULL operator — = NULL evaluates to UNKNOWN for every row, so the WHERE matched nothing and SQL considers that a successful DELETE of zero rows',
              'DELETE cannot filter on nullable columns; the script needs a subquery',
              'The rows were deleted but a trigger restored them',
            ],
            answer: 0,
            explanation:
              'Three-valued logic: anything compared to NULL with = is UNKNOWN, and WHERE keeps only TRUE. No error, no warning, zero rows affected — the worst kind of bug. WHERE last_login IS NULL is the fix. Linters and code review should treat "= NULL" as a defect on sight.',
          },
          {
            question:
              'A developer writes SELECT id, quantity * unit_price AS total FROM order_items WHERE total > 500 and gets ERROR: column "total" does not exist. The alias is right there. Why does Postgres refuse?',
            options: [
              'Aliases must be declared with a special DECLARE syntax before use',
              "WHERE executes before SELECT in the logical order, so the alias hasn't been computed yet — repeat the expression in WHERE, or use ORDER BY where aliases do work",
              'Postgres only allows aliases on columns, not on expressions',
            ],
            answer: 1,
            explanation:
              'FROM → WHERE → GROUP BY → SELECT → ORDER BY. At WHERE time the projection hasn\'t run, so "total" doesn\'t exist; by ORDER BY time it does, which is why aliases sort fine. Fix: WHERE quantity * unit_price > 500, or wrap the query in a CTE and filter the CTE.',
          },
          {
            question:
              'An "all customers with their 2024 spend" report uses LEFT JOIN orders o ON o.customer_id = c.id with WHERE o.created_at >= \'2024-01-01\'. Customers who ordered nothing in 2024 are missing entirely instead of showing zero. What is the fix?',
            options: [
              'Switch to a FULL OUTER JOIN so both sides are preserved',
              'Move the date condition into the ON clause — in WHERE, unmatched rows have NULL created_at, the comparison is UNKNOWN, and the LEFT JOIN silently degrades to an INNER JOIN',
              'Add COALESCE(o.created_at, now()) in the WHERE clause',
            ],
            answer: 1,
            explanation:
              'The most common join bug in reporting code. A right-table filter in WHERE executes after the join and throws away exactly the NULL-padded rows the LEFT JOIN worked to keep. In the ON clause, the condition instead controls what counts as a match — customers without matches survive with NULLs, and COUNT/SUM over them yields 0 (with COALESCE on the SUM).',
          },
          {
            question:
              'A dashboard shows "average product rating: 4.7" but support insists most products have no rating at all. The query is SELECT AVG(rating) FROM products where rating is NULL for unrated products. Is the number wrong?',
            options: [
              'Yes — AVG treats NULL as zero, inflating the average',
              "The query errored; AVG can't run on nullable columns",
              "No — but it's the average of rated products only, since AVG skips NULLs; if unrated should count as 0, you need AVG(COALESCE(rating, 0)), and the dashboard label should say which question it answers",
            ],
            answer: 2,
            explanation:
              'Aggregates silently ignore NULLs — AVG divides by the count of non-NULL values. 4.7 may be exactly right for "average among rated products" and badly misleading as "average product rating." The bug is in the semantics, not the SQL: decide what NULL means for the metric, then encode that decision with COALESCE (or leave it out) explicitly.',
          },
          {
            question:
              'To find customers who never ordered, a developer writes WHERE id NOT IN (SELECT customer_id FROM orders). It worked for months, then suddenly started returning zero rows after a data import — even though plenty of customers have no orders. What broke?',
            options: [
              'The import added a row with customer_id = NULL to orders — NOT IN against a set containing NULL can never be TRUE, so the whole query returns nothing; rewrite with NOT EXISTS',
              'The subquery result got too large for the IN operator',
              'The import broke the index on customer_id, so the subquery returns wrong data',
            ],
            answer: 0,
            explanation:
              '"id is different from every value in the set, one of which is unknown" is itself unknown — so no row passes. One NULL poisons the entire NOT IN, silently. NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id) is immune and usually plans as an efficient anti-join. Treat NOT IN + subquery as a code-review flag.',
          },
          {
            question:
              'Combining two large event queries with UNION takes 40 seconds; the same queries run individually take 2 seconds each. The result sets can never overlap (different event types). What is the cheap win?',
            options: [
              'Add ORDER BY to both queries so the merge is pre-sorted',
              'Use UNION ALL — plain UNION deduplicates by sorting or hashing the entire combined result, work that is pure waste when overlap is impossible',
              'Wrap both queries in CTEs so Postgres caches them',
            ],
            answer: 1,
            explanation:
              "UNION's duplicate elimination is an implicit, expensive dedup over everything. When the sets are disjoint by construction — or duplicates are acceptable — UNION ALL just concatenates. Default to UNION ALL and opt into UNION deliberately; most uses of plain UNION in the wild are accidental.",
          },
          {
            question:
              'A webhook handler does: SELECT the subscription; if missing, INSERT it; else UPDATE it. Under load, it intermittently crashes with duplicate key value violates unique constraint. Retrying "fixes" it. What is the correct repair?',
            options: [
              'Catch the exception and retry — the error is rare enough to ignore',
              'Take a table lock before the SELECT so only one request runs at a time',
              'Replace the three steps with one INSERT ... ON CONFLICT (subscription_id) DO UPDATE — the check and the write become a single atomic statement with no race window',
            ],
            answer: 2,
            explanation:
              'Two concurrent webhooks both SELECT nothing and both INSERT; the loser hits the unique constraint. Retry-on-error kind of works but is a band-aid over a design race. ON CONFLICT makes the database arbitrate atomically — add RETURNING to get the final row back. A table lock also "works" while destroying throughput.',
          },
          {
            question:
              'A daily-revenue chart looks great, except days with zero sales are simply missing from the x-axis instead of showing 0, and the frontend team is unhappy. The query GROUPs orders BY created_at::date. How do you produce a row for every day?',
            options: [
              'Generate the full date range with generate_series and LEFT JOIN the aggregated sales onto it, COALESCEing missing totals to 0',
              'Change the GROUP BY to a FULL OUTER JOIN on the orders table',
              'Have the frontend fill in the missing dates from the response',
            ],
            answer: 0,
            explanation:
              "You can't GROUP BY rows that don't exist — zero-sales days have no order rows to group. generate_series('2024-01-01', '2024-12-31', '1 day') manufactures the date spine; LEFT JOIN keeps every date and COALESCE(SUM(total), 0) fills the gaps. Frontend gap-filling works until two consumers of the API disagree about it — fix data problems at the data layer.",
          },
          {
            question:
              'An endpoint needs each user\'s latest login row. A developer writes SELECT user_id, MAX(logged_in_at), ip_address FROM logins GROUP BY user_id and Postgres rejects it: "ip_address must appear in the GROUP BY clause or be used in an aggregate function". What is the right tool?',
            options: [
              'Add ip_address to the GROUP BY — the error message says so',
              "DISTINCT ON (user_id) ... ORDER BY user_id, logged_in_at DESC — or ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY logged_in_at DESC) filtered to rn = 1; GROUP BY collapses rows, so it can't hand back the other columns of the winning row",
              'Wrap ip_address in MAX() so the query parses',
            ],
            answer: 1,
            explanation:
              'The error is GROUP BY telling you it destroyed the rows: after collapsing, "the ip_address of the latest login" no longer exists as a concept. Adding ip_address to GROUP BY changes the question (one row per user per IP); MAX(ip_address) parses but returns the alphabetically-largest IP — silently wrong. Latest-row-per-group needs a tool that keeps rows: DISTINCT ON or a window function.',
          },
          {
            question:
              'A dashboard fires five queries per page load: total orders, then one COUNT per status (paid, pending, shipped, cancelled) — all against the same million-row table. The DBA complains about the load. What is the one-query rewrite?',
            options: [
              'UNION ALL the five queries so the database can batch them',
              'A single pass with conditional aggregation: COUNT(*) plus COUNT(*) FILTER (WHERE status = ...) per status — five counters filled in one scan instead of five scans',
              'Add an index on status; five indexed queries are as fast as one',
            ],
            answer: 1,
            explanation:
              'FILTER attaches a condition to each aggregate, so one scan fills every counter — the table is read once instead of five times. UNION ALL still runs five scans and returns five rows, not one. The index helps each COUNT individually but low-selectivity values like a common status still scan a large fraction of the table — five times. Conditional aggregation is the shape; FILTER is the clean Postgres spelling of it.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
