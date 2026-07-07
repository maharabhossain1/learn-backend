import type { Metadata } from 'next';
import Link from 'next/link';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Scaling Databases',
  description:
    'The 7 strategies to scale a database in escalation order — indexing, caching, pooling, denormalization, partitioning, read replicas, sharding — and how to know which one your problem actually needs.',
};

export default function ScalingPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 10"
        title="Scaling Databases"
        intro="Your database is slowing down under load. There are exactly seven levers you can pull, and they form an escalation ladder: each rung is more powerful and more expensive than the last. Most teams' mistake is jumping rungs — reaching for sharding when a missing index was the problem. This lesson walks the ladder in order: what each strategy buys, what it costs, and the signal that tells you it's time to climb."
      />

      <ConceptBlock title="Strategy 1: Indexing — the first thousand-fold win">
        <p>
          Before anything else: <strong>are the slow queries indexed?</strong> An index turns a
          sequential scan over millions of rows into a handful of B-tree page reads — routinely a
          100–1000× speedup for the cost of some disk space and slightly slower writes. Run{' '}
          <code>EXPLAIN ANALYZE</code> on your worst queries, index the WHERE / JOIN / ORDER BY
          columns that show sequential scans, and re-measure. Index foreign keys, use partial
          indexes for hot filtered subsets, and don&apos;t over-index — every index is a write tax.
          This is the cheapest rung on the ladder and it fixes the majority of &quot;we need to
          scale&quot; conversations. You already did the deep dive in{' '}
          <Link href="/learn/databases/indexing" className="text-primary underline">
            lesson 07 — Indexing
          </Link>
          ; everything below assumes you&apos;ve exhausted it.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Strategy 2: Caching — stop asking the same question">
        <p>
          If the same expensive query runs a thousand times a minute and the answer barely changes,
          the database shouldn&apos;t answer it a thousand times. A cache (usually Redis) sits in
          front of the database and absorbs repeated reads. The standard pattern is{' '}
          <strong>cache-aside</strong>: the application checks the cache first, falls back to the
          database on a miss, and writes the result into the cache with a TTL. On a write, you{' '}
          <strong>invalidate the key</strong> so the next read repopulates with fresh data — never
          try to keep the cache updated in place; deleting is simpler and safer. Step through the
          full lifecycle:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Cache-aside: miss, hit, invalidate"
        leftActor="App"
        rightActor="Redis / Postgres"
        steps={[
          {
            from: 'left',
            label: 'GET product:42 (Redis)',
            detail:
              'Request 1 arrives. The app checks Redis first — the cache key is product:42. Redis has never seen this key.',
          },
          {
            from: 'right',
            label: 'MISS',
            detail:
              'Cache miss. Redis returns nil in under a millisecond. Now the app must do the real work.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'SELECT ... FROM products (Postgres)',
            detail:
              'The app runs the expensive query — joins, aggregates, whatever it takes. This is the cost we want to stop paying repeatedly.',
          },
          {
            from: 'right',
            label: 'Row returned (48ms)',
            detail: 'Postgres answers. 48ms of work for data that will not change this hour.',
          },
          {
            from: 'left',
            label: 'SET product:42 EX 3600',
            detail:
              'The app writes the result into Redis with a one-hour TTL, then returns the response. The TTL is the safety net: even if invalidation is missed, staleness is bounded.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'GET product:42 — request 2',
            detail: 'A second request for the same product arrives moments later.',
          },
          {
            from: 'right',
            label: 'HIT — sub-millisecond',
            detail:
              'Cache hit. Redis returns the cached value; Postgres is never touched. This request cost ~0.5ms instead of 48ms — and the database is free to do other work.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'UPDATE products SET price = ... ; DEL product:42',
            detail:
              'The product changes. The app writes to Postgres, then deletes the cache key in the same code path. Invalidate-on-write: the stale value is gone the instant the truth changes.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'GET product:42 — next read',
            detail:
              'The next read misses (the key was deleted), queries Postgres, sees the new price, and repopulates the cache. The cycle continues with fresh data.',
          },
        ]}
      />

      <ConceptBlock title="What to cache — and the stampede trap">
        <p>
          Cache <strong>stable, read-heavy data</strong>: product details, rendered fragments, user
          profiles, expensive aggregations. Don&apos;t cache things that must be exact right now —
          stock counts during a flash sale, account balances. One failure mode to know by name: the{' '}
          <strong>cache stampede</strong> (thundering herd). A hot key expires, and a thousand
          concurrent requests all miss at once — all thousand hit the database simultaneously with
          the same expensive query, which is exactly the load spike the cache existed to prevent.
          Mitigations: a short lock so only one request recomputes while the rest wait or serve
          stale, jittered TTLs so keys don&apos;t expire in lockstep, or refreshing hot keys ahead
          of expiry. Also note that Postgres caches too — <code>shared_buffers</code> keeps hot
          pages in RAM, and a healthy database shows a &gt;99% buffer hit ratio in{' '}
          <code>pg_statio_user_tables</code>. Redis is for skipping the query entirely, not for
          making up for a cold database.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Strategy 3: Connection pooling + config tuning — use the hardware you have">
        <p>
          Before buying a bigger server, make sure the current one is actually configured. Two fixes
          here. First, <strong>connection pooling</strong>: each Postgres connection is a full OS
          process, and 500 app connections means 500 processes fighting for memory and CPU.
          PgBouncer (from the architecture lesson) multiplexes thousands of client connections onto
          a few dozen real ones — <code>max_connections = 200</code> on Postgres,{' '}
          <code>default_pool_size = 25</code> per database in PgBouncer. Second,{' '}
          <strong>tune postgresql.conf</strong> — the defaults are laughably conservative, sized for
          a 2005 laptop:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# postgresql.conf — the knobs that matter

# Memory
shared_buffers = 8GB              # ~25% of RAM (default: 128MB!)
effective_cache_size = 24GB       # ~75% of RAM — planner hint, allocates nothing
work_mem = 64MB                   # per sort/hash per query — careful under high concurrency
maintenance_work_mem = 2GB        # VACUUM, CREATE INDEX

# Checkpoints (smooth out write spikes)
checkpoint_completion_target = 0.9
max_wal_size = 4GB

# Query planning
random_page_cost = 1.1            # default 4.0 assumes spinning disks; SSDs are ~1.1
effective_io_concurrency = 200    # SSD

# Find your slow queries
log_min_duration_statement = 1000 # log everything over 1s`}</pre>
        <p>
          Vertical scaling (more RAM, faster SSDs) belongs on this rung too: it&apos;s often cheaper
          than engineering time, and a single well-tuned box goes much further than people expect.
          Its limits — cost grows non-linearly at the top end, and it&apos;s still one machine that
          can fail — are what the later rungs address.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Strategy 4: Denormalization — trade write complexity for read speed">
        <p>
          When a hot query joins five tables on every request, sometimes the right move is to stop
          joining: copy <code>user_name</code> onto <code>orders</code>, maintain a{' '}
          <code>comment_count</code> counter, or precompute a whole dashboard into a materialized
          view refreshed hourly. What it buys: reads become single-table lookups. What it costs:
          every redundant copy is now yours to keep consistent — triggers, application code, or
          background jobs, each a place for the copies to drift. The rules from{' '}
          <Link href="/learn/databases/schema-design" className="text-primary underline">
            lesson 09 — Schema Design
          </Link>{' '}
          still apply: normalize first, denormalize only after measuring a real bottleneck, only for
          read-heavy data (10:1 reads to writes or better), and document every denormalized field.
          Materialized views are often the best version of this trade — the redundancy is declared
          in SQL, not scattered through app code.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Strategy 5: Partitioning — one logical table, many physical tables">
        <p>
          This is the deep rung of the lesson. <strong>Declarative partitioning</strong> splits one
          huge table into physical child tables while queries keep hitting the single logical
          parent. The wins are concrete: <strong>partition pruning</strong> (a query on one month of
          a 60-month table scans 1/60th of the data), <strong>per-partition VACUUM</strong>{' '}
          (vacuuming a 50M-row monthly partition takes seconds; a monolithic 3B-row table takes
          hours), and <strong>instant archival</strong> (dropping last year&apos;s partition is a
          metadata operation, not a <code>DELETE</code> that churns billions of rows and bloats the
          table). Postgres supports three schemes. <strong>RANGE</strong> — the workhorse for
          time-series:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Parent: a pure logical container, holds no rows itself
CREATE TABLE events (
    id          bigserial,
    created_at  timestamptz NOT NULL,
    user_id     bigint      NOT NULL,
    event_type  text        NOT NULL,
    payload     jsonb
) PARTITION BY RANGE (created_at);

-- Monthly children. FROM is inclusive, TO is exclusive (half-open).
CREATE TABLE events_2026_01 PARTITION OF events
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE events_2026_02 PARTITION OF events
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');

-- DEFAULT catches out-of-range rows; without it, such INSERTs error.
CREATE TABLE events_default PARTITION OF events DEFAULT;

-- Inserts route to the right child automatically:
INSERT INTO events (created_at, user_id, event_type)
VALUES ('2026-01-15 10:30:00+00', 42, 'page_view');  -- lands in events_2026_01`}</pre>
        <p>
          <strong>LIST</strong> partitions on low-cardinality categories (
          <code>PARTITION BY LIST (region)</code> with children{' '}
          <code>FOR VALUES IN (&apos;US&apos;, &apos;CA&apos;)</code>), and <strong>HASH</strong>{' '}
          spreads rows evenly when there&apos;s no natural key (
          <code>FOR VALUES WITH (MODULUS 4, REMAINDER 0)</code>) — but hash only helps equality
          lookups on the key, never range scans. For time-series in production, the{' '}
          <code>pg_partman</code> extension automates creating next month&apos;s partition on
          schedule so you never wake up to inserts failing.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Partition pruning — the payoff, and how to verify it">
        <p>
          Pruning is why any of this works: the planner proves which children can&apos;t contain
          matching rows and never touches them. The condition: your WHERE clause must reference the{' '}
          <strong>partition key directly</strong>. Wrap the key in a non-immutable expression —{' '}
          <code>created_at::date = &apos;2026-01-15&apos;</code> or{' '}
          <code>date_trunc(&apos;month&apos;, created_at) = ...</code> — and the planner can&apos;t
          invert it, so it scans every partition. Always verify with EXPLAIN:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*) FROM events
WHERE created_at >= '2026-01-01' AND created_at < '2026-02-01';

--  Aggregate
--    ->  Seq Scan on events_2026_01 events   <- ONLY this child appears.
--        Filter: ...
-- events_2026_02 and events_default were pruned at plan time.`}</pre>
        <p>
          Pruning is static (plan time) for literals and dynamic (execution time, PG11+) for
          prepared-statement parameters. If EXPLAIN shows every child partition being scanned,
          pruning failed — check the WHERE clause before blaming anything else.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Partition operations, the unique-constraint gotcha, and when it's worth it">
        <p>
          <strong>Indexes are local.</strong> Postgres has no global indexes on partitioned tables:
          creating an index on the parent auto-creates a matching index on every child (existing and
          future). Which leads to the gotcha that bites everyone once:{' '}
          <strong>a unique constraint must include the partition key.</strong>{' '}
          <code>UNIQUE (email)</code> on a table partitioned by <code>created_at</code> fails
          outright — each child can only enforce uniqueness locally, so without the key in the
          constraint there&apos;s no way to guarantee global uniqueness.{' '}
          <code>UNIQUE (email, created_at)</code> works but means <em>a different thing</em>: the
          same email can exist in two different months. If you need truly global uniqueness on a
          non-key column, partitioning by that column&apos;s hash — or not partitioning — is the
          honest answer. Archival is where partitioning shines operationally:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Retire an old month: detach (PG14+ CONCURRENTLY avoids the heavy lock),
-- archive the standalone table, drop it. No DELETE, no bloat, milliseconds.
ALTER TABLE events DETACH PARTITION events_2024_01 CONCURRENTLY;
\\COPY events_2024_01 TO '/archive/events_2024_01.csv' CSV HEADER;
DROP TABLE events_2024_01;

-- Next month, ahead of time (or let pg_partman do it):
CREATE TABLE events_2026_03 PARTITION OF events
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');`}</pre>
        <p>
          <strong>When is it worth it?</strong> Roughly: 100M+ rows, or any append-mostly
          time-series where old data expires. Below that, you pay the costs — more relations for the
          planner to consider, index management across children, the unique-constraint limitation —
          and collect little benefit. Partitioning is <em>not</em> a substitute for indexing;
          it&apos;s what you do when indexes are already right and the table is simply enormous.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Three ways to split the work — which problem does each solve?"
        columns={['Question', 'Partitioning', 'Sharding · Replicas']}
        rows={[
          [
            'How many servers?',
            'One — physical child tables inside a single Postgres instance',
            'Many — shards split data across servers; replicas copy all data to extra servers',
          ],
          [
            'What problem does it solve?',
            'One table too big to scan, vacuum, or archive efficiently',
            'Sharding: writes/data exceed one machine · Replicas: reads exceed one machine',
          ],
          [
            'Do queries change?',
            'No — same SQL against the parent table; pruning is automatic',
            'Sharding: yes, every query needs the shard key · Replicas: reads route to replicas, stale reads possible',
          ],
          [
            'Transactions & constraints?',
            'Normal ACID; unique constraints must include the partition key',
            'Sharding: no cross-shard transactions or joins · Replicas: writes still one primary',
          ],
          [
            'Cost of getting in / out?',
            'Low — attach/detach partitions online; drop to archive',
            'Sharding: resharding is a migration project · Replicas: easy to add, lag to manage',
          ],
        ]}
      />

      <ConceptBlock title="Strategy 6: Read replicas — copy the data, split the reads">
        <p>
          When one machine can&apos;t serve all the reads, stream the WAL to one or more{' '}
          <strong>replicas</strong> and route read-only queries at them. The primary keeps taking
          all writes; replicas serve SELECTs. This fits most web workloads, which are 90%+ reads. In
          Django it&apos;s two entries in <code>DATABASES</code> plus a router:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# settings.py
DATABASES = {
    'default': {  # primary — all writes
        'ENGINE': 'django.db.backends.postgresql',
        'HOST': 'primary-db',
        # ...
    },
    'replica': {  # streaming replica — reads
        'ENGINE': 'django.db.backends.postgresql',
        'HOST': 'replica-db',
        # ...
    },
}
DATABASE_ROUTERS = ['core.routers.PrimaryReplicaRouter']

# core/routers.py
class PrimaryReplicaRouter:
    def db_for_read(self, model, **hints):
        return 'replica'

    def db_for_write(self, model, **hints):
        return 'default'

    def allow_relation(self, obj1, obj2, **hints):
        return True  # both DBs hold the same data

# Or route explicitly per query:
User.objects.using('replica').filter(is_active=True)`}</pre>
        <p>
          The caveat that defines this strategy: <strong>replication lag</strong>. Replication is
          asynchronous, so a replica is always some milliseconds (sometimes seconds) behind. A user
          who writes and immediately reads their own data from a replica can see the old value — the
          classic <em>stale read after write</em>. Common fix: pin reads to the primary for a short
          window after a user writes (read-your-own-writes). Monitor lag with{' '}
          <code>pg_stat_replication</code> on the primary. The full replication story — sync vs
          async, failover, consistency models — is lesson 14, Replication &amp; HA.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Strategy 7: Sharding — the last resort">
        <p>
          When a single primary genuinely can&apos;t hold the data or absorb the writes — replicas
          don&apos;t help writes; every replica replays every write — you split rows across
          independent databases: users 1–1M on shard 0, 1M–2M on shard 1, or{' '}
          <code>hash(user_id) % N</code>. What it costs is severe and permanent.{' '}
          <strong>Key choice is forever</strong>: the shard key must appear in essentially every
          query, or you&apos;re broadcasting to all shards.{' '}
          <strong>Cross-shard queries and joins are expensive or impossible</strong> — &quot;join
          orders with users&quot; stops being SQL and becomes application code.{' '}
          <strong>No cross-shard transactions</strong> — atomicity across shards is now your
          distributed-systems problem. <strong>Resharding is a migration project</strong>: moving
          from 4 shards to 8 means physically relocating data under live traffic. Options when you
          truly need it: app-level routing (a Django <code>ShardRouter</code> mapping{' '}
          <code>hash(user_id)</code> to a database alias) or <strong>Citus</strong>, the Postgres
          extension that distributes tables across nodes and routes queries for you (
          <code>SELECT create_distributed_table(&apos;users&apos;, &apos;id&apos;)</code>). Rule of
          thumb: if you haven&apos;t exhausted rungs 1–6 and measured that writes — not reads — are
          the wall, you don&apos;t need sharding yet.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The eighth lever: get analytics off the primary">
        <p>
          One workload split matters more than any single strategy: <strong>OLTP vs OLAP</strong>.
          Your primary is tuned for OLTP — thousands of tiny indexed reads and writes per second. A
          10-minute analytics report scanning two years of orders is OLAP, and running it on the
          primary holds an old snapshot open (blocking VACUUM), evicts hot pages from
          shared_buffers, and starves the transactional queries that pay the bills. Ship analytics
          elsewhere: at minimum a dedicated replica for reporting; properly, a warehouse (BigQuery,
          Redshift, ClickHouse) fed by nightly export or change-data-capture. Materialized views are
          the in-database middle ground for dashboards. The rule is one sentence:{' '}
          <strong>never run a 10-minute report on the database that serves user traffic.</strong>
        </p>
      </ConceptBlock>

      <ConceptBlock title="The decision framework: measure, then escalate">
        <p>
          Never scale on vibes. Start with <code>pg_stat_statements</code> — it tells you exactly
          which queries consume the most total time — plus the buffer cache hit ratio and{' '}
          <code>pg_stat_user_tables</code> for sequential-scan counts. Then climb the ladder in
          order: <strong>index</strong> the slow queries → <strong>cache</strong> the repeated ones
          → <strong>pool connections and tune the config</strong> (and buy RAM — hardware is cheaper
          than engineering) → <strong>denormalize</strong> the join-heavy hot paths →{' '}
          <strong>partition</strong> the 100M+ row time-series tables → add{' '}
          <strong>read replicas</strong> when reads saturate one machine → <strong>shard</strong>{' '}
          only when writes do. Each rung buys roughly an order of magnitude, and each costs more
          complexity than the last. A well-indexed, well-cached, well-tuned single Postgres with one
          replica serves the overwhelming majority of businesses forever —{' '}
          <strong>most applications never need sharding</strong>, and reaching for it early is how
          teams turn a database problem into a distributed-systems problem.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Scale in escalation order: indexing → caching → pooling/tuning → denormalization → partitioning → read replicas → sharding. Each rung is more powerful and more expensive than the last.',
          'Cache-aside: read cache → on miss query DB and SET with TTL → on write, DELETE the key. Watch for stampedes when a hot key expires — lock, jitter, or refresh ahead.',
          'Partitioning splits one logical table into physical children: pruning scans 1/60th, VACUUM runs per partition, and DROP-ping an old partition is instant archival. Worth it at ~100M+ rows or time-series.',
          'Unique constraints on a partitioned table must include the partition key — UNIQUE(email) on a created_at-partitioned table fails, and UNIQUE(email, created_at) means something weaker.',
          'Read replicas scale reads, never writes — and replication lag means a user can miss their own just-written data. Sharding scales writes but costs cross-shard queries, transactions, and painful resharding.',
          'Measure with pg_stat_statements before touching anything, keep OLAP reports off the OLTP primary, and remember: most applications never need sharding.',
        ]}
      />

      <PracticeLab
        title="Scaling"
        intro="Run these on a scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). The partitioning exercises build on each other — do them in order."
        exercises={[
          {
            prompt:
              'Create a range-partitioned events table (partition key created_at) with three monthly partitions for Jan–Mar 2026 plus a DEFAULT partition. Insert one row per month plus one for December 2025, then query each child table directly to prove the rows landed where you expect.',
            hint: 'PARTITION BY RANGE (created_at) on the parent; FOR VALUES FROM (inclusive) TO (exclusive) on each child. The December row should land in the DEFAULT partition.',
            solution:
              "CREATE TABLE events (\n    id bigserial,\n    created_at timestamptz NOT NULL,\n    event_type text NOT NULL\n) PARTITION BY RANGE (created_at);\n\nCREATE TABLE events_2026_01 PARTITION OF events\n    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');\nCREATE TABLE events_2026_02 PARTITION OF events\n    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');\nCREATE TABLE events_2026_03 PARTITION OF events\n    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');\nCREATE TABLE events_default PARTITION OF events DEFAULT;\n\nINSERT INTO events (created_at, event_type) VALUES\n    ('2026-01-15', 'a'), ('2026-02-15', 'b'),\n    ('2026-03-15', 'c'), ('2025-12-15', 'stray');\n\nSELECT * FROM events_2026_01;   -- the January row\nSELECT * FROM events_default;   -- the December row",
            explanation:
              'The parent holds no rows — INSERT against it routes each row to the matching child by created_at. The half-open [FROM, TO) bounds mean no gaps or overlaps between months. Without the DEFAULT partition, the December insert would have raised an error instead of landing somewhere; with it, strays are kept but must be monitored.',
          },
          {
            prompt:
              'Prove partition pruning works: EXPLAIN a count over January only and confirm just one partition appears in the plan. Then break pruning by casting the key (created_at::date) and watch every partition get scanned.',
            setup: '-- uses the events table from exercise 1',
            hint: 'Compare the plan of WHERE created_at >= ... AND created_at < ... against WHERE created_at::date = ... — count how many child scans each shows.',
            solution:
              "EXPLAIN SELECT count(*) FROM events\nWHERE created_at >= '2026-01-01' AND created_at < '2026-02-01';\n-- plan shows only: Seq Scan on events_2026_01\n\nEXPLAIN SELECT count(*) FROM events\nWHERE created_at::date = '2026-01-15';\n-- plan shows Seq Scans on ALL partitions, including events_default",
            explanation:
              "Pruning requires the planner to compare the WHERE condition against each partition's bounds — that only works when the condition is on the raw partition key. The ::date cast is a stable (not immutable) expression, so the planner cannot prove which partitions are irrelevant at plan time and must scan them all. Same discipline as sargable indexes: never wrap the column.",
          },
          {
            prompt:
              'Reproduce the unique-constraint gotcha: try to add UNIQUE (id) to the partitioned events table and read the error. Then add a unique constraint that works, and explain in one sentence what it does and does not guarantee.',
            hint: 'The working constraint must include every partitioning column.',
            solution:
              'ALTER TABLE events ADD CONSTRAINT events_id_unique UNIQUE (id);\n-- ERROR: unique constraint on partitioned table must include all partitioning columns\n\nALTER TABLE events ADD CONSTRAINT events_id_created_unique\n    UNIQUE (id, created_at);\n-- works: each child enforces (id, created_at) locally\n-- guarantees: no duplicate (id, created_at) pair\n-- does NOT guarantee: id alone is globally unique across months',
            explanation:
              'Postgres has no global indexes across partitions — uniqueness can only be enforced within each child. Including the partition key makes per-child enforcement equivalent to global enforcement for that column combination. If you need id globally unique on its own, generate it from a sequence (bigserial already does) and accept that the database is not enforcing it, or partition by hash(id) instead.',
          },
          {
            prompt:
              'Run the monthly lifecycle: create and attach the April 2026 partition ahead of time (with a CHECK constraint so ATTACH skips the validation scan), then retire January — detach it, pretend to archive it, and drop it. Confirm the parent no longer sees January rows.',
            hint: 'Standalone table + matching CHECK constraint + ALTER TABLE ... ATTACH PARTITION. For retirement: DETACH PARTITION, then DROP TABLE.',
            solution:
              "-- next month, ahead of the first insert:\nCREATE TABLE events_2026_04 (\n    id bigint, created_at timestamptz NOT NULL, event_type text,\n    CONSTRAINT chk_april CHECK (\n        created_at >= '2026-04-01' AND created_at < '2026-05-01')\n);\nALTER TABLE events ATTACH PARTITION events_2026_04\n    FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');\n\n-- retire the oldest month:\nALTER TABLE events DETACH PARTITION events_2026_01;\n-- (archive here: \\COPY events_2026_01 TO '/archive/jan.csv' CSV HEADER)\nDROP TABLE events_2026_01;\n\nSELECT count(*) FROM events WHERE created_at < '2026-02-01';  -- 0",
            explanation:
              'This is the operational payoff of partitioning: retiring a month of data is two metadata commands taking milliseconds, versus a DELETE that would scan and dead-tuple its way through millions of rows and then need a VACUUM. The pre-added CHECK constraint proves to Postgres that every row already satisfies the bounds, so ATTACH skips the full-table validation scan. In production, pg_partman runs this lifecycle on a schedule.',
          },
          {
            prompt:
              'Write a Django database router that sends all reads to a replica and all writes to the primary, and wire it into settings. Then note the one query in your app you would deliberately keep on the primary, and why.',
            hint: 'A router is a class with db_for_read and db_for_write methods, registered in DATABASE_ROUTERS. Think about what a user sees immediately after saving something.',
            solution:
              "# settings.py\nDATABASES = {\n    'default': {...},   # primary\n    'replica': {...},   # streaming replica\n}\nDATABASE_ROUTERS = ['core.routers.PrimaryReplicaRouter']\n\n# core/routers.py\nclass PrimaryReplicaRouter:\n    def db_for_read(self, model, **hints):\n        return 'replica'\n\n    def db_for_write(self, model, **hints):\n        return 'default'\n\n    def allow_relation(self, obj1, obj2, **hints):\n        return True\n\n# keep on primary: the read-back right after a write, e.g. the\n# order-confirmation page after checkout:\norder = Order.objects.using('default').get(id=new_order_id)",
            explanation:
              "The router makes read/write splitting invisible to view code — but replication lag means the replica may not have the row a user wrote 50ms ago. Any read-your-own-write path (confirmation pages, profile-after-edit) must be pinned to the primary explicitly with .using('default'), or handled with a post-write pinning window. This is the stale-read caveat that lesson 14 treats in full.",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'The product dashboard is slow. pg_stat_statements shows one query — a 5-table join filtered by category — consuming 60% of total database time, running 800 times a minute with a sequential scan on a 20M-row table. Which strategy first?',
            options: [
              'Add read replicas — 800 queries a minute needs more machines',
              'Index the scanned columns, verify with EXPLAIN ANALYZE, and only then consider caching the still-expensive result',
              'Partition the 20M-row table by category',
            ],
            answer: 1,
            explanation:
              'Escalation order exists precisely for this case: a sequential scan on 20M rows is a missing index, and fixing it is a one-line change that may end the conversation. Replicas would run the same bad query on more machines; partitioning a 20M-row table is below the ~100M threshold where it pays. If the query is still expensive after indexing, cache-aside is the next rung — same result 800 times a minute is the textbook caching workload.',
          },
          {
            question:
              'You partition users by RANGE (created_at) and run ALTER TABLE users ADD CONSTRAINT uq UNIQUE (email). Postgres refuses. Why?',
            options: [
              'Partitioned tables cannot have any unique constraints',
              'Indexes on partitioned tables are per-partition, so uniqueness can only be enforced within each child — a global UNIQUE (email) would need a global index, which Postgres does not have; the constraint must include created_at',
              'UNIQUE constraints require a B-tree index, and partitioned tables only support hash indexes',
            ],
            answer: 1,
            explanation:
              'Every index on a partitioned table is local to one child. UNIQUE (email, created_at) would be accepted — each child enforces it locally and the partition bounds make that globally sufficient — but it permits the same email in different months. For a truly global unique email you either partition by hash(email) or enforce it outside the schema. This is the single most common surprise when teams first partition.',
          },
          {
            question:
              'A product was deleted an hour ago, but the product page still renders it. The page uses cache-aside with a 24-hour TTL. What went wrong?',
            options: [
              'The TTL is too long — Redis needs at most 60-second TTLs',
              'The delete code path removed the row from Postgres but never deleted the product:<id> cache key, so the stale entry survives until the TTL expires',
              'Redis lost the invalidation message due to replication lag',
            ],
            answer: 1,
            explanation:
              'Cache-aside has two halves and teams reliably forget the second: populate on read, invalidate on write. Every code path that mutates the row — including deletes, bulk updates, and admin actions — must delete the key. The TTL is only the backstop that bounds how long a missed invalidation lingers; a 24h TTL is fine when invalidation is complete.',
          },
          {
            question:
              'Your events table has 2 billion rows across 5 years. Queries always filter on the last 30 days, VACUUM takes 6 hours, and deleting expired data locks the table for the whole night. Which strategy fits, and why?',
            options: [
              'Range-partition by month: queries prune to 1–2 partitions, VACUUM runs per small partition, and expiring old data becomes DETACH/DROP instead of a giant DELETE',
              'Shard the table across four servers by hash(event_id)',
              'Add a covering index on the timestamp so the DELETEs run faster',
            ],
            answer: 0,
            explanation:
              'This is the exact profile partitioning was built for: huge append-mostly time-series, recent-window queries, and time-based expiry. All three pains map to partitioning wins directly. Sharding by hash(event_id) would spread the pain across four machines without pruning anything (queries filter by time, not event_id) and adds distributed-systems cost. Faster DELETEs still churn dead tuples and bloat.',
          },
          {
            question:
              'After adding a read replica and a router, users report that immediately after editing their profile, the profile page briefly shows the old data. Refreshing fixes it. What is happening?',
            options: [
              'The cache was not invalidated on write',
              'Replication lag: the write committed on the primary, but the read was routed to a replica that had not yet replayed it — pin read-after-write paths to the primary',
              'The router is sending writes to the replica, which silently discards them',
            ],
            answer: 1,
            explanation:
              "The signature of replication lag is exactly this: stale for milliseconds-to-seconds, then correct on refresh. Async replicas are always slightly behind the primary. Fix with read-your-own-writes: route reads to the primary for a short window after a user writes, or pin specific post-write pages with .using('default'). If it were cache invalidation, refreshing would not fix it until the TTL expired.",
          },
          {
            question: 'When is sharding actually the right call?',
            options: [
              'As soon as a table passes 100M rows',
              'When read traffic saturates the primary despite good indexes',
              'When write volume or total data size exceeds what one primary can handle after indexing, caching, tuning, partitioning, and replicas are exhausted — because replicas do not scale writes and one machine has a ceiling',
            ],
            answer: 2,
            explanation:
              '100M rows is the partitioning threshold, not sharding — that is a one-machine problem. Read saturation is what replicas are for. Sharding is uniquely the answer to write/data volume beyond one machine, and it charges permanent rent: shard-key discipline in every query, no cross-shard joins or transactions, and resharding as a migration project. That is why it is rung 7 and why most applications never get there.',
          },
          {
            question:
              'The finance team runs a 15-minute revenue report every morning at 9am directly against the production primary, and every morning at 9am API latency spikes. Besides scheduling, what is the structural fix?',
            options: [
              'Move the report off the OLTP primary: run it against a dedicated reporting replica or a warehouse, or precompute it as a materialized view refreshed off-peak',
              'Wrap the report in a SERIALIZABLE transaction so it cannot interfere with other queries',
              'Increase work_mem so the report finishes faster',
            ],
            answer: 0,
            explanation:
              'OLTP and OLAP workloads fight over the same resources: the long report holds an old snapshot open (delaying VACUUM), floods shared_buffers with cold pages, and monopolizes I/O. SERIALIZABLE would add retries, not isolation from resource contention, and more work_mem still runs the scan on the box serving users. Separation — replica, warehouse, or materialized view — is the structural answer.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
