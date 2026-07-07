import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Zero-Downtime Migrations',
  description:
    'Why a one-line ALTER TABLE can take down production — DDL locks, the lock-queue cascade, safe-change recipes, expand/contract, and batched backfills.',
};

export default function MigrationsPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 14"
        title="Zero-Downtime Migrations"
        intro="A migration that works perfectly in staging and destroys production is not a bug — it's a failure to understand locks, table sizes, and deployment order. This lesson is the difference between 'ran a migration' and 'caused a 30-minute outage with a one-line ALTER TABLE'."
      />

      <ConceptBlock title="Why migrations are dangerous: every DDL takes a lock">
        <p>
          Every DDL statement in Postgres acquires a lock on the table it changes. Some locks are
          harmless; <code>ALTER TABLE</code> takes <strong>ACCESS EXCLUSIVE</strong> — the strongest
          one, which conflicts with <em>everything</em>, including plain SELECTs. While it&apos;s
          held, every read and write on that table queues. On a 50M-row table, an operation that
          rewrites the table can hold that lock for minutes.
        </p>
        <p>
          But the real killer isn&apos;t the lock itself — it&apos;s the <strong>queue</strong>.
          Lock requests in Postgres form a fair queue: your ALTER doesn&apos;t need to be{' '}
          <em>running</em> to cause damage, it only needs to be <em>waiting</em>. One long-running
          report holding a harmless ACCESS SHARE lock is enough: your ALTER queues behind it, and
          because the ALTER wants ACCESS EXCLUSIVE, <strong>every new query</strong> — even SELECTs
          that would normally coexist fine with the report — queues behind the ALTER. Within seconds
          the connection pool is exhausted and the app is down, while your migration has done
          exactly nothing yet. Step through it:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="The lock-queue cascade"
        leftActor="Migrations & app queries"
        rightActor="orders table (locks)"
        steps={[
          {
            from: 'left',
            label: 'Long report: SELECT ... (running 5 min)',
            detail:
              'An analytics query holds an ACCESS SHARE lock on orders. Harmless on its own — reads and writes coexist with it fine.',
          },
          {
            from: 'left',
            label: 'ALTER TABLE orders ... requests ACCESS EXCLUSIVE',
            detail:
              'ACCESS EXCLUSIVE conflicts with everything, including the report’s ACCESS SHARE. The ALTER can’t start — it queues, holding its place in line.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'Every new SELECT / INSERT / UPDATE queues too',
            detail:
              'The lock queue is fair: new queries can’t jump ahead of the waiting ALTER, even though they’d be compatible with the report. Ordinary traffic now stacks up behind a migration that hasn’t run a single instruction.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'Connection pool exhausted — app down',
            detail:
              'Every pooled connection is stuck waiting on a lock. New requests can’t get a connection. The outage started the moment the ALTER queued, not when it ran.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'lock_timeout = 2s aborts the ALTER, queue drains',
            detail:
              'With SET lock_timeout, the ALTER errors out after 2 seconds instead of waiting forever. The moment it leaves the queue, everything behind it proceeds. A failed migration is recoverable; a hung one is an outage.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Retry off-peak, timeouts set, long transactions checked',
            detail:
              'Check pg_stat_activity for long transactions first, set lock_timeout and statement_timeout, run when traffic is low. The ALTER gets its lock instantly and finishes in milliseconds.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="The lock hierarchy — what takes what">
        <p>
          Postgres has 8 lock levels, weakest to strongest. You only need to know where the common
          operations sit:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`ACCESS SHARE           ← SELECT
ROW SHARE              ← SELECT FOR UPDATE
ROW EXCLUSIVE          ← INSERT, UPDATE, DELETE
SHARE UPDATE EXCLUSIVE ← VACUUM, CREATE INDEX CONCURRENTLY, VALIDATE CONSTRAINT
SHARE                  ← CREATE INDEX (non-concurrent) — blocks writes!
SHARE ROW EXCLUSIVE    ← CREATE TRIGGER
EXCLUSIVE              ← rarely used directly
ACCESS EXCLUSIVE       ← ALTER TABLE, DROP TABLE, TRUNCATE — blocks EVERYTHING`}</pre>
        <p>
          The safe DDL tools all live at <strong>SHARE UPDATE EXCLUSIVE</strong>, which only
          conflicts with other schema changes and VACUUM — reads and writes flow freely. Notice the
          trap in the middle: plain <code>CREATE INDEX</code> takes SHARE, which allows reads but{' '}
          <strong>blocks all writes</strong> for the entire build — minutes on a big table.
        </p>
      </ConceptBlock>

      <ConceptBlock title="lock_timeout — never run DDL without it">
        <p>
          The cascade above has a two-line vaccine. <code>lock_timeout</code> makes a statement{' '}
          <strong>fail fast</strong> if it can&apos;t acquire its lock within N milliseconds —
          instead of silently queueing and dragging the whole app down with it.{' '}
          <code>statement_timeout</code> is the second seatbelt: it kills the statement if it
          acquired the lock but is taking suspiciously long (a sign you triggered a table rewrite
          you didn&apos;t expect).
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SET lock_timeout = '2s';        -- can't get the lock in 2s → error, not queue
SET statement_timeout = '30s';  -- got the lock but running long → killed

ALTER TABLE orders ADD COLUMN notes TEXT;

RESET lock_timeout;
RESET statement_timeout;`}</pre>
        <p>
          A migration that errors out is a non-event: read the error, retry off-peak. A migration
          that queues behind a long transaction is an outage in progress. This is the single
          highest-value habit in this lesson.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Safe vs unsafe changes — the catalog">
        <p>
          Two questions decide whether a change is safe: does it force a{' '}
          <strong>table rewrite</strong> (touching every row while holding ACCESS EXCLUSIVE), and
          does it force a <strong>full-table scan under a blocking lock</strong> (constraint
          validation)? Since PostgreSQL 11, <code>ADD COLUMN ... DEFAULT &lt;constant&gt;</code> is
          instant — the default is stored in the catalog, not written to rows. But a{' '}
          <strong>volatile</strong> default like <code>NOW()</code> must be evaluated per row, so it
          still rewrites the whole table, even on modern Postgres.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Common schema changes: what they really do, and the safe route"
        columns={['Operation', 'What actually happens', 'Safe recipe']}
        rows={[
          [
            'ADD COLUMN (nullable, no default)',
            'Catalog-only change — instant, no rewrite',
            'Safe as-is. Still set lock_timeout (it needs a brief ACCESS EXCLUSIVE).',
          ],
          [
            'ADD COLUMN NOT NULL DEFAULT <constant>',
            'PG11+: default stored in catalog, instant. PG10 and older: full table rewrite',
            'Safe on PG11+. On older PG: add nullable → backfill in batches → SET NOT NULL.',
          ],
          [
            'ADD COLUMN DEFAULT NOW() (volatile)',
            'Full table rewrite under ACCESS EXCLUSIVE — NOW() must run per row, even on PG11+',
            'Add nullable column → batched backfill → SET NOT NULL → SET DEFAULT NOW().',
          ],
          [
            'CREATE INDEX',
            'SHARE lock — blocks all writes for the entire build (minutes on large tables)',
            'CREATE INDEX CONCURRENTLY — slower, but writes continue. atomic=False in Django.',
          ],
          [
            'ADD FOREIGN KEY / CHECK constraint',
            'Full table scan to validate every existing row, under a blocking lock',
            'ADD CONSTRAINT ... NOT VALID (instant), then VALIDATE CONSTRAINT (non-blocking scan).',
          ],
          [
            'SET NOT NULL on existing column',
            'Full table scan under ACCESS EXCLUSIVE to verify no NULLs',
            'CHECK (col IS NOT NULL) NOT VALID → VALIDATE → SET NOT NULL (PG12+ skips the rescan) → drop CHECK.',
          ],
          [
            'ALTER COLUMN TYPE (needs cast)',
            'Full table rewrite under ACCESS EXCLUSIVE (exceptions: varchar widening, int→bigint on PG14+)',
            'Expand/contract: new column → dual-write trigger → backfill → switch code → drop old.',
          ],
          [
            'RENAME COLUMN',
            'Instant at the DB level — but old app instances crash the moment the name changes',
            'Never rename directly in production. Expand/contract with a sync trigger (below).',
          ],
          [
            'DROP COLUMN / DROP TABLE',
            'Instant, but any deployed code still referencing it crashes; data is unrecoverable',
            'Deploy code that stops referencing it FIRST, then drop in a later migration.',
          ],
        ]}
      />

      <ConceptBlock title="Recipe 1: CREATE INDEX CONCURRENTLY">
        <p>
          <code>CONCURRENTLY</code> builds the index in multiple passes while writes continue,
          taking only SHARE UPDATE EXCLUSIVE. Two rules come with it. First, it{' '}
          <strong>cannot run inside a transaction block</strong> — which matters because Django
          wraps every migration in one by default (Section on Django below). Second, if it fails
          partway — deadlock, timeout, duplicate values on a unique index — it leaves behind an{' '}
          <strong>INVALID</strong> index: it takes up space and slows down writes but is never used
          by queries. You must find it, drop it, and retry.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- DANGEROUS: blocks all writes for the whole build
CREATE INDEX ON orders (user_id);

-- SAFE: writes continue (takes longer, worth it)
CREATE INDEX CONCURRENTLY idx_orders_user_id ON orders (user_id);

-- After a failed CONCURRENTLY run, find the corpse:
SELECT indexrelid::regclass, indisvalid
FROM pg_index
WHERE indrelid = 'orders'::regclass AND NOT indisvalid;

-- Clean up and retry:
DROP INDEX CONCURRENTLY idx_orders_user_id;
CREATE INDEX CONCURRENTLY idx_orders_user_id ON orders (user_id);`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Recipe 2: NOT VALID + VALIDATE — constraints without the freeze">
        <p>
          Adding a FK or CHECK constraint normally scans the entire table under a blocking lock to
          verify every existing row. The two-step splits that work: <code>NOT VALID</code> adds the
          constraint instantly — it&apos;s enforced for all <em>new</em> writes immediately,
          existing rows just aren&apos;t certified yet. Then <code>VALIDATE CONSTRAINT</code> does
          the full scan under SHARE UPDATE EXCLUSIVE, so reads and writes continue throughout.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Step 1: instant — enforced for new rows, old rows not yet checked
ALTER TABLE orders ADD CONSTRAINT fk_orders_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    NOT VALID;

-- Step 2: full scan without blocking reads/writes; run whenever
ALTER TABLE orders VALIDATE CONSTRAINT fk_orders_user;`}</pre>
        <p>
          The same route makes <strong>NOT NULL</strong> safe on a large table. A naive{' '}
          <code>SET NOT NULL</code> scans everything under ACCESS EXCLUSIVE. Instead: add{' '}
          <code>CHECK (email IS NOT NULL) NOT VALID</code>, validate it non-blockingly, then run{' '}
          <code>SET NOT NULL</code> — on PG12+ Postgres sees the validated constraint already proves
          it and skips the rescan. Drop the now-redundant CHECK at the end.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Recipe 3: expand/contract — the master pattern">
        <p>
          Renames and type changes can&apos;t be made safe with a lock trick, because the problem
          isn&apos;t just locks — it&apos;s that during a rolling deploy,{' '}
          <strong>old and new code run simultaneously</strong> and must both work against the same
          schema. The answer is to never change in place. Three phases: <strong>expand</strong> (add
          the new structure, backwards compatible), <strong>migrate</strong> (keep both in sync,
          backfill, switch code over), and <strong>contract</strong> (remove the old structure once
          nothing references it). A column rename, end to end:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- EXPAND: add the new column (instant, nullable)
ALTER TABLE users ADD COLUMN handle TEXT;

-- Keep new writes in sync with a trigger (dual-write):
CREATE OR REPLACE FUNCTION sync_handle() RETURNS TRIGGER AS $$
BEGIN NEW.handle = NEW.username; RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sync_handle
    BEFORE INSERT OR UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION sync_handle();

-- MIGRATE: backfill existing rows (batched — next section!)
UPDATE users SET handle = username WHERE handle IS NULL;  -- in batches

-- Deploy app code that reads and writes 'handle'

-- CONTRACT: only after every instance is on new code
DROP TRIGGER trg_sync_handle ON users;
DROP FUNCTION sync_handle();
ALTER TABLE users DROP COLUMN username;`}</pre>
        <p>
          This yields the <strong>deploy-order rule</strong> that saves you from the classic
          rolling-deploy crash: <em>additive</em> changes go DB-first (old code ignores a new
          column); <em>destructive</em> changes go code-first (the code must stop referencing a
          column <strong>before</strong> any migration drops it). Drop first and every old pod still
          serving traffic crashes on its next <code>SELECT</code> of the vanished column.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Backfilling large tables — batches, sleeps, monitoring">
        <p>
          <code>UPDATE users SET handle = username</code> on 10M rows is a three-headed bomb: it
          holds row locks on the whole table for minutes (blocking application writes), it writes
          old + new versions of every row at once — a WAL flood that spikes{' '}
          <strong>replication lag</strong> on every replica — and MVCC leaves 10M dead tuples of{' '}
          <strong>bloat</strong> for VACUUM to mop up. Batch it, and sleep between batches so
          replicas catch up:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`DO $$
DECLARE
    batch_size INT := 5000;
    min_id BIGINT; max_id BIGINT; current_id BIGINT;
BEGIN
    SELECT MIN(id), MAX(id) INTO min_id, max_id FROM users;
    current_id := min_id;
    WHILE current_id <= max_id LOOP
        UPDATE users SET handle = username
        WHERE id >= current_id AND id < current_id + batch_size
          AND handle IS NULL;
        current_id := current_id + batch_size;
        PERFORM pg_sleep(0.1);  -- let replication catch up, ease WAL pressure
    END LOOP;
END $$;

-- Monitor progress:
SELECT COUNT(*) FILTER (WHERE handle IS NULL) AS remaining,
       ROUND(100.0 * COUNT(*) FILTER (WHERE handle IS NOT NULL) / COUNT(*), 1) AS pct_done
FROM users;

-- Monitor replication lag while it runs:
SELECT client_addr,
       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes
FROM pg_stat_replication;`}</pre>
        <p>
          Tune the dials against reality: start at ~1000 rows per batch; if lag grows, shrink the
          batch or lengthen the sleep; if lag stays flat, grow the batch and finish sooner.
        </p>
        <p>
          And keep the backfill in its <strong>own migration</strong>, separate from the schema
          change. A single migration that adds a column, backfills millions of rows, and adds a
          constraint can&apos;t be partially rolled back, can&apos;t be monitored as a unit, and
          couples a millisecond deploy step to a multi-hour data job. Ship three: (A) add column —
          fast, safe; (B) backfill — separate deploy, monitorable, resumable; (C) add constraint —
          only after the backfill is verified.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Django specifics">
        <p>
          Django records applied migrations as rows in the <code>django_migrations</code> table
          (app, name, applied timestamp) and builds a dependency DAG from each file&apos;s{' '}
          <code>dependencies</code> to decide order. Everything above maps onto four tools:
        </p>
        <p>
          <strong>
            <code>atomic = False</code>
          </strong>{' '}
          — Django wraps each migration in a transaction, and <code>CREATE INDEX CONCURRENTLY</code>{' '}
          refuses to run inside one. Set <code>atomic = False</code> on the Migration class. The
          trade: a partial failure isn&apos;t rolled back, so check for INVALID indexes after any
          failed run.{' '}
          <strong>
            <code>RunSQL</code>
          </strong>{' '}
          — for everything Django&apos;s operations can&apos;t express: <code>NOT VALID</code>,{' '}
          <code>VALIDATE CONSTRAINT</code>, <code>lock_timeout</code>, <code>CONCURRENTLY</code>.
          Always give it a <code>reverse_sql</code> so the migration stays reversible.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`class Migration(migrations.Migration):
    atomic = False  # CONCURRENTLY cannot run in a transaction

    dependencies = [('orders', '0005_add_status_column')]

    operations = [
        migrations.RunSQL(
            sql="""
                CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_user_id
                ON orders (user_id);
            """,
            reverse_sql="DROP INDEX CONCURRENTLY IF EXISTS idx_orders_user_id;",
        ),
    ]`}</pre>
        <p>
          <strong>
            <code>SeparateDatabaseAndState</code>
          </strong>{' '}
          — decouples what the database does from what Django <em>believes</em>. For the
          expand/contract rename: migration 1 adds the column + trigger via{' '}
          <code>database_operations</code> with empty <code>state_operations</code> (Django still
          sees <code>username</code>); later, migration 2 does <code>RenameField</code> purely in{' '}
          <code>state_operations</code> with no DB change, since the column already exists.{' '}
          <strong>
            <code>--fake</code>
          </strong>{' '}
          (<code>manage.py migrate app 0003 --fake</code>) marks a migration applied without running
          it — for when the DB already has the schema. And before any production run,{' '}
          <strong>
            <code>sqlmigrate</code>
          </strong>{' '}
          (<code>manage.py sqlmigrate orders 0006</code>) prints the exact SQL a migration will
          execute — the only way to catch a hidden table rewrite or a non-concurrent{' '}
          <code>AddIndex</code> before it hits production.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Anti-patterns and the outages they cause">
        <p>
          <strong>No lock_timeout</strong>: your ALTER queues behind one long report, all traffic
          queues behind the ALTER, pool exhausted — a 10-minute outage from a migration that never
          ran. <strong>Django&apos;s AddIndex on a live table</strong>: it emits plain{' '}
          <code>CREATE INDEX</code>, which blocks every write for the whole build — checkouts and
          signups fail for minutes. Use <code>atomic=False</code> + RunSQL with CONCURRENTLY.{' '}
          <strong>RunPython bulk update in a transaction</strong>:{' '}
          <code>User.objects.update(...)</code> on 5M rows holds row locks for minutes inside the
          migration&apos;s transaction and stalls the app; batch it with <code>atomic=False</code>.{' '}
          <strong>Dropping a column before code stops using it</strong>: mid-rolling-deploy, old
          pods still SELECT the column and crash — a 500 storm that ends only when the deploy
          finishes. <strong>Mixing schema + data in one migration</strong>: when the backfill dies
          at row 3 million, you can&apos;t roll back the half-applied unit or retry just the data
          step — you&apos;re hand-editing production state at 2 AM.
        </p>
        <p>Before any production migration, run the checklist:</p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- 1. How big is the table? (rewrite cost)
SELECT relname, pg_size_pretty(pg_total_relation_size(relid)), n_live_tup
FROM pg_stat_user_tables WHERE relname = 'orders';

-- 2. Any long-running transactions to queue behind?
SELECT pid, now() - xact_start AS duration, query, state
FROM pg_stat_activity
WHERE state != 'idle' AND xact_start IS NOT NULL
  AND now() - xact_start > interval '30 seconds';

-- 3. Existing locks on the table?
SELECT pid, mode, granted, query
FROM pg_locks l JOIN pg_stat_activity a USING (pid)
WHERE relation = 'orders'::regclass;

-- 4. Seatbelts on:
SET lock_timeout = '3s';
SET statement_timeout = '60s';

-- 5. Preview the SQL:  python manage.py sqlmigrate orders 0006
-- 6. Backup / know your PITR window for anything destructive.`}</pre>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'ALTER TABLE takes ACCESS EXCLUSIVE, which conflicts with everything — and a merely WAITING ALTER blocks all new queries behind it. The outage starts when the ALTER queues, not when it runs.',
          'Never run production DDL without SET lock_timeout (and statement_timeout). A migration that fails fast is a retry; one that queues silently is an outage.',
          'Safe: nullable ADD COLUMN, constant default (PG11+), NOT VALID constraints. Unsafe: volatile defaults and type changes (table rewrite), naive SET NOT NULL, plain CREATE INDEX (blocks writes) — use CONCURRENTLY, which needs atomic=False in Django and leaves an INVALID index to clean up on failure.',
          'Renames, drops, and type changes use expand/contract: add new → trigger dual-write → batched backfill → switch code → contract. Destructive changes go code-first; additive go DB-first.',
          'Backfill in batches with pg_sleep between them — one giant UPDATE is a lock + WAL/replication-lag + bloat bomb. Monitor remaining rows and pg_stat_replication as it runs.',
          'Separate schema migrations from data migrations: each deployable, monitorable, and rollbackable on its own. Preview everything with sqlmigrate before it touches production.',
        ]}
      />

      <PracticeLab
        title="Migration safety drills"
        intro="Exercises 1–3 are audits: read the migration, give a verdict (safe / unsafe), and say exactly what goes wrong in production and how to fix it. Then you write the safe versions yourself."
        exercises={[
          {
            prompt:
              "Audit migration 1 — is this safe to run on a 40M-row orders table on PostgreSQL 15?\n\nclass Migration(migrations.Migration):\n    operations = [\n        migrations.AddField('Order', 'internal_ref',\n            models.TextField(null=True)),\n    ]",
            hint: 'What SQL does AddField with null=True emit? Does it rewrite anything? Is anything still missing before you would run it in production?',
            solution:
              "-- Verdict: SAFE (with one caveat).\n-- Emits: ALTER TABLE orders ADD COLUMN internal_ref text NULL;\n-- Nullable, no default → catalog-only change, no table rewrite, instant.\n-- Caveat: it still needs a brief ACCESS EXCLUSIVE lock, so it can\n-- queue behind a long transaction and cause the cascade.\n-- Production version:\nSET lock_timeout = '3s';\nALTER TABLE orders ADD COLUMN internal_ref text;\nRESET lock_timeout;",
            explanation:
              'Adding a nullable column with no default is the canonical safe change — Postgres only touches the catalog. But "safe DDL" still means "brief ACCESS EXCLUSIVE": without lock_timeout, even an instant ALTER can sit in the lock queue behind a long report and take the app down while doing nothing.',
          },
          {
            prompt:
              "Audit migration 2 — same 40M-row table:\n\nclass Migration(migrations.Migration):\n    operations = [\n        migrations.AddIndex('Order',\n            models.Index(fields=['user_id'], name='idx_orders_user')),\n        migrations.RunSQL(\n            \"ALTER TABLE orders ADD COLUMN synced_at timestamptz DEFAULT NOW();\"),\n    ]",
            hint: 'Two separate disasters here. What lock does Django’s AddIndex take? And is NOW() a constant?',
            solution:
              '-- Verdict: UNSAFE, twice.\n-- 1) AddIndex emits plain CREATE INDEX → SHARE lock → blocks ALL\n--    writes for the entire build (minutes at 40M rows).\n-- 2) DEFAULT NOW() is volatile → full table rewrite under\n--    ACCESS EXCLUSIVE, even on PG11+. Only CONSTANT defaults are free.\n-- Fix: three separate migrations:\n--   A (atomic=False): RunSQL CREATE INDEX CONCURRENTLY ...\n--   B: ADD COLUMN synced_at timestamptz;          -- nullable, instant\n--   C: batched backfill, then SET DEFAULT NOW() and (via the\n--      CHECK route) SET NOT NULL if required.',
            explanation:
              'The two most common false friends in one migration. Django’s AddIndex never uses CONCURRENTLY, and the PG11+ "fast default" optimization applies only to constants — NOW() must be evaluated per row, forcing the rewrite the optimization exists to avoid.',
          },
          {
            prompt:
              "Audit migration 3 — the team wants to drop a legacy column. The plan: merge this migration and the code change removing all references to legacy_score in the SAME deploy.\n\nclass Migration(migrations.Migration):\n    operations = [\n        migrations.RemoveField('Player', 'legacy_score'),\n    ]",
            hint: 'Migrations usually run at the START of a rolling deploy. What are the old pods doing while new pods roll out?',
            solution:
              '-- Verdict: UNSAFE — deploy-order bug, not a lock bug.\n-- The migration runs first, then pods roll one by one. Every pod\n-- still on OLD code SELECTs legacy_score (Django includes every\n-- model field in queries) → "column does not exist" → 500 storm\n-- until the rollout completes.\n-- Fix — two releases:\n--   Release 1: remove legacy_score from the model/code only.\n--     Optionally keep DB+state in sync using SeparateDatabaseAndState\n--     (state_operations=[RemoveField], database_operations=[]).\n--   Release 2: migration actually drops the column — now no\n--     running code references it. Note: the data is unrecoverable\n--     after the drop, so back up first.',
            explanation:
              'Destructive changes go code-first. The schema and every version of the code running during the deploy window must be compatible — a migration that is fine in isolation becomes an outage purely because of ordering.',
          },
          {
            prompt:
              'Write the Django migration that adds an index on orders(user_id, status) without blocking writes, and is reversible.',
            hint: 'Three ingredients: atomic = False on the class, RunSQL with CONCURRENTLY, and a reverse_sql that is also concurrent.',
            solution:
              'from django.db import migrations\n\nclass Migration(migrations.Migration):\n    atomic = False  # CONCURRENTLY cannot run inside a transaction\n\n    dependencies = [(\'orders\', \'0007_previous\')]\n\n    operations = [\n        migrations.RunSQL(\n            sql="""\n                CREATE INDEX CONCURRENTLY IF NOT EXISTS\n                idx_orders_user_status ON orders (user_id, status);\n            """,\n            reverse_sql="DROP INDEX CONCURRENTLY IF EXISTS idx_orders_user_status;",\n        ),\n    ]\n\n-- If it fails partway, find and remove the corpse before retrying:\n-- SELECT indexrelid::regclass FROM pg_index\n-- WHERE indrelid = \'orders\'::regclass AND NOT indisvalid;\n-- DROP INDEX CONCURRENTLY idx_orders_user_status;',
            explanation:
              'atomic=False lifts Django’s per-migration transaction so CONCURRENTLY can run. The cost: no rollback on partial failure — hence the INVALID-index check. IF NOT EXISTS makes the retry idempotent after cleanup.',
          },
          {
            prompt:
              'Write a batched backfill that copies username into the new handle column on a 10M-row users table, without spiking replication lag, plus the query you’d run to monitor progress.',
            setup: '-- handle was already added as a nullable TEXT column',
            hint: 'Walk id ranges in a loop; UPDATE only rows in the range where handle IS NULL; pg_sleep between batches. Progress is a COUNT(*) FILTER query.',
            solution:
              'DO $$\nDECLARE\n    batch_size INT := 5000;\n    min_id BIGINT; max_id BIGINT; current_id BIGINT;\nBEGIN\n    SELECT MIN(id), MAX(id) INTO min_id, max_id FROM users;\n    current_id := min_id;\n    WHILE current_id <= max_id LOOP\n        UPDATE users SET handle = username\n        WHERE id >= current_id AND id < current_id + batch_size\n          AND handle IS NULL;\n        current_id := current_id + batch_size;\n        PERFORM pg_sleep(0.1);\n    END LOOP;\nEND $$;\n\n-- Progress:\nSELECT COUNT(*) FILTER (WHERE handle IS NULL) AS remaining,\n       ROUND(100.0 * COUNT(*) FILTER (WHERE handle IS NOT NULL)\n             / COUNT(*), 1) AS pct_done\nFROM users;\n\n-- Watch replication lag while it runs:\nSELECT client_addr,\n       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes\nFROM pg_stat_replication;',
            explanation:
              'Small transactions release locks quickly; the sleep gives replicas time to replay WAL between batches. The handle IS NULL predicate makes the job resumable — kill it anytime and rerun. Tune batch size against observed lag: grows → smaller batches or longer sleeps.',
          },
          {
            prompt:
              'Write the full ordered plan (SQL + deploy steps) to rename users.username to handle with zero downtime, and separately the two-step SQL to add a foreign key orders.user_id → users.id on a large live table.',
            hint: 'Rename = expand/contract with a sync trigger; five phases. FK = NOT VALID then VALIDATE.',
            solution:
              "-- RENAME (expand/contract):\n-- 1. EXPAND: ALTER TABLE users ADD COLUMN handle TEXT;\n-- 2. Sync trigger so all new writes fill both columns:\nCREATE OR REPLACE FUNCTION sync_handle() RETURNS TRIGGER AS $$\nBEGIN NEW.handle = NEW.username; RETURN NEW; END;\n$$ LANGUAGE plpgsql;\nCREATE TRIGGER trg_sync_handle BEFORE INSERT OR UPDATE ON users\n    FOR EACH ROW EXECUTE FUNCTION sync_handle();\n-- 3. Batched backfill: UPDATE ... SET handle = username\n--    WHERE handle IS NULL (exercise 5 loop).\n-- 4. Deploy app code reading/writing handle\n--    (Django: SeparateDatabaseAndState + RenameField in state only).\n-- 5. CONTRACT (after ALL pods on new code):\nDROP TRIGGER trg_sync_handle ON users;\nDROP FUNCTION sync_handle();\nALTER TABLE users DROP COLUMN username;\n\n-- FOREIGN KEY (NOT VALID + VALIDATE):\nSET lock_timeout = '3s';\nALTER TABLE orders ADD CONSTRAINT fk_orders_user\n    FOREIGN KEY (user_id) REFERENCES users(id) NOT VALID;  -- instant\nRESET lock_timeout;\nALTER TABLE orders VALIDATE CONSTRAINT fk_orders_user;     -- non-blocking scan",
            explanation:
              'The rename never has a moment where any running code version is broken: both columns exist and stay in sync through the whole window. The FK two-step enforces the constraint for new writes immediately while the expensive certification of old rows happens under SHARE UPDATE EXCLUSIVE, with traffic flowing.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'On PostgreSQL 10, a "trivial" migration ran ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT \'free\' on a 30M-row table. The site went down for 30 seconds-plus. The same migration on PG14 was instant. Why?',
            options: [
              'PG10 had a bug in ALTER TABLE that later versions patched',
              'Before PG11, ADD COLUMN with a default rewrote every row under ACCESS EXCLUSIVE; PG11+ stores a constant default in the catalog instead',
              'PG14 runs ALTER TABLE with a weaker lock, so queries were never blocked',
            ],
            answer: 1,
            explanation:
              'PG11 introduced "fast defaults": a constant default lives in the catalog and is filled in at read time, so no rows are touched. Pre-PG11, the same statement physically rewrote 30M rows while holding ACCESS EXCLUSIVE. Note the optimization only covers constants — DEFAULT NOW() still rewrites the table on every version.',
          },
          {
            question:
              'Your ALTER TABLE hung for 10 minutes and the app went down — yet pg_stat_activity showed the ALTER never actually started working; it was waiting, and so was everything else. What was missing from the migration?',
            options: [
              'SET lock_timeout — the ALTER queued indefinitely behind a long-running transaction, and all new queries queued behind the ALTER',
              'CONCURRENTLY on the ALTER TABLE statement',
              'An index on the column being altered, to speed up the lock acquisition',
            ],
            answer: 0,
            explanation:
              'The lock-queue cascade: a long transaction held ACCESS SHARE, the ALTER waited for ACCESS EXCLUSIVE, and the fair lock queue made every new query wait behind the ALTER. lock_timeout would have aborted the ALTER after seconds, draining the queue. (CONCURRENTLY is an option for CREATE INDEX, not ALTER TABLE.)',
          },
          {
            question:
              'A migration added an index on a busy 20M-row orders table and every INSERT and UPDATE hung until it finished — checkout was down for 4 minutes. Reads kept working. What happened?',
            options: [
              'The index build consumed all disk I/O, starving writes',
              'Plain CREATE INDEX takes a SHARE lock: reads pass, all writes block for the whole build — it needed CREATE INDEX CONCURRENTLY (with atomic=False in Django)',
              'The table needed VACUUM FULL before an index could be added safely',
            ],
            answer: 1,
            explanation:
              'SHARE conflicts with ROW EXCLUSIVE — exactly the lock every INSERT/UPDATE/DELETE takes — which is why reads survived and writes froze. CONCURRENTLY builds in multiple passes under SHARE UPDATE EXCLUSIVE so writes continue; the trade-offs are a slower build, no transaction block (Django atomic=False), and an INVALID index to clean up if it fails.',
          },
          {
            question:
              'A release shipped a migration dropping users.legacy_flag together with the code change removing it. During the rolling deploy, error rates spiked: old pods threw "column legacy_flag does not exist". What is the correct sequencing?',
            options: [
              'Run the migration at the end of the deploy instead of the beginning',
              'Ship release 1 with only the code change (nothing references the column), then drop the column in a later release — destructive changes go code-first',
              'Wrap the DROP COLUMN in a transaction so old pods see the column until commit',
            ],
            answer: 1,
            explanation:
              'The migration ran first, then pods rolled gradually — old pods still queried the column and crashed. Moving the migration to the end only shrinks the window (and breaks on rollback). The rule is two releases: code stops referencing the column, fully deployed, THEN a migration drops it. A transaction can’t help — once committed, the column is gone for everyone.',
          },
          {
            question:
              'One migration adds total_cents, runs a RunPython backfill over 8M rows, and then adds a NOT NULL constraint. The backfill dies at row 3M with a data error. Now the deploy is stuck and the migration can neither complete nor cleanly roll back. What was the design mistake?',
            options: [
              'The backfill should have used raw SQL instead of the ORM',
              'Schema change and data migration were mixed in one unit — they should be separate migrations: add column, then batched backfill, then constraint, each deployable and rollbackable alone',
              'The migration was missing atomic = False, which would have let it resume',
            ],
            answer: 1,
            explanation:
              'Three concerns with completely different risk profiles fused into one all-or-nothing unit: a millisecond schema change, a multi-hour data job, and a constraint that must come last. Split into A/B/C, a failed backfill is just a job to fix and rerun — the deploy pipeline is never blocked and the constraint waits until the data is verified. Raw SQL and atomic=False don’t fix the coupling.',
          },
          {
            question:
              'You must add a CHECK (price > 0) constraint to a 50M-row products table that takes constant write traffic. Which approach avoids blocking?',
            options: [
              'ALTER TABLE products ADD CONSTRAINT chk CHECK (price > 0); — CHECK constraints are metadata-only and always instant',
              'Add the constraint at night when traffic is lower; there is no other way',
              'ADD CONSTRAINT ... CHECK (price > 0) NOT VALID (instant, enforced for new writes), then VALIDATE CONSTRAINT later — the validation scan runs under SHARE UPDATE EXCLUSIVE, so reads and writes continue',
            ],
            answer: 2,
            explanation:
              'A plain ADD CONSTRAINT CHECK must scan all 50M rows under a blocking lock before it returns. NOT VALID splits enforcement (immediate, for new rows) from certification of existing rows (VALIDATE, non-blocking). The same two-step is the safe route for foreign keys and — via a CHECK proxy — for SET NOT NULL on PG12+.',
          },
          {
            question:
              'A CREATE INDEX CONCURRENTLY run was killed by statement_timeout halfway through. Writes on the table now seem slightly slower, and the query planner never uses the new index. What state is the database in, and what do you do?',
            options: [
              'The index build resumes automatically on the next VACUUM; wait it out',
              'A half-built INVALID index remains: it is maintained on every write but never used for reads — find it via pg_index WHERE NOT indisvalid, DROP INDEX CONCURRENTLY, and retry',
              'Nothing remains — CONCURRENTLY cleans up after itself on failure',
            ],
            answer: 1,
            explanation:
              'A failed CONCURRENTLY build leaves an INVALID index behind: pure cost (write amplification, disk) with zero benefit. Nothing cleans it up automatically. This is also why atomic=False Django migrations need a post-failure check — there was no transaction to roll the mess back.',
          },
          {
            question:
              'You need to backfill a new column across 25M rows. A teammate proposes a single UPDATE users SET handle = username; inside the migration, arguing "it’s one statement, so it’s atomic and clean". What is wrong with that?',
            options: [
              'Single UPDATEs cannot set values derived from another column',
              'It holds row locks across the whole table for minutes, floods the WAL and spikes replica lag, and leaves 25M dead tuples of bloat — backfill in batches with pg_sleep between them, and monitor lag',
              'Nothing — one statement is exactly right; batching just adds complexity',
            ],
            answer: 1,
            explanation:
              'The atomicity is precisely the problem: one giant transaction means minutes of blocked application writes, a WAL burst replicas must replay (lag → stale reads, failover risk), and an MVCC old-version copy of every row for VACUUM to clear. Batched updates with sleeps trade wall-clock time for a system that stays healthy — and the IS NULL predicate makes the job resumable.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
