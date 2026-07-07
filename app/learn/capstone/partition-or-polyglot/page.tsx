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
  title: 'Capstone 09 — Partition or Go Polyglot',
  description:
    'The capstone finale: reading_events is projected to hit 100M rows a year. Partition it in Postgres, prototype it in MongoDB, and write the decision memo that picks one — with the trigger metrics that would flip it.',
};

export default function PartitionOrPolyglotPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 09"
        title="Partition or Go Polyglot"
        intro="Last milestone of the project, and it's the big one. We're at 50k DAU and growth says reading_events crosses 100 million rows within a year. The symptoms are already here: autovacuum on that table runs for most of an hour, its indexes no longer fit in memory alongside the hot book/review working set, and the analytics queries we run against it drag down the OLTP path everything else depends on. I don't want code first this time — I want an engineering decision. Keep events in Postgres with partitioning, or move them to MongoDB? Prototype both. Write the memo. Pick one and defend it."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>Ticket 9 — The reading_events endgame.</strong>{' '}
          <em>
            As the engineering team, we need a sustainable home for reading telemetry before it hits
            100M rows/year, so that the append-only firehose stops degrading the read-heavy product
            it exists to measure.
          </em>{' '}
          This ticket has three parts, and the third is the deliverable I actually care about.
        </p>
        <p>Acceptance criteria — Part 1, Postgres:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <code>reading_events</code> converted to a table partitioned by <strong>month</strong>{' '}
            (native RANGE partitioning on <code>occurred_at</code>) — on the live 5M-row table, with
            zero downtime.
          </li>
          <li>
            Partition pruning <strong>proven with EXPLAIN</strong> on the streak and progress
            queries — not asserted, proven.
          </li>
          <li>
            An automated lifecycle: create next month&apos;s partition ahead of time, detach and
            archive months older than 12. Runnable as a management command on a schedule.
          </li>
        </ul>
        <p>Part 2, MongoDB prototype:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Events written to a <code>reading_events</code> collection designed with the{' '}
            <strong>bucket pattern</strong> (or a justified alternative — justify it in the memo).
          </li>
          <li>
            <strong>ESR-ordered indexes</strong> covering the streak, progress, and leaderboard
            queries.
          </li>
          <li>
            An aggregation pipeline that replaces the weekly leaderboard source and matches the
            existing <code>GET /api/leaderboard/?period=week</code> contract.
          </li>
          <li>
            Dual-write behind a <strong>feature flag</strong>, plus a resumable backfill script for
            the 5M existing rows.
          </li>
        </ul>
        <p>Part 3, the decision:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            A <strong>one-page memo</strong>: workload analysis, operational cost of each option,
            consistency needs, what each option forecloses — and a recommendation with the metrics
            that would reverse it.
          </li>
        </ul>
        <p>
          Constraints: the API contract does not change — <code>POST /api/reading-events/</code>{' '}
          (still retried by clients!), <code>/api/me/streak/</code>, <code>/api/me/progress/</code>,{' '}
          <code>/api/leaderboard/</code> all keep their shapes and budgets. And the dual-write must
          never fail a user request because Mongo hiccuped.
        </p>
      </ConceptBlock>

      <ConceptBlock title="First: recognize which story you're in">
        <p>
          Before you touch either database, name the workload. Someone in the planning meeting will
          say &quot;sharding&quot; and someone else will say &quot;just move it all to Mongo&quot; —
          and{' '}
          <Link href="/learn/databases/scaling-real-world" className="text-primary underline">
            Scaling in the Real World
          </Link>{' '}
          gave you the map for exactly this conversation. Run the &quot;which story is yours&quot;
          test: <code>reading_events</code> is{' '}
          <strong>append-mostly time-series where 99% of reads hit the last 90 days</strong> —
          streaks look at recent days, progress at recent chapters, the leaderboard at this week.
          Old months are read almost never. That is the Quran-app profile, the
          tiering-and-partitioning story — it is <strong>not</strong> Discord. Discord&apos;s
          problem was a trillions-row workload that genuinely mismatched every general-purpose
          store; ours is one enormous table crowding out its neighbors on a database that is
          otherwise fine. The 100M-row projection puts us right at the threshold where{' '}
          <Link href="/learn/databases/scaling" className="text-primary underline">
            lesson 10 — Scaling
          </Link>{' '}
          said partitioning starts paying rent. So Part 1 is not busywork before the exciting Mongo
          part: partitioned Postgres is the incumbent, and the memo has to beat it, not strawman it.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Part 1: partitioning a live table is an expand/contract move">
        <p>
          Here&apos;s the part nobody warns you about: Postgres cannot convert an existing table to
          a partitioned one in place. <code>PARTITION BY</code> is decided at{' '}
          <code>CREATE TABLE</code> time. So &quot;partition reading_events&quot; on a live 5M-row
          table is really a <strong>table migration</strong> — and you already own this skill from
          milestone 07. Same choreography, new destination: <strong>expand</strong> (create{' '}
          <code>reading_events_v2</code>, partitioned, with a trigger mirroring every new insert),{' '}
          <strong>backfill</strong> (copy history in batches, throttled, resumable),{' '}
          <strong>verify</strong> (row counts and checksums per month), <strong>contract</strong>{' '}
          (one transaction that drops the trigger and swaps the names). The rename swap holds an
          ACCESS EXCLUSIVE lock for milliseconds — with a <code>lock_timeout</code> so it fails fast
          instead of queueing behind a long transaction, exactly the discipline from the migrations
          milestone. One Django-specific wrinkle: the model doesn&apos;t change at all — same
          fields, same table name at the end — so the migration is pure <code>RunSQL</code> wrapped
          in <code>SeparateDatabaseAndState</code> with empty state operations. Django&apos;s
          picture of the world stays identical while the physical layout underneath changes
          completely.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The gotcha that bites this exact table">
        <p>
          Milestone 05 added <code>idempotency_key</code> with a <code>UNIQUE</code> constraint so
          retried <code>POST /api/reading-events/</code> calls can&apos;t double-count a user&apos;s
          streak. On a partitioned table that constraint is illegal:{' '}
          <strong>every unique constraint must include the partition key</strong>, because indexes
          are per-partition and Postgres has no global index to enforce uniqueness across months. So{' '}
          <code>UNIQUE (idempotency_key)</code> must become{' '}
          <code>UNIQUE (idempotency_key, occurred_at)</code> — and you owe the memo a sentence on
          what that weakens. The honest answer: almost nothing, <em>for this table</em>. A retry
          resends the same payload with the same <code>occurred_at</code>, so the duplicate lands in
          the same partition and still collides. What you lose is protection against the same key
          with two <em>different</em> timestamps — which is not a retry, it&apos;s a client bug, and
          the app-level check catches it. The primary key pays the same tax:{' '}
          <code>PRIMARY KEY (id)</code> becomes <code>PRIMARY KEY (id, occurred_at)</code>. And
          prove pruning while you&apos;re here: EXPLAIN the streak query and count the partitions in
          the plan. If every month shows up, someone wrapped <code>occurred_at</code> in a function
          — <code>date_trunc</code> is the usual suspect — and pruning silently died.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Part 2: the Mongo schema debate — one doc per event, or a daily bucket?">
        <p>
          The naive translation is one document per event — 100M tiny documents a year, each with
          its own <code>_id</code>, its own index entries, its own overhead. The alternative is the{' '}
          <strong>bucket pattern</strong> from{' '}
          <Link href="/learn/nosql/mongodb-fundamentals" className="text-primary underline">
            MongoDB Fundamentals
          </Link>
          : one document per <strong>user per day</strong>, holding that day&apos;s events in an
          array plus pre-aggregated <code>total_ms</code> and a count. Look at what the readers
          actually ask: the streak query asks &quot;which days did user X read?&quot; — that&apos;s{' '}
          <em>one bucket per day</em> instead of dozens of event rows. Progress asks &quot;how long
          on which chapters recently?&quot; — a handful of buckets. The leaderboard sums{' '}
          <code>duration_ms</code> per user per week — with per-bucket <code>total_ms</code>,
          that&apos;s summing ~7 small numbers per user instead of hundreds of events. Buckets cut
          document count ~40× at our volume and turn every hot query into a short indexed range over
          daily documents. The cost: writes become upserts with <code>$push</code>/<code>$inc</code>{' '}
          instead of plain inserts, and an unbounded-day pathology (a bot posting events all day)
          needs a bucket-size cap. Pick the bucket — but the lab makes you build both shapes so the
          memo can compare honestly. Then order the indexes by <strong>ESR</strong> — Equality,
          Sort, Range — from{' '}
          <Link href="/learn/nosql/mongodb-queries-indexes" className="text-primary underline">
            MongoDB Queries &amp; Indexes
          </Link>
          : the streak/progress index is <code>{'{ user_id: 1, day: -1 }'}</code> (equality on user,
          sort/range on day); the leaderboard has no equality at all, so its index leads with the
          range: <code>{'{ day: 1 }'}</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="What leaving Postgres actually costs — and why events can afford it">
        <p>
          Run the{' '}
          <Link href="/learn/nosql/sql-vs-nosql" className="text-primary underline">
            SQL vs NoSQL decision framework
          </Link>{' '}
          on this table and notice what falls out. What you lose crossing the wire: the FK to{' '}
          <code>chapters</code> (Mongo will happily store an event for a chapter that doesn&apos;t
          exist — validation moves into the app), transactions spanning events and anything
          relational, and ad-hoc SQL over event history (every new question becomes an aggregation
          pipeline). Now ask how much of that <code>reading_events</code> ever used. The answer from
          eight milestones of code: almost none. Events are never joined in a hot path —
          they&apos;re aggregated per user. No transaction couples an event insert to a review or a
          vote; the write path is fire-and-forget telemetry with idempotency handling retries. The
          FK to chapters is validation, not a query dependency.{' '}
          <strong>
            Events are already decoupled — which is precisely why they&apos;re the one table in
            Maktabah that&apos;s even a candidate.
          </strong>{' '}
          Try the same analysis on <code>reviews</code> and it fails instantly: reviews join to
          users and books on every list endpoint, and vote counting is transactional with{' '}
          <code>review_votes</code>. That&apos;s the polyglot lesson in one table: you don&apos;t
          migrate databases, you migrate <em>workloads</em>, and only the ones whose shape stopped
          matching.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The migration plan, if the memo picks Mongo">
        <p>
          The prototype must include the plan even if we never execute it — a recommendation without
          a migration path is a wish. It&apos;s the same phased shape as{' '}
          <Link href="/learn/nosql/mongodb-at-scale" className="text-primary underline">
            MongoDB at Scale
          </Link>
          &apos;s dual-write rename, scaled up to a store: <strong>phase 1, dual-write</strong> —
          the flag on, every event lands in Postgres (still the source of truth) and is mirrored to
          Mongo after commit; a Mongo failure is logged with the full payload, never surfaced to the
          client. <strong>Phase 2, backfill</strong> — a batch job walks the 5M Postgres rows in id
          order, folds them into daily buckets, and upserts idempotently so it can be killed and
          resumed. <strong>Phase 3, verify</strong> — per-day event counts and seconds-read sums
          compared across both stores, plus a replay of the logged dual-write failures; you cut over
          on numbers, not vibes. <strong>Phase 4, cutover</strong> — reads flip endpoint by endpoint
          (leaderboard first: aggregate-only and cache-backed, so cheapest to roll back), and
          Postgres writes stop only after a full retention window of clean parity. Every phase has a
          rollback that is &quot;turn the flag off.&quot;
        </p>
      </ConceptBlock>

      <ConceptBlock title="The memo: how staff engineers write this down">
        <p>
          One page, five sections, no hedging. <strong>Workload analysis</strong>: what the table is
          (append-only, 95%-read product but this table is the write firehose, 99% of reads in the
          last 90 days), with the measurements from Parts 1 and 2 attached.{' '}
          <strong>Options considered</strong>: partitioned Postgres and Mongo-with-buckets, each
          described at its strongest. <strong>Operational cost</strong>: what each adds to the
          on-call surface — a lifecycle command vs an entire second database with its own backups,
          monitoring, upgrade cadence, and failure modes. <strong>What each forecloses</strong>:
          partitioning keeps SQL and transactions but caps you at one machine&apos;s write
          throughput; Mongo buys horizontal ingest and schema freedom but exits SQL, FKs, and shared
          transactions permanently. <strong>Recommendation with reversal triggers</strong> — the
          section that separates a memo from an opinion: name the concrete metrics that would flip
          the decision, so the team six months from now re-decides on evidence instead of
          re-litigating on taste. You&apos;ll write the full memo in the lab; the reference solution
          takes a position.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="reading_events at 100M rows/year — the two options at their strongest"
        columns={['Question', 'Partitioned Postgres', 'MongoDB (bucket pattern)']}
        rows={[
          [
            'Ingest ceiling',
            'One primary’s write throughput — plenty for ~275k events/day, finite',
            'Horizontal from day one; sharding by user_id is table stakes, not a project',
          ],
          [
            'Streak / progress / leaderboard',
            'Prune to 1–3 monthly partitions; SQL + indexes you already have',
            'Short indexed scans over daily buckets; leaderboard is a 4-stage pipeline',
          ],
          [
            'Consistency & integrity',
            'FK to chapters, UNIQUE idempotency (with partition key), shared transactions',
            'App-enforced validation; idempotency via $addToSet; no cross-store transactions',
          ],
          [
            'Operational surface',
            'One new management command on the existing on-call surface',
            'A second store: backups, monitoring, upgrades, drivers, expertise',
          ],
          [
            'Archival',
            'DETACH + COPY + DROP — metadata-speed, already automated in Part 1',
            'TTL indexes or archive collections; Atlas Online Archive if managed',
          ],
          [
            'What it forecloses',
            'Nothing yet — Mongo remains available later, and Part 2 is the rehearsal',
            'SQL over events, ad-hoc analyst queries, FK enforcement — permanently',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'Classify the workload before picking a tool: reading_events is append-only time-series with reads concentrated in the last 90 days — the partition-and-tier profile, not the change-your-database profile.',
          'Postgres cannot partition a table in place — converting a live table is an expand/contract migration: new partitioned table, trigger dual-write, batched backfill, verify, millisecond rename swap.',
          'Every unique constraint on a partitioned table must include the partition key: UNIQUE(idempotency_key) becomes UNIQUE(idempotency_key, occurred_at) — still catches real retries, since a retry carries the same timestamp.',
          'Events are the only migration candidate in Maktabah because they are already decoupled: never joined in a hot path, no shared transactions, FK used only for validation. Reviews fail every one of those tests.',
          'The bucket pattern (one doc per user per day, pre-aggregated totals) cuts document count ~40× and turns streak/progress/leaderboard into short indexed scans — at the cost of upsert writes and a bucket-size cap.',
          'A dual-write is only trustworthy if every Mongo failure is logged with the full payload and replayed before cutover — and a decision memo is only trustworthy if it names the metrics that would reverse it.',
        ]}
      />

      <PracticeLab
        title="The work"
        intro="Do these in order — Part 1 (exercises 1–3), Part 2 (4–6), then the memo. Everything runs against your Maktabah repo at seed volume: 5M reading_events, 20k users. Attempt each before revealing; the memo especially — write yours before reading mine."
        exercises={[
          {
            prompt:
              'Convert reading_events to a monthly-partitioned table with zero downtime, using the expand/contract choreography from milestone 07. Deliverables: the Django migration that creates the partitioned table and the mirror trigger (SeparateDatabaseAndState — the model is unchanged), the batched backfill command, and the swap migration. Remember the primary key and the idempotency_key constraint both need the partition key now.',
            setup:
              '-- current table (post milestone 07):\n-- reading_events(id bigserial PK, user_id FK, chapter_id FK,\n--                occurred_at timestamptz NOT NULL, duration_ms bigint,\n--                idempotency_key uuid UNIQUE)\n-- 5M rows, live traffic on POST /api/reading-events/',
            hint: 'Three steps, three deploys: (1) create reading_events_v2 PARTITION BY RANGE (occurred_at) plus an AFTER INSERT trigger on the old table mirroring rows in; (2) backfill old rows in id-ordered batches with ON CONFLICT DO NOTHING; (3) one transaction with a lock_timeout: drop trigger, rename both tables. Django never notices — same table name, same model.',
            solution:
              "# --- migration 1: expand (library/migrations/0012_partition_events_expand.py)\nfrom django.db import migrations\n\nSQL_EXPAND = '''\nCREATE TABLE reading_events_v2 (\n    id              bigint      NOT NULL DEFAULT nextval('reading_events_id_seq'),\n    user_id         bigint      NOT NULL REFERENCES auth_user (id),\n    chapter_id      bigint      NOT NULL REFERENCES chapters (id),\n    occurred_at     timestamptz NOT NULL,\n    duration_ms    integer     NOT NULL,\n    idempotency_key uuid        NOT NULL,\n    PRIMARY KEY (id, occurred_at),                      -- partition key required\n    UNIQUE (idempotency_key, occurred_at)               -- partition key required\n) PARTITION BY RANGE (occurred_at);\n\n-- children covering seeded history + a default catch-all\nCREATE TABLE reading_events_2026_05 PARTITION OF reading_events_v2\n    FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');\nCREATE TABLE reading_events_2026_06 PARTITION OF reading_events_v2\n    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');\nCREATE TABLE reading_events_2026_07 PARTITION OF reading_events_v2\n    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');\nCREATE TABLE reading_events_default PARTITION OF reading_events_v2 DEFAULT;\n-- (create one per seeded month — script it from min/max occurred_at)\n\n-- parent-level index -> auto-created on every child, current and future\nCREATE INDEX ON reading_events_v2 (user_id, occurred_at DESC);\n\n-- mirror every new write into v2\nCREATE OR REPLACE FUNCTION mirror_reading_events() RETURNS trigger AS $f$\nBEGIN\n    INSERT INTO reading_events_v2\n        (id, user_id, chapter_id, occurred_at, duration_ms, idempotency_key)\n    VALUES (NEW.id, NEW.user_id, NEW.chapter_id, NEW.occurred_at,\n            NEW.duration_ms, NEW.idempotency_key)\n    ON CONFLICT DO NOTHING;\n    RETURN NEW;\nEND $f$ LANGUAGE plpgsql;\n\nCREATE TRIGGER trg_mirror_events AFTER INSERT ON reading_events\n    FOR EACH ROW EXECUTE FUNCTION mirror_reading_events();\n'''\n\nclass Migration(migrations.Migration):\n    dependencies = [('library', '0011_reading_event_idempotency')]\n    operations = [\n        migrations.SeparateDatabaseAndState(\n            state_operations=[],          # Django's model state: untouched\n            database_operations=[migrations.RunSQL(SQL_EXPAND)],\n        ),\n    ]\n\n# --- backfill command (library/management/commands/backfill_partitioned_events.py)\nimport time\nfrom django.core.management.base import BaseCommand\nfrom django.db import connection\n\nclass Command(BaseCommand):\n    def handle(self, *args, **opts):\n        last_id, batch = 0, 50_000\n        while True:\n            with connection.cursor() as cur:\n                cur.execute(\n                    '''INSERT INTO reading_events_v2\n                       SELECT id, user_id, chapter_id, occurred_at,\n                              duration_ms, idempotency_key\n                       FROM reading_events\n                       WHERE id > %s ORDER BY id LIMIT %s\n                       ON CONFLICT DO NOTHING\n                       RETURNING id''',\n                    [last_id, batch],\n                )\n                rows = cur.fetchall()\n            if not rows:\n                break\n            last_id = rows[-1][0]\n            self.stdout.write(f'backfilled through id {last_id}')\n            time.sleep(0.2)          # throttle: don't starve OLTP\n\n# --- migration 2: contract (after verifying counts match)\nSQL_SWAP = '''\nSET lock_timeout = '2s';\nBEGIN;\nDROP TRIGGER trg_mirror_events ON reading_events;\nALTER TABLE reading_events RENAME TO reading_events_old;\nALTER TABLE reading_events_v2 RENAME TO reading_events;\nALTER SEQUENCE reading_events_id_seq OWNED BY reading_events.id;\nCOMMIT;\n'''\n# reading_events_old is dropped a week later, once nothing misses it.",
            explanation:
              "The trigger makes the new table current from the moment it exists; the backfill fills in history idempotently (ON CONFLICT DO NOTHING means re-running a batch is safe); the swap is two renames inside one transaction holding ACCESS EXCLUSIVE for milliseconds — and lock_timeout ensures that if a long transaction is holding the table, the swap fails fast and you retry, instead of queueing every request behind you. SeparateDatabaseAndState is the honest way to tell Django 'the physical layout changed, the model didn't.' An interviewer will probe: why keep the same sequence? Because the trigger copies NEW.id — both tables must draw from one id space or the swap creates collisions. And why AFTER INSERT, not BEFORE? The mirror must see the row exactly as committed, defaults applied.",
          },
          {
            prompt:
              'Prove pruning: EXPLAIN the streak query (last 30 days of one user) against the partitioned table and confirm only the relevant partitions appear. Then break it the way it actually breaks in code review — wrap occurred_at in date_trunc — and show every partition being scanned. Paste both plans in the ticket.',
            setup: '-- uses the partitioned reading_events from exercise 1',
            hint: 'Pruning needs the raw partition key in the WHERE clause. Compare occurred_at >= now() - interval ‘30 days’ against date_trunc(‘day’, occurred_at) >= ... and count child scans in each plan.',
            solution:
              "EXPLAIN (ANALYZE, BUFFERS)\nSELECT occurred_at::date AS day, sum(duration_ms)\nFROM reading_events\nWHERE user_id = 1234\n  AND occurred_at >= now() - interval '30 days'\nGROUP BY 1 ORDER BY 1 DESC;\n\n--  GroupAggregate\n--    ->  Index Scan using reading_events_2026_07_user_id_occurred_at_idx\n--          on reading_events_2026_07 reading_events_1 ...\n--    ->  Index Scan using reading_events_2026_06_user_id_occurred_at_idx\n--          on reading_events_2026_06 reading_events_2 ...\n-- TWO partitions scanned (the 30-day window spans a month boundary).\n-- 2026_05 and reading_events_default: pruned, absent from the plan.\n\n-- now break it:\nEXPLAIN\nSELECT count(*) FROM reading_events\nWHERE user_id = 1234\n  AND date_trunc('day', occurred_at) >= date_trunc('day', now()) - interval '30 days';\n\n-- plan shows an Index Scan (or worse) on EVERY partition,\n-- including reading_events_default. Pruning is gone.",
            explanation:
              "The casted plan is the one to memorize: date_trunc over the partition key is a stable — not immutable — expression, so the planner can't map the predicate onto partition bounds at plan time and must open every child. Note the ::date in the SELECT list is harmless — only the WHERE clause drives pruning. The insidious part is that the broken query still returns correct results and is still 'indexed', so nothing pages you until the table is 20× bigger. The interviewer follow-up: how do you guard this? An EXPLAIN assertion in CI on the three hot queries — the plan must name at most N partitions — same idea as the query-count budget from milestone 03.",
          },
          {
            prompt:
              'Write the monthly lifecycle as a management command: create next month’s partition ahead of time (so inserts never hit the DEFAULT partition), and detach + archive + drop any partition older than 12 months. It must be idempotent — running it twice in a day changes nothing the second time.',
            hint: 'CREATE TABLE IF NOT EXISTS ... PARTITION OF handles creation idempotently. For retirement: DETACH PARTITION CONCURRENTLY (cannot run inside a transaction block), COPY the standalone table out, then DROP. Derive partition names from a date format, not a hardcoded list.',
            solution:
              "# library/management/commands/roll_event_partitions.py\nfrom datetime import date\n\nfrom dateutil.relativedelta import relativedelta\nfrom django.core.management.base import BaseCommand\nfrom django.db import connection\n\nRETENTION_MONTHS = 12\n\ndef month_bounds(d):\n    start = d.replace(day=1)\n    return start, start + relativedelta(months=1)\n\ndef part_name(start):\n    return f'reading_events_{start:%Y_%m}'\n\nclass Command(BaseCommand):\n    help = 'Create next month partition; detach+archive months past retention.'\n\n    def handle(self, *args, **opts):\n        today = date.today()\n\n        # 1. create next month ahead of time (idempotent)\n        nxt, nxt_end = month_bounds(today + relativedelta(months=1))\n        with connection.cursor() as cur:\n            cur.execute(\n                f'''CREATE TABLE IF NOT EXISTS {part_name(nxt)}\n                    PARTITION OF reading_events\n                    FOR VALUES FROM (%s) TO (%s)''',\n                [nxt, nxt_end],\n            )\n        self.stdout.write(f'ensured partition {part_name(nxt)}')\n\n        # 2. retire everything past retention\n        cutoff, _ = month_bounds(today - relativedelta(months=RETENTION_MONTHS))\n        with connection.cursor() as cur:\n            cur.execute(\n                '''SELECT c.relname\n                   FROM pg_inherits i\n                   JOIN pg_class c ON c.oid = i.inhrelid\n                   WHERE i.inhparent = 'reading_events'::regclass\n                     AND c.relname ~ '^reading_events_\\\\d{4}_\\\\d{2}$'\n                     AND to_date(right(c.relname, 7), 'YYYY_MM') < %s''',\n                [cutoff],\n            )\n            stale = [r[0] for r in cur.fetchall()]\n\n        for name in stale:\n            # DETACH CONCURRENTLY refuses to run in a transaction block;\n            # Django is in autocommit here — just never wrap this in atomic().\n            with connection.cursor() as cur:\n                cur.execute(\n                    f'ALTER TABLE reading_events DETACH PARTITION {name} CONCURRENTLY'\n                )\n                cur.execute(f\"COPY {name} TO '/archive/{name}.csv' CSV HEADER\")\n                cur.execute(f'DROP TABLE {name}')\n            self.stdout.write(f'archived and dropped {name}')\n\n# schedule (host cron or a celery beat task):\n# 0 3 1 * *  docker compose exec web \\\n#            python manage.py roll_event_partitions",
            explanation:
              "Two failure modes this design closes. First, the 3 AM page every partitioning team gets once: the month rolls over, no partition exists, and inserts either error or silently pile into DEFAULT where nothing prunes them — creating next month on the 1st (of the month before) means there is always a landing zone. Second, retirement as DELETE: on 8M rows/month that's hours of dead tuples and a vacuum storm; DETACH + DROP is metadata-speed, and CONCURRENTLY (PG14+) avoids blocking readers during the detach. Monitoring belongs with this command: alert if reading_events_default is ever non-empty — rows there mean a client sent an out-of-range timestamp or the cron died. In production you'd reach for pg_partman; writing it once by hand is how you understand what pg_partman is automating.",
          },
          {
            prompt:
              'Part 2 begins. Design the MongoDB reading_events collection with the bucket pattern — one document per user per day — and create the ESR-ordered indexes for the streak, progress, and leaderboard queries. Deliver it as a mongosh script, with one comment per index naming its E, S, and R parts. Also sketch the rejected per-event-document shape so the memo can compare.',
            hint: 'Bucket _id can encode user and day ("1234:2026-07-04") for free uniqueness. Writes are upserts: $push the event, $inc the totals, $setOnInsert the identity fields. Streak/progress: equality on user_id, sort/range on day. Leaderboard: no equality at all — where does the range field go?',
            solution:
              '// mongosh — reading_events bucket collection\nuse maktabah\n\n// REJECTED shape, for the memo: one doc per event (~100M docs/yr)\n// { user_id: 1234, chapter_id: 88231, occurred_at: ISODate(...),\n//   duration_ms: 300, idem: UUID("...") }\n// -> 100M _id index entries, 100M (user_id, occurred_at) entries,\n//    streak query touches ~dozens of docs per day instead of 1.\n\n// CHOSEN shape: one bucket per user per day\ndb.createCollection("reading_events")\n// {\n//   _id: "1234:2026-07-04",          // user:day — uniqueness for free\n//   user_id: 1234,\n//   day: ISODate("2026-07-04"),\n//   n: 17,                            // events in bucket\n//   total_ms: 5400,              // pre-aggregated for leaderboard\n//   chapters: { "88231": 3600, "88232": 1800 },  // per-chapter totals\n//   events: [ { chapter_id: 88231, at: ISODate(...), s: 300,\n//               idem: UUID("...") }, ... ]\n// }\n\n// the write (from the API, shown here in mongosh form):\ndb.reading_events.updateOne(\n  { _id: "1234:2026-07-04", n: { $lt: 500 } },      // bucket-size cap\n  {\n    $setOnInsert: { user_id: 1234, day: ISODate("2026-07-04") },\n    $addToSet: { events: { chapter_id: 88231, at: ISODate("2026-07-04T09:12:00Z"),\n                           s: 300, idem: UUID("6f1c...") } },  // idempotent retry\n    $inc: { n: 1, total_ms: 300, "chapters.88231": 300 },\n  },\n  { upsert: true }\n)\n\n// --- indexes, ESR order ---\n\n// streak + progress: "user 1234, most recent N days"\n// E: user_id (equality) · S: day (sort, descending reads) · R: day (range)\ndb.reading_events.createIndex({ user_id: 1, day: -1 })\n\n// leaderboard: "all users, day in [monday, sunday]"\n// E: none · S: none usable (sort is on a computed sum) · R: day\n// -> range field leads because nothing outranks it\ndb.reading_events.createIndex({ day: 1 })\n\n// retention without a lifecycle command: TTL, 12 months\ndb.reading_events.createIndex({ day: 1 }, { expireAfterSeconds: 31536000, name: "day_ttl" })\n// note: a field can carry both indexes only with distinct names; in practice\n// keep { day: 1 } and let the TTL monitor use it — shown separately for clarity.',
            explanation:
              "The bucket earns its keep on arithmetic: ~275k events/day across ~20k active readers is ~14 events per user-day, so buckets cut the collection from 100M docs/year to ~2.5M — index sizes shrink proportionally, which was the original complaint against Postgres. $addToSet on the event subdocument (which includes idem) makes client retries idempotent without a unique index — the retried payload is byte-identical, so the set swallows it. The n < 500 cap in the filter is the guard against the unbounded-array pathology: a runaway client overflows into a second bucket (append a suffix to _id on cap-miss) instead of growing one document past the 16MB limit. The interviewer probe: why does the leaderboard index lead with the range field, violating the ESR mnemonic's letter? Because ESR is a priority order, not a mandate — with no equality predicate and a sort on a computed aggregate, day is the only indexable term. Knowing when the mnemonic degenerates is the actual skill.",
          },
          {
            prompt:
              'Write the aggregation pipeline that replaces the weekly leaderboard source: top 10 readers by total seconds read for a given ISO week, matching GET /api/leaderboard/?period=week — which returns username, total seconds, and rank. Usernames live in Postgres. Handle that.',
            setup:
              '-- current Postgres source (milestone 06 caches it for 5 min):\n-- SELECT u.username, sum(e.duration_ms) AS total\n-- FROM reading_events e JOIN auth_user u ON u.id = e.user_id\n-- WHERE e.occurred_at >= %(week_start)s AND e.occurred_at < %(week_end)s\n-- GROUP BY u.username ORDER BY total DESC LIMIT 10;',
            hint: 'Four stages: $match the day range, $group summing total_ms by user_id, $sort, $limit. The username join cannot happen in Mongo — the users are in Postgres. Where does the join go, and why is it cheap here?',
            solution:
              '// the pipeline (buckets make this cheap: it sums pre-aggregated\n// per-day totals, never touching the events arrays)\ndb.reading_events.aggregate([\n  { $match: { day: { $gte: ISODate("2026-06-29"),      // Monday\n                     $lt:  ISODate("2026-07-06") } } }, // next Monday\n  { $group: { _id: "$user_id", total_ms: { $sum: "$total_ms" } } },\n  { $sort: { total_ms: -1 } },\n  { $limit: 10 },\n])\n\n# the view (library/views.py) — the "join" moves to the app:\nfrom django.contrib.auth.models import User\n\nclass LeaderboardView(APIView):\n    def get(self, request):\n        week_start, week_end = iso_week_bounds(request.query_params.get("period", "week"))\n        rows = list(mongo.maktabah.reading_events.aggregate([\n            {"$match": {"day": {"$gte": week_start, "$lt": week_end}}},\n            {"$group": {"_id": "$user_id",\n                        "total_ms": {"$sum": "$total_ms"}}},\n            {"$sort": {"total_ms": -1}},\n            {"$limit": 10},\n        ]))\n        # one Postgres query for 10 usernames — the polyglot join\n        names = dict(\n            User.objects.filter(id__in=[r["_id"] for r in rows])\n                        .values_list("id", "username")\n        )\n        return Response([\n            {"rank": i + 1,\n             "username": names[r["_id"]],\n             "total_ms": r["total_ms"]}\n            for i, r in enumerate(rows)\n        ])\n# same 5-minute cache-aside wrapper from milestone 06 goes around all of it.',
            explanation:
              "Two things make this pipeline honest. First, it never unwinds the events arrays — the bucket's pre-aggregated total_ms means the $group sums one number per user-day, so a week is ~7 documents per active reader scanned via the { day: 1 } index. Second, the username join happens in Python over exactly 10 ids — this is the polyglot tax, and here it's one indexed Postgres query, which is why the leaderboard is the safest endpoint to cut over first. The interviewer probe: what happens at 500k users when even $group over a week is heavy? You pre-aggregate another level (a weekly summary collection maintained by the write path or a change stream) — the same materialized-view instinct from milestone 04, expressed in Mongo.",
          },
          {
            prompt:
              'Wire the dual-write behind a feature flag and write the backfill script. Requirements: the flag is env-driven (off by default); a Mongo failure must never fail the user’s POST — it logs the full event payload for replay; the write happens only after the Postgres transaction commits; the backfill walks all 5M Postgres rows into buckets, is resumable, and reports progress.',
            hint: 'transaction.on_commit is the hook that guarantees Postgres committed first. For the backfill: iterate in id order, group rows into (user_id, day) buckets in memory per batch, and reuse the same upsert as the live write path so backfill and dual-write can run simultaneously without conflict.',
            solution:
              '# config/settings.py\nEVENTS_DUAL_WRITE = env.bool("EVENTS_DUAL_WRITE", default=False)\n\n# library/events_mirror.py\nimport logging\n\nfrom django.conf import settings\nfrom pymongo import MongoClient\nfrom pymongo.errors import PyMongoError\n\nlog = logging.getLogger("events.dual_write")\n_client = MongoClient(settings.MONGO_URL, serverSelectionTimeoutMS=2000)\n_buckets = _client.maktabah.reading_events\n\ndef mirror_event(event):\n    """Upsert one event into its daily bucket. Never raises."""\n    day = event.occurred_at.date()\n    try:\n        _buckets.update_one(\n            {"_id": f"{event.user_id}:{day}", "n": {"$lt": 500}},\n            {\n                "$setOnInsert": {"user_id": event.user_id, "day": str(day)},\n                "$addToSet": {"events": {\n                    "chapter_id": event.chapter_id,\n                    "at": event.occurred_at,\n                    "s": event.duration_ms,\n                    "idem": str(event.idempotency_key),\n                }},\n                "$inc": {"n": 1, "total_ms": event.duration_ms,\n                          f"chapters.{event.chapter_id}": event.duration_ms},\n            },\n            upsert=True,\n        )\n    except PyMongoError:\n        # the contract: log EVERYTHING needed to replay, fail NOTHING\n        log.exception(\n            "dual-write miss id=%s user=%s chapter=%s at=%s s=%s idem=%s",\n            event.id, event.user_id, event.chapter_id,\n            event.occurred_at.isoformat(), event.duration_ms,\n            event.idempotency_key,\n        )\n\n# library/views.py — inside the POST /api/reading-events/ handler,\n# after the row is saved inside the existing atomic block:\nfrom django.db import transaction\n\nif settings.EVENTS_DUAL_WRITE:\n    transaction.on_commit(lambda: mirror_event(event))\n\n# library/management/commands/backfill_events_to_mongo.py\nfrom collections import defaultdict\n\nfrom django.core.management.base import BaseCommand\nfrom pymongo import UpdateOne\n\nfrom library.events_mirror import _buckets\nfrom library.models import ReadingEvent\n\nclass Command(BaseCommand):\n    def add_arguments(self, parser):\n        parser.add_argument("--start-after", type=int, default=0)\n\n    def handle(self, *args, **opts):\n        last_id, batch = opts["start_after"], 20_000\n        while True:\n            rows = list(\n                ReadingEvent.objects.filter(id__gt=last_id)\n                .order_by("id")\n                .values("id", "user_id", "chapter_id", "occurred_at",\n                        "duration_ms", "idempotency_key")[:batch]\n            )\n            if not rows:\n                break\n            groups = defaultdict(list)\n            for r in rows:\n                groups[(r["user_id"], r["occurred_at"].date())].append(r)\n            ops = []\n            for (uid, day), evs in groups.items():\n                ops.append(UpdateOne(\n                    {"_id": f"{uid}:{day}"},\n                    {\n                        "$setOnInsert": {"user_id": uid, "day": str(day)},\n                        "$addToSet": {"events": {"$each": [\n                            {"chapter_id": e["chapter_id"], "at": e["occurred_at"],\n                             "s": e["duration_ms"], "idem": str(e["idempotency_key"])}\n                            for e in evs\n                        ]}},\n                    },\n                    upsert=True,\n                ))\n            _buckets.bulk_write(ops, ordered=False)\n            last_id = rows[-1]["id"]\n            self.stdout.write(f"through id {last_id}")\n        # totals pass: recompute n / total_ms / chapters from the\n        # events arrays once, AFTER the array contents are complete,\n        # so backfill batches can\'t double-$inc what dual-write counted.\n\n# verify before any cutover:\n# Postgres: SELECT occurred_at::date, count(*), sum(duration_ms)\n#           FROM reading_events GROUP BY 1;\n# Mongo:    db.reading_events.aggregate([{ $group: { _id: "$day",\n#           n: { $sum: "$n" }, s: { $sum: "$total_ms" } } }])\n# diff per day; replay logged dual-write misses; re-diff. Zero = cutover-eligible.',
            explanation:
              "Three load-bearing decisions. transaction.on_commit is what makes Postgres the source of truth in fact, not just in the memo — mirror a rolled-back event and your stores disagree forever in a way no verifier attributes. The never-raise contract with full-payload logging is what makes the flag safe to enable on a Tuesday afternoon: Mongo down for an hour costs you a replay job, not an incident. And $addToSet keyed on the full event (including idem) is what lets backfill and dual-write run concurrently over the same buckets — the same event arriving from both paths lands once. The subtlety worth an interview question: the backfill deliberately does NOT $inc the counters per batch, because dual-write is also $inc-ing them live; counters are recomputed from the arrays in one idempotent pass at the end. Mixing incremental and absolute updates from two writers is how counts drift — milestone 05's lesson, wearing a new hat.",
          },
          {
            prompt:
              'Write the decision memo. One page: workload analysis, the two options with their measured numbers from exercises 1–6, operational cost, consistency needs, what each forecloses — and a recommendation with explicit reversal triggers. Take a position; "it depends" is a failing grade on this ticket.',
            hint: 'You have real measurements now: pruned-query latency, bucket-query latency, the size of the lifecycle command vs the size of the dual-write machinery. Weigh operational cost as heavily as performance — who runs the second database at 3 AM? And make the triggers measurable numbers, not sentiments.',
            solution:
              "MEMO: reading_events at 100M rows/year — partition Postgres vs move to MongoDB\nAuthor: <you>  ·  Status: decided  ·  Reviewers: PM, tech lead\n\nWORKLOAD\nAppend-only telemetry, ~275k events/day today, projected ~100M rows/yr.\nWrites: single-row inserts, idempotent by key, no transactions with other\ntables. Reads: 99% touch the last 90 days — streak (per-user, 30d),\nprogress (per-user, recent), leaderboard (all-user, 7d, cached 5 min).\nNever joined in a hot path; FK to chapters is validation only. This is\nthe partition-and-tier workload profile, not the change-your-store one.\n\nOPTION A — partitioned Postgres (prototyped, ex. 1–3)\nMeasured: streak query prunes to 2 of 4 partitions, p95 11ms at 5M rows;\nautovacuum now per-partition (minutes, not the hour-long runs that raised\nthis ticket); archival = DETACH+DROP, metadata-speed. Ops added: one\nlifecycle command on the existing on-call surface. Costs: idempotency\nunique constraint now includes occurred_at (acceptable — retries carry\nthe same timestamp); ingest ceiling remains one primary's write\nthroughput; analytics on events still shares the OLTP box (mitigated:\nroute them to the milestone-08 replica).\n\nOPTION B — MongoDB, bucket pattern (prototyped, ex. 4–6)\nMeasured: streak reads 1 doc/day via {user_id, day} index; leaderboard\naggregation sums pre-bucketed totals, comparable latency to pruned\nPostgres AT OUR VOLUME — neither option is performance-bound today.\nBuys: horizontal ingest (sharding by user_id is routine), schema freedom\nfor new event types, TTL-based retention. Costs: a second production\ndatabase (backups, monitoring, upgrades, on-call expertise we do not\ncurrently staff); loses FK validation, SQL/ad-hoc analytics on events,\nand any future transactional coupling; dual-write + verify machinery\nmust run for the entire migration window.\n\nCONSISTENCY NEEDS\nEvents tolerate eventual consistency (a streak updating seconds late is\ninvisible). Idempotency is required and both options provide it. Nothing\nrequires cross-table transactions — but nothing may, forever, if we leave.\n\nWHAT EACH FORECLOSES\nA forecloses nothing: Mongo remains available later, and this ticket's\nPart 2 is the rehearsed playbook. B is a one-way door in practice:\nreturning means reversing the migration under higher volume.\n\nRECOMMENDATION\nShip Option A now. At 100M rows/yr, partitioned Postgres meets every\nbudget on infrastructure and expertise we already operate, and it keeps\nthe decision reversible. Adopting a second database today buys headroom\nwe do not yet need with operational cost we pay immediately.\n\nREVERSAL TRIGGERS — revisit (with this memo attached) if any holds for\ntwo consecutive months:\n  1. Sustained ingest > 50M events/month (~20 rows/sec avg, 10× today) —\n     approaching single-primary write ceiling.\n  2. Cross-region ingest requirement (latency physics, not tuning).\n  3. Leaderboard/analytics p95 > 500ms uncached AFTER partitioning,\n     replica routing, and materialized views are exhausted.\n  4. Event-schema churn > 1 migration/month on reading_events —\n     flexible shape starts paying for itself.\nOwner of the metrics dashboard: this team. Review date: +6 months.",
            explanation:
              "What makes this memo senior is not the choice — either option can be defended — it's the structure of the argument. It weighs operational cost as a first-class axis (the second database loses on who-runs-it-at-3AM, not on benchmarks), it names what each option forecloses (reversibility is the tiebreaker when performance ties), and its reversal triggers are measurable numbers with an owner and a review date, which converts a permanent argument into a standing query. Notice also what the prototype work bought: if trigger 1 fires next year, Part 2 of this ticket is a rehearsed playbook with a tested schema, not a greenfield panic. An interviewer will push: 'your PM wants the resume-driven answer — Mongo looks better on the engineering blog.' The memo is your defense: decisions on trigger metrics, not vibes, in writing, reviewable.",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'In the design review, the tech lead asks: "Why is reading_events the migration candidate and not reviews, which is also huge and growing?" The strongest answer:',
            options: [
              'Events are bigger — 5M rows vs 500k reviews — and row count decides migration priority',
              'Events are already decoupled: never joined in a hot path (only aggregated per user), no transaction couples them to other tables, and the chapters FK is validation-only — while reviews join users and books on every list endpoint and share transactions with review_votes',
              'Reviews contain user-generated text, which document databases handle poorly',
            ],
            answer: 1,
            explanation:
              'You migrate workloads, not tables, and the candidate is the workload whose relational features go unused. Events pass every test: append-only, aggregate-only reads, no shared transactions, idempotency handled at the app layer. Reviews fail all of them — vote counting is transactional with review_votes (milestone 05 exists because of it), and every review list joins to users. Size alone argues nothing: a huge table that uses joins and transactions is an argument for partitioning, not for leaving. Mongo handles text fine — option 3 is a myth.',
          },
          {
            question:
              'Your partition migration fails: ALTER TABLE reading_events_v2 ADD CONSTRAINT ... UNIQUE (idempotency_key) is rejected. You change it to UNIQUE (idempotency_key, occurred_at) and it works. What did the retry-dedupe guarantee actually lose?',
            options: [
              'Nothing changes — the two constraints are equivalent on this table',
              'Retries are no longer deduplicated at all; the app must now check for duplicates before every insert',
              'Global uniqueness of the key alone: the same idempotency_key with two different occurred_at values would now be accepted. Real client retries resend the identical payload — same timestamp, same partition, still collide — so what remains unguarded is a buggy client reusing a key with a new timestamp',
            ],
            answer: 2,
            explanation:
              'Indexes on partitioned tables are per-child, so uniqueness is only enforceable when the partition key is in the constraint — each child then enforces its slice and the bounds make that globally sufficient for the combination. The dedupe still works for the failure mode it was built for (network retries carry byte-identical payloads), which is why the memo can call the weakening acceptable. But it is a weakening, and saying so precisely — rather than "it still works" — is the difference between knowing the rule and understanding it.',
          },
          {
            question:
              'A teammate argues for one-document-per-event over daily buckets: "Buckets are premature optimization — Mongo handles 100M small documents fine." The strongest counter for this workload:',
            options: [
              'The queries are per-user-per-time-window aggregations: buckets make the streak read ~1 document per day instead of dozens, pre-aggregated totals make the leaderboard sum 7 small numbers per user instead of hundreds of events, and document count (hence index size) drops ~40× — which was the original complaint against Postgres. The costs (upsert writes, a bucket-size cap) are real but priced in',
              'MongoDB cannot store more than 10M documents in one collection without sharding',
              'Per-event documents would make the idempotency check impossible in Mongo',
            ],
            answer: 0,
            explanation:
              'The teammate is right that Mongo tolerates 100M documents — the argument is not capacity, it is fit. The schema should mirror the access pattern, and every hot read here is "this user, recent days, summed" — exactly the shape a daily bucket precomputes. Recreating the indexes-do-not-fit-in-RAM problem in a new database is the failure the memo exists to prevent. Option 2 is false, and option 3 is backwards: $addToSet on the event subdocument gives retry idempotency without any unique index.',
          },
          {
            question:
              'The dual-write flag has been on for two weeks and per-day counts match. The tech lead still blocks cutover: "Show me the dual-write miss log first." Why is that log the load-bearing artifact?',
            options: [
              'It proves Mongo never went down during the two weeks, which is a cutover precondition',
              'The mirror is fire-and-forget by design — a Mongo failure must never fail the user request — so misses are silent and expected. The log, carrying each missed event’s full payload, is both the completeness proof (every miss is replayable) and the alarm: an empty log plus matching counts means verified parity; a missing log means you cannot distinguish "no misses" from "misses nobody recorded"',
              'Regulations require retaining write logs for telemetry data',
            ],
            answer: 1,
            explanation:
              'The never-fail-the-request contract is what made the flag safe to enable, and its price is that failures become invisible unless deliberately captured. Logging the full payload (not just "mirror failed") is what makes each miss replayable rather than merely counted. Matching per-day counts alone can mask offsetting errors or a quiet sampling gap. Option 1 has it inverted — Mongo is allowed to go down during dual-write; that is the point. The log is how you know exactly what to replay when it did.',
          },
          {
            question:
              'Six months post-decision, which observation would most strongly trigger reopening the memo (which chose partitioned Postgres)?',
            options: [
              'reading_events reaches 40M total rows, right on the growth projection',
              'A new mobile release ships offline batch sync, and sustained ingest jumps to 55M events/month with a cross-region requirement for Southeast Asian users',
              'The weekly leaderboard query takes 300ms uncached, against the 500ms budget',
            ],
            answer: 1,
            explanation:
              'The memo’s triggers were sustained ingest above 50M events/month and cross-region ingest — this observation fires both, and they attack the two things partitioning cannot fix: a single primary’s write ceiling and the speed of light. 40M total rows on projection is the plan working — partitioning was sized for exactly this. 300ms against a 500ms budget is inside budget, and the memo requires exhausting replica routing and materialized views before that trigger counts. Trigger metrics exist precisely to make this question mechanical.',
          },
          {
            question:
              'The finale interview question: "Walk me through everything this project made you do, in escalation-ladder order." Which ordering tells the story correctly?',
            options: [
              'Partition the big table → add Redis and PgBouncer → fix N+1s → add indexes → fix the race conditions → add a replica → decide on MongoDB',
              'Fix N+1s (query budget) → index and EXPLAIN (p95 < 50ms) → fix races with transactions and locking → cache-aside + PgBouncer for the 40× launch spike → zero-downtime schema change → read replica + durability → partition the 100M-row table → and only then, with rungs 1–6 exhausted, evaluate a second database — and choose to stay, with triggers',
              'Decide SQL vs NoSQL up front → design the schema for the chosen store → seed data → optimize queries → launch → add replicas and partitions as traffic grows',
            ],
            answer: 1,
            explanation:
              'That is the ladder from lesson 10, lived one milestone at a time: correctness of query shape (N+1s), then indexes, then concurrency correctness, then caching and pooling, then safe schema evolution, then replication, then partitioning — and the store-change conversation only at the very top, answered with a memo rather than a rewrite. Option 1 jumps rungs (partitioning before indexing is treating the symptom at the wrong layer). Option 3 is the classic inversion: choosing a database before measuring a workload is deciding on vibes — the entire capstone is the argument against it.',
          },
        ]}
      />

      <ConceptBlock title="You shipped it">
        <p>
          That&apos;s the project. Look at what you can now say in an interview — with a repo to
          prove it. You stood up a production-shaped stack with observability from commit one, and
          designed a 7-table schema you can defend constraint by constraint. You hunted N+1s against
          a hard query budget, took p95 under 50ms with <code>pg_stat_statements</code>-driven
          indexing, and fixed real race conditions with transactions and row locks. You survived a
          40× launch spike with cache-aside and PgBouncer, changed a 5M-row table with zero
          downtime, added a replica and hit the stale-read bug everyone hits. And in this milestone
          you did the thing that separates senior engineers from good ones:{' '}
          <strong>
            you made a reversible architecture decision under uncertainty, prototyped both sides,
            and wrote it down with the numbers that would change your mind
          </strong>
          . Thirty lessons of networking, Postgres internals, and NoSQL trade-offs, compressed into
          one sentence you&apos;ve earned: you scale by measuring, climbing the ladder one rung at a
          time, and writing memos instead of rewrites.
        </p>
      </ConceptBlock>

      <LessonPager />
    </article>
  );
}
