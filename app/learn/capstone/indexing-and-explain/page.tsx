import type { Metadata } from 'next';
import Link from 'next/link';

import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Capstone 04 — Indexing & EXPLAIN',
  description:
    'pg_stat_statements triage, before/after EXPLAIN (ANALYZE, BUFFERS) for every index, trigram search, and one index you prove useless — Maktabah gets its latency budgets.',
};

export default function IndexingAndExplainPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 04"
        title="Indexing & EXPLAIN"
        intro="Good news first: the N+1 audit worked. Every endpoint is inside its 5-query budget and staying there — the assertion tests you wrote are catching regressions in review. Bad news: the queries that remain are slow. I turned on pg_stat_statements over the weekend and the leaderboard query averages 1.8 seconds. The books list, filtered by category, sequential-scans all 5,000 books on every single hit — 31,000 times since Friday. Query COUNTS are fine now; query COSTS are not. This milestone you take the whole API under our new latency budgets, and every index you add gets justified with a before/after plan. No 'it felt faster'."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>As a</strong> reader browsing and competing on Maktabah, <strong>I want</strong>{' '}
          every page to respond instantly at our current data volume, <strong>so that</strong> the
          private beta feels production-grade before we open the doors.
        </p>
        <p>
          <strong>Budgets</strong> (these are now permanent — every later milestone measures against
          them): every endpoint ≤ 5 SQL queries (already enforced); list endpoints{' '}
          <strong>p95 &lt; 50 ms</strong> at seed volume; leaderboard{' '}
          <strong>&lt; 100 ms cached</strong>; any single uncached query{' '}
          <strong>&lt; 500 ms</strong>.
        </p>
        <p>
          <strong>Acceptance criteria:</strong>
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            A triage doc from <code>pg_stat_statements</code>: the top 10 queries by{' '}
            <code>total_exec_time</code>, with a one-line verdict on each (attack / leave / not an
            index problem).
          </li>
          <li>
            Every index you add is justified by a <strong>before and after</strong>{' '}
            <code>EXPLAIN (ANALYZE, BUFFERS)</code> pasted into the PR. No plan, no merge.
          </li>
          <li>
            Indexes ship as Django migrations, and you use <code>CREATE INDEX CONCURRENTLY</code>{' '}
            (via <code>AddIndexConcurrently</code>) so we build the habit now — the full
            zero-downtime discipline is milestone 07, but I don&apos;t want to unlearn blocking DDL
            later.
          </li>
          <li>
            <code>GET /api/search/?q=</code> is implemented — typo-tolerant search over book title
            and author, backed by <code>pg_trgm</code>, inside the uncached budget.
          </li>
          <li>
            At least one candidate index is <strong>proven useless and not added</strong> (or added,
            measured, and dropped). I want evidence you can say no to an index.
          </li>
        </ul>
        <p>
          <strong>Constraint:</strong> <code>reading_events</code> is our hottest write path — every{' '}
          <code>POST /api/reading-events/</code> inserts a row, and we&apos;re at 5M rows from three
          months of beta. Every index on that table taxes ingest. Justify each one twice as hard.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Triage first, index second">
        <p>
          You already have the playbook — this is{' '}
          <Link href="/learn/databases/query-performance" className="text-primary underline">
            lesson 08 — Query Performance
          </Link>{' '}
          applied to a real codebase, and the order matters: <code>pg_stat_statements</code> by{' '}
          <code>total_exec_time</code> first, then <code>EXPLAIN (ANALYZE, BUFFERS)</code> on the
          winners, then fix, then re-measure. The mistake I&apos;m paying you not to make is
          starting from the query someone <em>suspects</em>. The leaderboard <em>feels</em> like the
          whole problem because 1.8s is embarrassing — but read mean and total together: a 38ms
          books query called 31,000 times costs more aggregate database time than the leaderboard
          does. Attack by total burden, and reset the stats (
          <code>SELECT pg_stat_statements_reset();</code>) after each fix so the next measurement is
          clean.
        </p>
        <p>
          One more thing from that lesson that becomes law here: the top-10 list will contain rows
          that are <strong>not index problems</strong>. The <code>reading_events</code> INSERT will
          rank high on total time purely from call volume — no index fixes an insert; indexes make
          it <em>worse</em>. Your triage doc has to say that out loud.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Maktabah's hot queries — how to think about each one">
        <p>
          The{' '}
          <Link href="/learn/databases/indexing" className="text-primary underline">
            indexing strategy workflow from lesson 07
          </Link>{' '}
          — collect real queries, group by table, design for the WHERE / JOIN / ORDER BY shapes,
          verify, audit — is your method. Here is what it produces when you feed it this app&apos;s
          traffic:
        </p>
        <p>
          <strong>
            <code>reviews</code>, the <code>sort=top</code> path.
          </strong>{' '}
          <code>GET /api/books/{'{id}'}/reviews/?sort=top</code> is{' '}
          <code>WHERE book_id = ? ORDER BY vote_count DESC LIMIT 20</code>. With 500k reviews over
          5k books, the average book has ~100 reviews — but Postgres either seq-scans or grabs all
          of a book&apos;s reviews via the FK index and sorts them in memory on every hit. The
          composite <code>(book_id, vote_count DESC)</code> makes the index <em>be</em> the answer:
          seek to the book, read 20 entries already in order, stop. Equality column first, sort
          column second — that ordering is the whole trick, and quiz question one is waiting for you
          if you get it backwards.
        </p>
        <p>
          <strong>
            <code>reading_events</code> for streaks and progress.
          </strong>{' '}
          <code>GET /api/me/streak/</code> and <code>GET /api/me/progress/</code> both ask
          &quot;this user&apos;s events, by time&quot; — <code>WHERE user_id = ?</code> over 5M rows
          where any one user owns a few hundred. <code>(user_id, occurred_at)</code> turns that into
          a range scan over one user&apos;s slice. And that is the <em>only</em> composite this
          table gets: it&apos;s the hottest write path in the product, and every additional index is
          a B-tree that must be updated on every one of those inserts — the write tax from lesson
          07, charged at our highest volume.
        </p>
        <p>
          <strong>The leaderboard — a partial win, and I want you honest about it.</strong>{' '}
          <code>GET /api/leaderboard/?period=week</code> aggregates{' '}
          <code>SUM(seconds_read) ... GROUP BY user_id</code> over the <code>occurred_at</code>{' '}
          window. An index on <code>occurred_at</code> (better: a covering one) fixes the{' '}
          <em>scan</em> — the planner stops reading all 5M rows and reads only the week&apos;s
          slice. But the SUM over hundreds of thousands of rows still executes, every request.
          Expect 1.8s to drop to a few hundred ms: inside the 500ms uncached budget, nowhere near
          100ms. That&apos;s not failure — that&apos;s the index doing its actual job. The 100ms
          number is a <em>cached</em> budget, and milestone 06 finishes this query. Write
          &quot;index gets us to ~X ms; caching required for budget&quot; in the triage doc rather
          than pretending.
        </p>
        <p>
          <strong>
            <code>books</code> filtered and sorted.
          </strong>{' '}
          <code>GET /api/books/?category=&amp;language=&amp;sort=...</code> seq-scans 5k books per
          hit. The composite follows the column-ordering rule from lesson 07 —{' '}
          <strong>equality columns first, then the sort column, range last</strong>: category and
          language are equalities, so <code>(category, language, created_at DESC)</code> serves the
          filter <em>and</em> the <code>sort=recent</code> ordering in one index walk. Put the sort
          column first and the index is nearly useless — the lab makes you measure that mistake, not
          just read about it. Note the honest limit: <code>sort=rating</code> orders by an{' '}
          <em>annotated aggregate</em> over <code>reviews</code>, and no B-tree on{' '}
          <code>books</code> can serve an ORDER BY that&apos;s computed at query time. The index
          still buys you the filter; making the rating sort truly cheap means materializing the
          value — a later ticket, not this one.
        </p>
        <p>
          <strong>Search.</strong> <code>title LIKE &apos;%bukhari%&apos;</code> has a leading
          wildcard — no B-tree can touch it, and it does nothing for the &quot;bukhory&quot; typo
          our beta users actually type. This is the <code>pg_trgm</code> trigram GIN case from{' '}
          <Link href="/learn/databases/advanced-postgres" className="text-primary underline">
            lesson 13 — Advanced Postgres
          </Link>
          : the index decomposes strings into three-character chunks, so substring and similarity
          matching become index lookups. One extension, one GIN index, one queryset.
        </p>
      </ConceptBlock>

      <ConceptBlock title="CONCURRENTLY — the habit, not yet the discipline">
        <p>
          Plain <code>CREATE INDEX</code> takes a lock that blocks writes on the table for the whole
          build. On a 5M-row <code>reading_events</code> that&apos;s minutes of{' '}
          <code>POST /api/reading-events/</code> returning errors — unacceptable even in beta.{' '}
          <code>CREATE INDEX CONCURRENTLY</code> builds without blocking writes, at three costs you
          accept knowingly: it&apos;s slower, it can&apos;t run inside a transaction (so the Django
          migration needs <code>atomic = False</code>), and if it fails it leaves an{' '}
          <code>INVALID</code> index behind that you must drop and retry. That last one is the
          gotcha: an invalid index is pure write tax with zero read benefit. Check{' '}
          <code>pg_index.indisvalid</code> after every concurrent build. That&apos;s the light touch
          for now — batched backfills, lock timeouts, and the full expand/contract dance are
          milestone 07&apos;s ticket.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The deliverable that outlives the sprint">
        <p>
          Six months from now someone will find an index in the schema and ask &quot;can we drop
          this?&quot; — and if the answer lives only in a merged PR nobody can find, they&apos;ll
          either keep paying its write tax forever or drop something load-bearing. So this milestone
          adds <code>docs/indexing-decisions.md</code> to the repo: one entry per index decision —
          including the <strong>rejections</strong>. The rejected-index entry is the one that saves
          the next engineer a day: without it, someone re-proposes the same index on{' '}
          <code>reviews.rating</code> next quarter and burns an afternoon re-discovering why the
          planner ignores it. The lab&apos;s last exercise gives you the template.
        </p>
      </ConceptBlock>

      <PracticeLab
        title="The work"
        intro="Work against your seeded database from milestone 03 (20k users, 5k books, 250k chapters, 500k reviews, 1.5M review_votes, 5M reading_events). Run SQL via docker compose exec db psql -U postgres maktabah, Django commands via docker compose exec web python manage.py .... Do the triage first — it decides the order of everything else."
        exercises={[
          {
            prompt:
              'Triage: enable pg_stat_statements, pull the top 10 by total_exec_time, and write the verdict doc. From the sample output below (yours will look similar), pick the three queries to attack with indexes this milestone — and identify at least one high-ranking row that an index cannot help.',
            setup:
              '-- SELECT left(query, 60) AS query, calls, round(mean_exec_time::numeric, 1) AS mean_ms,\n--        round(total_exec_time::numeric) AS total_ms, rows\n-- FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;\n\n query                                                        |  calls | mean_ms |  total_ms |    rows\n--------------------------------------------------------------+--------+---------+-----------+---------\n SELECT user_id, SUM(seconds_read) FROM reading_events WHERE  |  4,200 |  1840.0 | 7,728,000 |  42,000\n SELECT ... FROM books WHERE category = $1 AND language = $2  | 31,000 |    38.0 | 1,178,000 | 620,000\n SELECT ... FROM reviews WHERE book_id = $1 ORDER BY vote_cou | 52,000 |    19.0 |   988,000 | 1,040,000\n INSERT INTO reading_events (user_id, chapter_id, occurred_at | 410,000|     1.9 |   779,000 | 410,000\n SELECT ... FROM reading_events WHERE user_id = $1 ORDER BY o | 18,000 |    41.0 |   738,000 | 3,600,000\n SELECT ... FROM auth_user WHERE id = $1                      | 890,000|     0.1 |    89,000 | 890,000\n COMMIT                                                       | 460,000|     0.1 |    46,000 |       0\n SELECT ... FROM chapters WHERE book_id = $1 ORDER BY number  | 26,000 |     1.4 |    36,400 | 780,000\n SELECT ... FROM reviews WHERE user_id = $1 AND book_id = $2  | 12,000 |     2.1 |    25,200 |  12,000\n SELECT ... FROM bookmarks WHERE user_id = $1                 |  9,000 |     2.2 |    19,800 |  63,000',
            hint: 'Read mean and total together. Which rows are reads that scan far more than they return? Which high-total rows are writes, or already sub-millisecond per call?',
            solution:
              "-- Enable (docker-compose postgres command or postgresql.conf):\n--   shared_preload_libraries = 'pg_stat_statements'\n-- then in the DB:\nCREATE EXTENSION IF NOT EXISTS pg_stat_statements;\n\n-- Triage verdicts (docs/indexing-decisions.md, triage section):\n--\n-- 1. leaderboard aggregate  — ATTACK. 1.84s mean blows the 500ms uncached\n--    budget on its own; #1 by total. Index the occurred_at window.\n--    Honest note: index fixes the scan, not the SUM — expect ~300ms,\n--    caching (M6) closes the gap to 100ms.\n-- 2. books by category+lang — ATTACK. 38ms mean is borderline for the\n--    50ms p95 list budget, but 31k calls make it #2 by total, and\n--    EXPLAIN will show a seq scan over all 5k books returning ~20.\n-- 3. reviews sort=top       — ATTACK. 19ms mean looks fine; 52k calls\n--    make it #3 by total. Reads ~100 rows per call to return 20 sorted.\n-- 4. reading_events INSERT  — NOT AN INDEX PROBLEM. #4 by total purely\n--    from 410k calls at 1.9ms each. Indexes make inserts SLOWER.\n--    Verdict: leave; this row is why we index this table reluctantly.\n-- 5. streak/progress query  — ATTACK (fourth target, same index serves\n--    both endpoints): 41ms mean, scans a user's slice of 5M rows.\n-- 6. auth_user by pk        — LEAVE. 0.1ms; pk index already serving it.\n--    High total is pure call volume — a caching conversation, not indexing.\n-- 7–10. COMMIT / chapters / reviews-unique / bookmarks — LEAVE. All\n--    sub-3ms; chapters and the UNIQUE lookups already ride their\n--    constraint-backed indexes.\n\nSELECT pg_stat_statements_reset();  -- clean slate before measuring fixes",
            explanation:
              "The discipline being tested: totals decide priority, means decide urgency, and neither automatically means 'add an index'. The INSERT row is the classic trap — it ranks #4 and no index helps it; recognizing that is worth more in review than the three indexes you do add. A senior interviewer's follow-up: 'why not attack auth_user, it has the most calls?' — because at 0.1ms it's already index-served; its total cost is a repetition problem, which is caching's job (milestone 06), not indexing's.",
          },
          {
            prompt:
              'Fix the reviews sort=top path. Capture EXPLAIN (ANALYZE, BUFFERS) before, add the composite index as a concurrent Django migration, capture the plan after, and confirm the endpoint is under the 50ms p95 list budget.',
            hint: 'The query shape is WHERE book_id = ? ORDER BY vote_count DESC LIMIT 20. Equality column first. Django: models.Index(fields=["book", "-vote_count"]) and AddIndexConcurrently in a non-atomic migration.',
            solution:
              "-- BEFORE (a popular book, ~2,400 reviews):\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM reviews WHERE book_id = 137\nORDER BY vote_count DESC LIMIT 20;\n--  Limit (actual time=18.9..18.9 rows=20)\n--    ->  Sort (actual time=18.8..18.8 rows=20)\n--          Sort Key: vote_count DESC   Sort Method: top-N heapsort\n--          ->  Index Scan using reviews_book_id_idx on reviews\n--                (actual rows=2400)   Buffers: shared hit=2210\n--  Execution Time: 19.1 ms\n-- The FK index finds the book's reviews, but ALL 2,400 are read\n-- and sorted to return 20.\n\n# library/models.py — inside class Review.Meta:\nindexes = [\n    models.Index(fields=['book', '-vote_count'],\n                 name='reviews_book_votes_idx'),\n]\n\n# library/migrations/0005_reviews_top_index.py\nfrom django.contrib.postgres.operations import AddIndexConcurrently\nfrom django.db import migrations, models\n\nclass Migration(migrations.Migration):\n    atomic = False  # CONCURRENTLY cannot run in a transaction\n    dependencies = [('library', '0004_...')]\n    operations = [\n        AddIndexConcurrently(\n            model_name='review',\n            index=models.Index(fields=['book', '-vote_count'],\n                               name='reviews_book_votes_idx'),\n        ),\n    ]\n\n-- AFTER:\n--  Limit (actual time=0.05..0.11 rows=20)\n--    ->  Index Scan using reviews_book_votes_idx on reviews\n--          Index Cond: (book_id = 137)\n--          Buffers: shared hit=23\n--  Execution Time: 0.14 ms\n-- No Sort node: the index IS the order. 20 entries read, then stop.",
            explanation:
              "The before/after tells the whole story in two numbers: buffers 2210 → 23, and the Sort node vanishing. The index stores each book's reviews pre-sorted by vote_count descending, so LIMIT 20 reads exactly 20 index entries. Interviewer probe: 'does this index also serve sort=recent?' No — that's ORDER BY created_at, a different sort column; measure whether (book, -created_at) earns its own write tax or whether sorting ~100 rows in memory is fine (at this volume, it usually is — say so in the doc).",
          },
          {
            prompt:
              'Index reading_events for the per-user paths. Add (user_id, occurred_at) concurrently, then measure GET /api/me/streak/ before and after. State explicitly why this is the ONLY composite index this table gets.',
            hint: 'One user owns a few hundred of the 5M rows. The streak query is WHERE user_id = ? with occurred_at ordering/aggregation — equality first, then the time column.',
            solution:
              "-- BEFORE (streak query — distinct reading days for one user):\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS day\nFROM reading_events WHERE user_id = 4821\nORDER BY day DESC;\n--  Unique -> Sort\n--    ->  Bitmap Heap Scan on reading_events\n--          Recheck Cond: (user_id = 4821)\n--          Buffers: shared hit=118 read=241\n--          ->  Bitmap Index Scan on reading_events_user_id_idx\n--  Execution Time: 43.7 ms\n-- The bare FK index finds the user's ~260 rows, but they are scattered\n-- across ~350 heap pages (rows arrived over 3 months, interleaved\n-- with every other user's).\n\n# migration (same AddIndexConcurrently pattern, atomic = False):\nAddIndexConcurrently(\n    model_name='readingevent',\n    index=models.Index(fields=['user', 'occurred_at'],\n                       name='reading_events_user_time_idx'),\n)\n\n-- AFTER:\n--  Buffers: shared hit=9\n--  Execution Time: 1.2 ms\n-- The composite clusters one user's entries contiguously in the index,\n-- ordered by time — the exact shape /me/streak and /me/progress ask for.\n\n-- Why this is the only one:\n-- POST /api/reading-events/ is the hottest write path in the product.\n-- Every secondary index on this table adds one B-tree insert to every\n-- event write — at 410k inserts in the sample window, a second and\n-- third index are a 2x–3x multiplier on index-write I/O and WAL for\n-- this table. One composite serves both read endpoints; anything else\n-- must displace it, not join it. (The leaderboard's occurred_at index\n-- in the next exercise is the one deliberate exception, and it gets\n-- its own justification.)",
            explanation:
              "The interesting number is buffers, not time: 359 pages → 9. With 5M rows, one user's events are physically scattered; the composite index groups them logically so the read touches a handful of pages. This is also the milestone's clearest write-tax decision: the table earns indexes only when a read path measurably needs them, because every index is paid for on every one of the product's most frequent writes. Interviewer probe: 'would (user_id, occurred_at DESC) be better?' B-trees are read in either direction — plain ascending serves DESC ordering fine here; direction only starts to matter for mixed-direction multi-column sorts.",
          },
          {
            prompt:
              'The leaderboard. Capture the 1.8s plan, add an index that serves the occurred_at window — consider a covering index so the query never touches the heap — and measure again. Then write the honest verdict: what budget does it now meet, and what closes the remaining gap?',
            setup:
              "-- The query (period=week):\nSELECT user_id, SUM(seconds_read) AS total\nFROM reading_events\nWHERE occurred_at >= now() - interval '7 days'\nGROUP BY user_id\nORDER BY total DESC\nLIMIT 10;",
            hint: "The WHERE is a range on occurred_at; the SELECT needs only user_id and seconds_read. An index containing all three columns can answer from the index alone — lesson 07's covering/index-only-scan section.",
            solution:
              "-- BEFORE:\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT user_id, SUM(seconds_read) AS total\nFROM reading_events\nWHERE occurred_at >= now() - interval '7 days'\nGROUP BY user_id ORDER BY total DESC LIMIT 10;\n--  Limit -> Sort -> HashAggregate\n--    ->  Seq Scan on reading_events\n--          Filter: (occurred_at >= ...)\n--          Rows Removed by Filter: 4,580,000\n--          Buffers: shared read=48,900\n--  Execution Time: 1841 ms\n-- All 5M rows scanned to keep ~420k.\n\n# migration — covering index, built concurrently:\nAddIndexConcurrently(\n    model_name='readingevent',\n    index=models.Index(\n        fields=['occurred_at'],\n        include=['user', 'seconds_read'],   # INCLUDE columns: no heap visit\n        name='reading_events_window_idx',\n    ),\n)\n\n-- AFTER:\n--  Limit -> Sort -> HashAggregate\n--    ->  Index Only Scan using reading_events_window_idx\n--          Index Cond: (occurred_at >= ...)\n--          Heap Fetches: 0\n--          Buffers: shared hit=3,410\n--  Execution Time: 312 ms\n\n-- Verdict for the doc:\n-- 1841ms -> 312ms. Meets the <500ms any-uncached-query budget.\n-- Does NOT meet 100ms — and cannot: the index eliminated the scan of\n-- 4.58M irrelevant rows, but SUM + GROUP BY over 420k in-window rows\n-- still executes per request. That aggregation is the remaining cost.\n-- Closing the gap is not more indexing; it is not running the query per\n-- request: cache the result (the budget literally says '100ms CACHED')\n-- -> milestone 06. Second write-tax exception on this table, justified:\n-- it converts our single worst query from budget-breaking to compliant.",
            explanation:
              "This exercise is about knowing what an index is for. It removes I/O on rows that don't match; it cannot remove CPU on rows that do. A 6x win that still misses the headline number is a correct, complete result — the engineer who reports '312ms, caching required for 100ms' is more useful than the one who burns two days trying to index their way to a number the budget never asked indexing to hit. Interviewer probe: 'why INCLUDE instead of a three-column key?' INCLUDE columns live only in leaf pages — smaller upper tree, and it documents that user/seconds_read are payload, not search keys.",
          },
          {
            prompt:
              'The books composite. Fix the category+language seq scan with a correctly ordered composite that also serves sort=recent. In the solution, ALSO build it in the wrong order first and show with EXPLAIN why it fails to help the sort.',
            hint: 'Equality columns first (category, language), sort column last (created_at DESC). For the wrong-order demo, lead with the sort column and watch the plan.',
            solution:
              "-- BEFORE:\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM books\nWHERE category = 'hadith' AND language = 'ar'\nORDER BY created_at DESC LIMIT 20;\n--  Limit -> Sort\n--    ->  Seq Scan on books\n--          Filter: (category = 'hadith' AND language = 'ar')\n--          Rows Removed by Filter: 4,610\n--  Execution Time: 6.8 ms\n-- 6.8ms on 5k rows looks harmless — times 31,000 calls it is our #2\n-- aggregate burden, and it degrades linearly as the catalog grows.\n\n-- WRONG ORDER first (sort column leading), to see it fail:\nCREATE INDEX books_wrong_idx ON books (created_at DESC, category, language);\nEXPLAIN ANALYZE SELECT * FROM books\nWHERE category = 'hadith' AND language = 'ar'\nORDER BY created_at DESC LIMIT 20;\n--  Limit\n--    ->  Index Scan using books_wrong_idx on books\n--          Filter: (category = 'hadith' AND language = 'ar')\n--          Rows Removed by Filter: 1,983\n-- The index gives the ORDER BY, but category/language are only\n-- FILTERS: it walks newest-first through ALL categories, discarding\n-- ~99 rows for every 1 it keeps, until it scrapes together 20. For a\n-- rare category+language pair it walks nearly the whole index.\nDROP INDEX books_wrong_idx;\n\n-- RIGHT ORDER — equality, equality, then sort:\n# migration:\nAddIndexConcurrently(\n    model_name='book',\n    index=models.Index(fields=['category', 'language', '-created_at'],\n                       name='books_cat_lang_recent_idx'),\n)\n\n-- AFTER:\n--  Limit\n--    ->  Index Scan using books_cat_lang_recent_idx on books\n--          Index Cond: (category = 'hadith' AND language = 'ar')\n--  Execution Time: 0.09 ms\n-- Both equalities are Index Conds (seeks, not filters); within that\n-- slice, entries are already newest-first. 20 reads, done.\n\n-- Doc note: sort=rating orders by an aggregate annotated from reviews\n-- at query time — no books index can serve that ORDER BY. This index\n-- still provides the filter for that path; making the rating sort\n-- cheap means materializing the value (a later ticket).",
            explanation:
              "The tell in the wrong-order plan is 'Filter' + 'Rows Removed by Filter' under an index scan: the index is being used, but as an expensive substitute for a seq scan, not as a seek. Equality columns first lets the B-tree jump straight to the (hadith, ar) slice, where the third column's ordering makes the sort free. Interviewer probe: 'a query filters on language only — does this index help?' Only via a skip on category (rarely chosen); a leading-column mismatch means mostly no, which is exactly the equality-first, most-selective-access-pattern reasoning from lesson 07.",
          },
          {
            prompt:
              "Implement GET /api/search/?q= end-to-end with pg_trgm: a migration enabling the extension plus the GIN index, and the DRF view. It must survive the typo test — q=bukhory finds 'Sahih al-Bukhari' — inside the 500ms uncached budget.",
            hint: "TrigramExtension and GinIndex(name=..., fields=..., opclasses=['gin_trgm_ops']) are in django.contrib.postgres. For typo tolerance you want similarity (TrigramSimilarity), not just ILIKE '%q%'. Index an expression over title and author, or two indexes.",
            solution:
              "# library/migrations/0009_search_trgm.py\nfrom django.contrib.postgres.operations import TrigramExtension\nfrom django.db import migrations\n\nclass Migration(migrations.Migration):\n    atomic = False\n    dependencies = [('library', '0008_...')]\n    operations = [\n        TrigramExtension(),\n        migrations.RunSQL(\n            sql=\"\"\"CREATE INDEX CONCURRENTLY books_search_trgm_idx\n                   ON books USING gin ((title || ' ' || author_name) gin_trgm_ops);\"\"\",\n            reverse_sql='DROP INDEX CONCURRENTLY IF EXISTS books_search_trgm_idx;',\n        ),\n    ]\n\n# library/views.py\nfrom django.db.models import F, Value\nfrom django.db.models.functions import Concat\nfrom django.contrib.postgres.search import TrigramSimilarity\nfrom rest_framework.generics import ListAPIView\n\nclass BookSearchView(ListAPIView):\n    serializer_class = BookListSerializer\n\n    def get_queryset(self):\n        q = self.request.query_params.get('q', '').strip()\n        if len(q) < 2:\n            return Book.objects.none()\n        haystack = Concat(F('title'), Value(' '), F('author_name'))\n        return (\n            Book.objects\n            .annotate(sim=TrigramSimilarity(haystack, q))\n            .filter(sim__gt=0.1)\n            .order_by('-sim')[:20]\n        )\n\n-- Verify the index is doing the work, and the typo test:\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT id, title FROM books\nWHERE similarity(title || ' ' || author_name, 'bukhory') > 0.1\nORDER BY similarity(title || ' ' || author_name, 'bukhory') DESC LIMIT 20;\n--  ->  Bitmap Index Scan on books_search_trgm_idx\n--  Execution Time: 4.2 ms          <- vs ~9ms seq scan at 5k books,\n--                                     but O(matches) vs O(catalog) as we grow\n-- 'bukhory' shares trigrams (buk, ukh, kho) with 'Bukhari' -> matches.",
            explanation:
              "Three parts had to line up: the extension (TrigramExtension), a GIN index whose expression exactly matches what the query computes — index (title || ' ' || author_name), query the same concatenation, or the planner cannot use it — and a similarity filter, because ILIKE '%bukhory%' is a literal substring test that no index or exact match will save from a typo. The 0.1 threshold and the 2-char minimum are product knobs: raise the threshold and typos stop matching; drop the minimum and single letters match half the catalog. Interviewer probe: 'why not full-text search?' FTS stems words for language-aware matching; it does not fix typos — for short title/author strings with misspellings, trigram similarity is the right tool (lesson 13 draws the line).",
          },
          {
            prompt:
              "Prove an index useless. Candidate from a well-meaning PR: CREATE INDEX ON reviews (rating) — 'for filtering reviews by star rating'. Add it (on a branch), measure the query it claims to serve, show the planner's decision, and write the rejection.",
            setup:
              "-- The query the PR says it serves (a book's 5-star reviews):\nSELECT * FROM reviews\nWHERE book_id = 137 AND rating = 5\nORDER BY vote_count DESC LIMIT 20;",
            hint: 'rating has 5 distinct values over 500k rows. What fraction of the table does rating = 5 match, and what does lesson 07 say the planner does with low-selectivity indexes? Check pg_stat_user_indexes.idx_scan after running realistic traffic.',
            solution:
              "CREATE INDEX reviews_rating_idx ON reviews (rating);  -- the candidate\nANALYZE reviews;\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM reviews\nWHERE book_id = 137 AND rating = 5\nORDER BY vote_count DESC LIMIT 20;\n--  Limit -> Index Scan using reviews_book_votes_idx on reviews\n--        Index Cond: (book_id = 137)\n--        Filter: (rating = 5)\n--  reviews_rating_idx: NOT USED.\n-- The planner had the candidate available and chose the book_id\n-- composite instead. Why: rating = 5 matches ~30% of 500k rows\n-- (150k) — reading 150k index entries then heap-checking each for\n-- book_id would touch vastly more pages than reading one book's\n-- ~100 reviews and discarding the non-5-star ones.\n\n-- Even standalone (WHERE rating = 5, no book filter), the planner\n-- prefers a seq scan: 30% selectivity is far past the ~1-5% zone\n-- where an index beats scanning, per the cost model in lesson 08.\n\n-- Confirm with usage stats after running the API test suite + a\n-- realistic traffic replay:\nSELECT indexrelname, idx_scan\nFROM pg_stat_user_indexes WHERE relname = 'reviews';\n--  reviews_book_votes_idx | 52,411\n--  reviews_rating_idx     | 0        <- pure write tax\n\nDROP INDEX reviews_rating_idx;\n\n-- docs/indexing-decisions.md entry:\n-- REJECTED: reviews(rating). 5 distinct values / 500k rows ->\n-- ~30% selectivity per value; planner never chooses it (idx_scan = 0\n-- under replay). Every review INSERT/vote-triggered UPDATE would pay\n-- for it. The by-rating-within-a-book query is already served by\n-- reviews_book_votes_idx + filter. Revisit only if a rating-only\n-- global query becomes hot — and then as a PARTIAL index (see quiz).",
            explanation:
              "Selectivity is the whole argument: an index is a shortcut to few rows, and rating = 5 is not few. The two pieces of evidence that make the rejection stick are the EXPLAIN showing the planner ignoring it while it exists, and pg_stat_user_indexes showing idx_scan = 0 under real traffic — opinion is debatable, a zero counter is not. Interviewer probe: 'when would a rating index make sense?' As a partial index for a genuinely hot skewed predicate — e.g. WHERE rating >= 4 backing a top-rated widget, small and matching the query's exact WHERE clause — never as a bare B-tree on a 5-value column.",
          },
          {
            prompt:
              'Write the indexing-decisions doc pattern. Create docs/indexing-decisions.md with a template every future index PR must follow, and backfill it with this milestone: the triage table, one entry per added index, and the rejection.',
            hint: 'An entry needs: the query it serves, evidence before, the DDL, evidence after, verdict vs budget, and a revisit condition. The rejected entry follows the same shape — that symmetry is the point.',
            solution:
              "# docs/indexing-decisions.md\n\n## Template (every index PR adds an entry)\n### <index name> — <table>\n- Query served: <endpoint + SQL shape>\n- Evidence before: <EXPLAIN summary: time, buffers, node that hurts>\n- Change: <DDL / migration number, CONCURRENTLY yes/no>\n- Evidence after: <EXPLAIN summary: time, buffers, node that changed>\n- Verdict: <budget met / partially met + what closes the rest>\n- Write tax: <table write rate + why acceptable>\n- Revisit if: <condition that invalidates this decision>\n\n## Milestone 04 entries\n\n### reviews_book_votes_idx — reviews(book_id, vote_count DESC)\n- Query: GET /api/books/{id}/reviews/?sort=top\n- Before: 19ms, 2210 buffers, top-N sort over all of a book's reviews\n- Change: migration 0005, CONCURRENTLY\n- After: 0.14ms, 23 buffers, no Sort node\n- Verdict: 50ms list budget met with 350x headroom\n- Write tax: review writes are low-volume (~500k total) — cheap\n- Revisit if: sort=recent becomes hot enough to want its own composite\n\n### reading_events_user_time_idx — reading_events(user_id, occurred_at)\n- Query: /api/me/streak/, /api/me/progress/\n- Before: 43.7ms, 359 buffers (user's rows scattered over heap)\n- After: 1.2ms, 9 buffers\n- Verdict: budget met\n- Write tax: HOTTEST write table — this + window idx are the only two\n  indexes permitted; any new index here must displace one\n- Revisit if: M9's partitioning changes this table's physical layout\n\n### reading_events_window_idx — reading_events(occurred_at) INCLUDE (user_id, seconds_read)\n- Query: GET /api/leaderboard/\n- Before: 1841ms seq scan of 5M rows\n- After: 312ms index-only scan, Heap Fetches: 0\n- Verdict: <500ms uncached budget met; 100ms is a CACHED budget — M6\n- Write tax: second index on the hot table; justified as the fix for\n  our single worst query\n- Revisit if: caching lands and the uncached path stops being user-facing\n\n### books_cat_lang_recent_idx / books_search_trgm_idx — (as above)\n\n### REJECTED: reviews(rating)\n- Claimed query: reviews filtered by star rating\n- Evidence: ~30% selectivity per value; planner ignores it in EXPLAIN;\n  idx_scan = 0 under traffic replay. Dropped.\n- Revisit if: a global rating-filtered query becomes hot — as a\n  PARTIAL index matching that query's predicate, not a bare B-tree",
            explanation:
              "The template forces every future index through the same gate this milestone built: evidence before, evidence after, cost acknowledged, expiry condition stated. 'Revisit if' is the field teams skip and regret — indexes are decisions made against a workload, and workloads change (M9 will change this one). The rejection entry earning the same format as the additions is what makes the doc trustworthy: it records judgment, not just DDL.",
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Triage by pg_stat_statements total_exec_time before touching anything — mean finds the embarrassing query, total finds the real burden, and a 38ms query called 31,000 times outranks a 1.8s query called 4,200 times.',
          'Every index PR carries a before/after EXPLAIN (ANALYZE, BUFFERS). Buffers falling (2210 → 23) and killer nodes vanishing (the Sort under a LIMIT) are the proof; wall-clock alone is noise.',
          'Column order is the design: equality columns first, sort column next — (book_id, vote_count DESC) turns a read-everything-and-sort into read-20-and-stop, and the reversed order degenerates into an index-shaped seq scan.',
          "An index fixes I/O on non-matching rows, not CPU on matching ones: the leaderboard's covering index took 1.8s to 312ms and can go no further — the SUM still runs. Meeting the 500ms uncached budget and deferring 100ms to caching is the correct answer, not a failure.",
          'reading_events is the hottest write path, so it gets exactly two indexes, each justified against the ingest tax — and the rejected reviews(rating) index (30% selectivity, idx_scan = 0) proves the discipline cuts both ways.',
          "LIKE '%q%' can never use a B-tree and can't survive a typo; pg_trgm's trigram GIN over (title || ' ' || author_name) serves substring and similarity matching from the index — provided the query computes the exact indexed expression.",
          'CREATE INDEX CONCURRENTLY (AddIndexConcurrently, atomic = False) builds without blocking the write path — at the cost of no transaction and a possible INVALID index to clean up. The full zero-downtime discipline arrives in milestone 07.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'In the design review, the tech lead asks: "For WHERE book_id = ? ORDER BY vote_count DESC LIMIT 20, why did you build (book_id, vote_count DESC) and not (vote_count DESC, book_id)? Both columns are in both indexes."',
            options: [
              'The order is cosmetic — the planner rewrites multicolumn indexes to whichever order the query needs',
              "With book_id first, the B-tree seeks directly to one book's slice, where entries are already sorted by vote_count — read 20 and stop. With vote_count first, one book's entries are scattered across the whole index, so the planner must walk globally-by-votes and filter, discarding almost every entry",
              '(vote_count DESC, book_id) would be invalid — DESC is only allowed on the last column of an index',
            ],
            answer: 1,
            explanation:
              'A composite index sorts by column one, then column two within it — order defines what is contiguous. Equality-first means the WHERE becomes a seek and the ORDER BY becomes free within the slice. Sort-column-first is the books_wrong_idx failure from the lab: an Index Scan with "Filter" and huge "Rows Removed by Filter", which is a seq scan wearing an index costume. DESC is legal on any column; the planner can read B-trees backwards but cannot reorder their columns.',
          },
          {
            question:
              'You present the leaderboard fix: covering index, 1841ms → 312ms, index-only scan, Heap Fetches: 0. The PM asks why it still misses the 100ms budget when the plan is "perfect". What is the accurate answer?',
            options: [
              'The index is bloated from the concurrent build — a REINDEX will close the gap',
              'The index eliminated reading 4.58M out-of-window rows, but SUM + GROUP BY over the ~420k in-window rows still executes per request — indexing removes I/O on non-matching rows, not aggregation over matching ones. 100ms is the cached budget; caching the result (milestone 06) is the designed fix',
              'Postgres cannot aggregate from an index-only scan — the query must be rewritten as a materialized view first',
            ],
            answer: 1,
            explanation:
              'This is the boundary of what indexing is for. The scan cost is gone (Heap Fetches: 0, buffers down 14x); what remains is CPU over rows that genuinely match. No index shrinks that — only not running the aggregate per request does, via caching or pre-aggregation. The budget itself encodes this: "100ms cached" was never a promise indexing was supposed to keep. Answering this precisely is the difference between an engineer who measured and one who guessed.',
          },
          {
            question:
              'Product wants a "Top rated reviews" widget: 4–5 star reviews for a book, most-voted first. Given the rejected reviews(rating) index, when would a PARTIAL index be the right shape here?',
            options: [
              'Never — partial indexes were rejected along with the rating index in the lab',
              'If the widget query is hot and always carries the same skewed predicate: CREATE INDEX ... ON reviews (book_id, vote_count DESC) WHERE rating >= 4 indexes only the matching subset — smaller and cheaper to maintain than a full index — but serves only queries whose WHERE clause includes rating >= 4 so the planner can prove containment',
              'A partial index WHERE rating = 5 would also accelerate rating = 3 queries, since the planner interpolates between indexed values',
            ],
            answer: 1,
            explanation:
              "The lab rejected a bare B-tree on a 5-value column — a partial index is a different proposition: it pre-applies the predicate, so the index holds only the widget's rows. The contract cuts both ways: queries must include a predicate the planner can prove implied by the index's WHERE clause, or the index is invisible to them. A rating = 3 query is outside WHERE rating >= 4... containment for rating = 5's index — no interpolation exists. This is the \"index only the rows you query\" pattern from lesson 07, and it is the doc's stated revisit condition.",
          },
          {
            question:
              'A teammate\'s PR adds three more indexes to reading_events — (chapter_id), (occurred_at, chapter_id), and (user_id, chapter_id) — "since we\'re indexing that table anyway." The tech lead asks you to review. What is the correct pushback?',
            options: [
              'Approve — reads vastly outnumber writes on Maktabah (~95%), so read-side indexes are effectively free',
              "reading_events is the exception to the 95%-read profile: it is the product's hottest INSERT path, and every secondary index adds a B-tree write to every event ingest — these three would roughly double-to-triple index-write I/O and WAL on the table. Each must cite a measured slow query it fixes and a budget it meets, or it is pure ingest tax; per the doc, a new index here displaces one, not joins",
              'Reject on syntax: a table can hold at most three secondary indexes before the planner stops considering them',
            ],
            answer: 1,
            explanation:
              'The site-wide read ratio is a distraction — write amplification is per-table, and this table takes every reading event the product generates. The two existing indexes each bought a named budget (streak/progress, leaderboard); these three arrive with no EXPLAIN, no query, no budget. "We\'re indexing that table anyway" is precisely the reasoning the indexing-decisions doc exists to block. There is no planner limit on index count — the limit is what ingest throughput can afford.',
          },
          {
            question:
              "Search works in the demo but a user reports q=bukhory returns nothing, while q=bukhari works. The view uses Book.objects.filter(title__icontains=q). What's wrong, and what is the fix you shipped in the lab?",
            options: [
              "icontains generates ILIKE '%bukhory%' — an exact substring test that no string in the catalog contains, and with a leading wildcard no B-tree could serve anyway. The fix is trigram similarity: pg_trgm extension + GIN index on the searched expression + TrigramSimilarity filtering/ranking, so 'bukhory' matches 'Bukhari' through shared three-character chunks",
              'The B-tree index on title is case-sensitive — switching it to a case-insensitive collation makes icontains typo-tolerant',
              "Full-text search is required: a tsvector column with GIN would stem 'bukhory' to the same lexeme as 'Bukhari'",
            ],
            answer: 0,
            explanation:
              "Two separate failures hide in icontains: performance (leading-wildcard LIKE cannot use a B-tree — every search is a scan) and correctness (a typo is not a substring — no exact matching fixes it). Trigram similarity solves both: the GIN index makes candidate lookup indexed, and similarity scoring makes 'bukhory' ≈ 'bukhari' a match above threshold. Collations affect case, not spelling. FTS stems real words in a language ('mice' → 'mouse'); it does not repair misspellings — lesson 13 draws exactly this line between FTS and pg_trgm.",
          },
          {
            question:
              'Your migration review: a teammate flags that your index migrations set atomic = False and asks why you\'d "give up transactional safety" for a simple CREATE INDEX. What is the trade you actually made?',
            options: [
              'atomic = False is a Django performance flag that skips migration locking — transactional safety is unaffected',
              'Plain CREATE INDEX blocks all writes on the table for the whole build — minutes of failed POST /api/reading-events/ on a 5M-row table. CREATE INDEX CONCURRENTLY avoids that lock but cannot run inside a transaction, hence atomic = False; the accepted costs are a slower build and, on failure, a leftover INVALID index that serves no reads while taxing every write until you drop and retry',
              'CONCURRENTLY is only needed on replicas; on a single-node beta database plain CREATE INDEX takes no locks',
            ],
            answer: 1,
            explanation:
              'The trade is availability of the write path during DDL versus transactional rollback of the migration. On the hottest-insert table, blocking writes for a multi-minute build is a user-facing outage — the ticket mandates CONCURRENTLY precisely to build the habit before milestone 07 raises the stakes. The failure mode is the part reviewers must know: check pg_index.indisvalid after every concurrent build, because an INVALID index is the worst of both worlds — full write tax, zero read benefit. Plain CREATE INDEX takes the same lock on one node or twenty.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
