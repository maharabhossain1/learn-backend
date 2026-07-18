import type { Metadata } from 'next';
import Link from 'next/link';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Capstone 07 · Zero-Downtime Migration',
  description:
    'Rename and retype a column on a 5M-row live table with zero failed requests — expand/contract, dual writes, batched backfill, lock_timeout discipline — and lock down the database roles while you are at it.',
};

export default function ZeroDowntimeMigrationPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 07"
        title="Zero-Downtime Migration"
        intro="Launch happened. The directory feature went live, traffic went 40×, and — for better and worse — Maktabah now has real users reading real books every second of the day. That changes the rules: a maintenance window is no longer 'nobody will notice', it's a support queue full of angry readers mid-surah. This sprint I have two tickets for you, and they're both about touching production without breaking it. One is a schema change on our biggest, hottest table. The other came out of last week's security review, and it made me sweat."
      />

      <ConceptBlock title="The ticket — two of them, actually">
        <p>
          <strong>TICKET A (product / analytics).</strong> Analytics is building reading-time
          reports and they have two complaints about <code>reading_events</code>: the column{' '}
          <code>seconds_read</code> loses precision (mobile clients already measure in milliseconds
          and round down), and the name says nothing about what it measures. They want it renamed
          and retyped: <code>seconds_read INT</code> must become <code>duration_ms BIGINT</code>,
          with existing values converted (×1000). The table has 5M+ rows and takes writes every
          second — every reader on the site posts to <code>POST /api/reading-events/</code> as they
          read.
        </p>
        <p>
          <strong>TICKET B (security review finding, severity: high).</strong> The reviewer&apos;s
          exact words: &quot;The application connects as the <code>postgres</code> superuser. If
          this credential leaks — one SQL injection, one leaked <code>.env</code> in a public repo —
          we lose everything: every table, every user&apos;s private bookmarks, the password hashes,
          the lot.&quot; We&apos;re fixing that this sprint, not next.
        </p>
        <p>Acceptance criteria, Ticket A:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            The rename + type change ships across{' '}
            <strong>multiple deploys with zero failed requests</strong>: expand → dual-write →
            backfill in batches → switch reads → contract. No step may break the code version
            running at the time.
          </li>
          <li>
            Every DDL migration sets <code>lock_timeout</code> — a migration that can&apos;t get its
            lock must fail fast, never queue.
          </li>
          <li>
            Any new index goes in via <code>CREATE INDEX CONCURRENTLY</code> in a migration with{' '}
            <code>atomic = False</code>.
          </li>
          <li>
            A written deploy plan exists: which migration ships with which code version, in what
            order, and what the rollback is at each step.
          </li>
        </ul>
        <p>Acceptance criteria, Ticket B:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Three roles: <code>maktabah_app</code> (CRUD only), <code>maktabah_readonly</code>{' '}
            (SELECT only, for analytics and debugging), <code>maktabah_migrate</code> (DDL, owns the
            tables, runs migrations).
          </li>
          <li>
            The Django app connects as <code>maktabah_app</code>. Migrations run as{' '}
            <code>maktabah_migrate</code>. Nothing connects as <code>postgres</code> anymore.
          </li>
          <li>
            A demonstrated blast radius: show that <code>maktabah_app</code> cannot{' '}
            <code>DROP TABLE</code> and cannot read <code>pg_shadow</code>.
          </li>
          <li>
            <code>ALTER DEFAULT PRIVILEGES</code> is configured so tables created by future
            migrations are automatically granted to the app and readonly roles — no &quot;permission
            denied&quot; surprises after the next deploy.
          </li>
        </ul>
      </ConceptBlock>

      <ConceptBlock title="Why the obvious ALTER is a 4-minute outage (we know — we caused one)">
        <p>
          Before you reach for <code>ALTER TABLE reading_events RENAME COLUMN ...</code> followed by{' '}
          <code>ALTER COLUMN ... TYPE bigint</code>, some history. Eight months ago, before your
          time, an engineer ran a &quot;quick&quot; <code>ALTER COLUMN TYPE</code> on a live table
          during lunch. Postgres took an <strong>ACCESS EXCLUSIVE</strong> lock — the lock that
          conflicts with everything, including plain SELECTs — and then rewrote every row of the
          table to the new format. On today&apos;s <code>reading_events</code> that rewrite is 5M+
          rows of disk I/O; back then it was smaller and still took minutes. But the rewrite
          wasn&apos;t even the worst part. A long-running analytics query held a read lock, so the
          ALTER <em>queued behind it</em> — and because lock waiters form a strict queue, every
          incoming SELECT and INSERT then queued behind the ALTER. The app&apos;s connection pool
          filled with waiting queries, health checks timed out, and the site was down for 4 minutes.
          Postgres showed almost no CPU usage the whole time. Everyone was just waiting.
        </p>
        <p>
          That&apos;s the lock-queue cascade, and{' '}
          <Link href="/learn/databases/migrations" className="text-primary underline">
            lesson 14 — Zero-Downtime Migrations
          </Link>{' '}
          walks through it step by step, plus the lock hierarchy and the safe/unsafe DDL catalog. Go
          re-read it if it&apos;s fuzzy — this milestone assumes it. The two facts that matter here:
          a column <strong>rename</strong> is metadata-only in Postgres but breaks every running
          copy of the old code the instant it commits (old code SELECTs a column that no longer
          exists), and an INT→BIGINT <strong>type change rewrites the whole table</strong> under
          ACCESS EXCLUSIVE. Neither is shippable as-is on a table taking writes every second. So we
          don&apos;t rename and we don&apos;t retype — we build the new column next to the old one
          and walk away from the old one in phases.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The five-phase plan, applied to seconds_read → duration_ms">
        <p>
          This is expand/contract from lesson 14, made concrete. The rule that keeps every phase
          safe:{' '}
          <strong>
            at every moment, the schema must support both the code version that&apos;s running and
            the one you&apos;re about to deploy
          </strong>{' '}
          — because during a rolling deploy, both run at once. Note the unit conversion is baked in:
          wherever a value crosses from old to new, it&apos;s <code>seconds_read × 1000</code>.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The deploy plan — which migration ships with which code version"
        columns={['Phase', 'Schema change that ships', 'Code version — reads from / writes to']}
        rows={[
          [
            '0 · Today',
            'None — seconds_read INT is the only column',
            'v1 — reads seconds_read / writes seconds_read',
          ],
          [
            '1 · Expand',
            'ADD COLUMN duration_ms BIGINT NULL — no default, no NOT NULL, metadata-only',
            'v2 (same deploy) — reads seconds_read / writes BOTH columns (dual-write)',
          ],
          [
            '2 · Backfill',
            'No DDL — a management command UPDATEs old rows in 10k batches, off-peak',
            'v2 unchanged — still reads seconds_read / writes both',
          ],
          [
            '3 · Switch reads',
            'CREATE INDEX CONCURRENTLY for the new analytics index (atomic = False)',
            'v3 — reads duration_ms / still writes both (rollback = redeploy v2)',
          ],
          [
            '4 · Contract',
            'SET NOT NULL (via validated CHECK), then DROP COLUMN seconds_read — only after v4 is fully rolled out',
            'v4 — reads duration_ms / writes duration_ms only',
          ],
        ]}
      />

      <ConceptBlock title="Backfilling 5M rows without paging yourself">
        <p>
          One giant <code>UPDATE reading_events SET duration_ms = seconds_read * 1000</code> is
          almost as bad as the ALTER: it row-locks 5M rows in one transaction, generates 5M dead
          tuples in one shot (hello, VACUUM debt — remember{' '}
          <Link href="/learn/databases/mvcc-vacuum" className="text-primary underline">
            MVCC &amp; VACUUM
          </Link>
          ), holds a snapshot open for the whole run, and produces a wall of WAL that a replica has
          to replay. The pattern instead: batch by primary key, sleep between batches, make it
          resumable.
        </p>
        <CodeBlock
          code={`-- One batch. Repeat until 0 rows updated.
UPDATE reading_events
   SET duration_ms = seconds_read::bigint * 1000
 WHERE id IN (
       SELECT id FROM reading_events
        WHERE duration_ms IS NULL
        ORDER BY id
        LIMIT 10000
 );
-- sleep 200ms, then next batch`}
          language="sql"
          className="mt-3"
        />
        <p>
          The <code>WHERE duration_ms IS NULL</code> predicate is what makes it resumable — kill the
          command at batch 300, restart it tomorrow, it picks up where it left off. And it only
          works because <strong>dual-write shipped first</strong>: every row inserted after v2
          deployed already has <code>duration_ms</code> set, so the NULL set only shrinks. The sleep
          between batches isn&apos;t politeness — it gives VACUUM room to keep up and, once we add a
          read replica (that&apos;s next milestone — this backfill is exactly the kind of WAL
          firehose that creates <strong>replication lag</strong>), it stops us from pushing the
          replica seconds behind the primary. Watch <code>pg_stat_activity</code> while it runs;
          each batch should take tens of milliseconds.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Django specifics — making the ORM tell the truth">
        <p>
          Three Django mechanics carry this ticket. First, <code>atomic = False</code> on any
          migration containing <code>CREATE INDEX CONCURRENTLY</code> — CIC refuses to run inside a
          transaction block, and Django wraps migrations in one by default. Second,{' '}
          <code>SeparateDatabaseAndState</code> for the endgame: by phase 4 your model only has{' '}
          <code>duration_ms</code>, and you need Django&apos;s migration state to agree with that
          while you control the exact SQL that runs (a guarded <code>DROP COLUMN</code>) — if you
          instead let <code>makemigrations</code> diff its way there, it may emit a{' '}
          <code>RENAME COLUMN</code> or a naked <code>DROP</code> at the wrong moment. Third, the
          non-negotiable habit:{' '}
          <strong>
            every migration gets a <code>sqlmigrate</code> preview before it ships
          </strong>
          . <code>docker compose exec web python manage.py sqlmigrate library 0012</code> shows you
          the exact SQL; you are checking for table rewrites, missing <code>CONCURRENTLY</code>, and
          surprise <code>NOT NULL</code>s. Paste that output into the PR description — the reviewer
          approves SQL, not Python.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Ticket B — three roles, and why migrations get their own">
        <p>
          The role design comes straight from{' '}
          <Link href="/learn/databases/database-security" className="text-primary underline">
            lesson 16 — Database Security
          </Link>{' '}
          (roles, GRANTs, and default privileges — we won&apos;t re-teach it). The project-specific
          decision is the split: <code>maktabah_migrate</code> <strong>owns</strong> every table and
          is the only role that can run DDL; <code>maktabah_app</code> gets exactly{' '}
          <code>SELECT, INSERT, UPDATE, DELETE</code> and sequence usage;{' '}
          <code>maktabah_readonly</code> gets <code>SELECT</code>. Why must the app not own its
          tables? Because in Postgres, <strong>ownership is DDL power</strong> — the owner can DROP,
          TRUNCATE, and ALTER regardless of GRANTs. If the app role owns the tables, then the
          credential sitting in every app container&apos;s environment can destroy the schema, and a
          SQL injection that escalates to arbitrary statements can too. With the split, a leaked app
          credential caps out at data-level damage (bad enough — but recoverable from backups and
          audit logs), never <code>DROP TABLE reading_events</code>. Migrations run rarely, from CI
          or an operator&apos;s shell, so the powerful credential lives in one place instead of two
          hundred containers.
        </p>
        <p>
          The trap everyone hits a week later: GRANTs apply to tables that <em>exist now</em>. Your
          next migration creates a table as <code>maktabah_migrate</code>, the app was never granted
          anything on it, and the first request that touches it 500s with &quot;permission
          denied&quot;. <code>ALTER DEFAULT PRIVILEGES FOR ROLE maktabah_migrate</code> fixes that
          class of bug permanently — it&apos;s in the lab below, and it&apos;s part of acceptance.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'On a live table, rename + retype is never one migration. Expand → dual-write → backfill → switch reads → contract, each phase compatible with the code running during the rollout.',
          'ALTER COLUMN TYPE rewrites the table under ACCESS EXCLUSIVE, and the lock queue means one long-running query ahead of your DDL turns into a full outage behind it. lock_timeout on every migration makes DDL fail fast instead of queueing.',
          'Backfills go in primary-key batches with a WHERE new_col IS NULL predicate (resumable) and a sleep (VACUUM and replicas need to breathe). Dual-write must be live before the backfill starts, or the NULL set never stops growing.',
          'CREATE INDEX CONCURRENTLY requires atomic = False; SeparateDatabaseAndState lets Django model state and hand-written DDL diverge on purpose; sqlmigrate output goes in every migration PR.',
          'The app role gets CRUD, never ownership — owners can DROP and ALTER regardless of GRANTs. Migrations run as a separate role that owns the schema, and ALTER DEFAULT PRIVILEGES keeps future tables granted automatically.',
          'The deploy plan is a deliverable: which migration ships with which code version, and the rollback at each step. If you cannot write it down, you do not understand your own migration.',
        ]}
      />

      <PracticeLab
        title="The work"
        intro="Ticket sub-tasks, in deploy order. Do each in your Maktabah repo and prove it against your seeded 5M-row reading_events before revealing the reference. sqlmigrate everything."
        exercises={[
          {
            prompt:
              'Phase 1 — Expand. Add duration_ms to ReadingEvent and write the migration: BIGINT, nullable, no default. Run sqlmigrate and confirm the SQL is a metadata-only ADD COLUMN (no rewrite, no NOT NULL). Explain in the PR why null=True and the absence of a default are load-bearing.',
            setup:
              "# library/models.py (current)\nclass ReadingEvent(models.Model):\n    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)\n    chapter = models.ForeignKey(Chapter, on_delete=models.CASCADE)\n    occurred_at = models.DateTimeField()\n    seconds_read = models.IntegerField()\n\n    class Meta:\n        db_table = 'reading_events'",
            hint: 'A nullable column with no default is a pure catalog change in Postgres — instant at any table size. Anything that forces a value into 5M existing rows is a rewrite. models.BigIntegerField(null=True) is the whole trick.',
            solution:
              "# library/models.py — add the field, keep seconds_read\nclass ReadingEvent(models.Model):\n    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)\n    chapter = models.ForeignKey(Chapter, on_delete=models.CASCADE)\n    occurred_at = models.DateTimeField()\n    seconds_read = models.IntegerField()\n    duration_ms = models.BigIntegerField(null=True)\n\n    class Meta:\n        db_table = 'reading_events'\n\n# library/migrations/0012_readingevent_duration_ms.py\nfrom django.db import migrations, models\n\nclass Migration(migrations.Migration):\n    dependencies = [('library', '0011_previous')]\n\n    operations = [\n        migrations.RunSQL(\n            \"SET LOCAL lock_timeout = '5s'\",\n            reverse_sql=migrations.RunSQL.noop,\n        ),\n        migrations.AddField(\n            model_name='readingevent',\n            name='duration_ms',\n            field=models.BigIntegerField(null=True),\n        ),\n    ]\n\n# Preview before shipping:\n#   docker compose exec web python manage.py sqlmigrate library 0012\n# Expected SQL (approximately):\n#   BEGIN;\n#   SET LOCAL lock_timeout = '5s';\n#   ALTER TABLE \"reading_events\" ADD COLUMN \"duration_ms\" bigint NULL;\n#   COMMIT;",
            explanation:
              'ADD COLUMN with NULL and no default is a catalog-only change — it commits in milliseconds on 5M rows because no existing row is touched. Add a default or NOT NULL and you either rewrite the table (old Postgres) or force a decision about 5M existing rows you cannot answer yet. The ACCESS EXCLUSIVE lock is still taken, just for an instant — which is why lock_timeout still matters: if a long analytics query holds the table, this migration should fail in 5s and get retried, not sit in the lock queue blocking every reader. A senior reviewer will ask: what happens to rows inserted between this deploy and the dual-write deploy? Answer: none exist — v2 code (dual-write) ships in the same deploy as this migration, and migrations run before the new code takes traffic.',
          },
          {
            prompt:
              'Phase 1, same deploy — dual-write. Change the write path so every new reading event stores both seconds_read and duration_ms (duration_ms = seconds_read × 1000). Reads must still come from seconds_read everywhere. Cover the POST /api/reading-events/ path and any bulk writes.',
            hint: 'A save() override on the model is the narrowest net — but bulk_create() skips save(). Check whether anything in your codebase bulk-inserts reading events (seed scripts do; they can keep bypassing, they are not production traffic).',
            solution:
              "# library/models.py\nclass ReadingEvent(models.Model):\n    # ... fields as in exercise 1 ...\n\n    def save(self, *args, **kwargs):\n        if self.duration_ms is None and self.seconds_read is not None:\n            self.duration_ms = self.seconds_read * 1000\n        super().save(*args, **kwargs)\n\n# library/serializers.py — the API contract does NOT change:\n# clients still send seconds_read, and readers still receive it.\nclass ReadingEventSerializer(serializers.ModelSerializer):\n    class Meta:\n        model = ReadingEvent\n        fields = ['id', 'chapter', 'seconds_read', 'occurred_at']\n\n# The leaderboard / progress aggregates keep reading seconds_read in v2:\n#   .aggregate(total=Sum('seconds_read'))   # unchanged until phase 3\n\n# If any code path uses bulk_create for events, set both fields explicitly:\nReadingEvent.objects.bulk_create([\n    ReadingEvent(\n        user=u, chapter=c, occurred_at=ts,\n        seconds_read=s, duration_ms=s * 1000,\n    )\n    for (u, c, ts, s) in rows\n])",
            explanation:
              'Dual-write is the hinge of the whole plan: from this deploy on, the set of rows with NULL duration_ms is frozen — only the backfill shrinks it. The save() override is deliberate about direction: seconds_read stays the source of truth and duration_ms is derived, so a bug here can only corrupt the new column, which nobody reads yet. The classic hole is bulk paths — bulk_create, update(), raw SQL — that skip save(); grep for them. Interviewer probe: why not a database trigger instead? A trigger cannot be forgotten by app code, which is a real argument — but it hides the write in the database, fires on the backfill UPDATE too (wasted work or worse), and needs its own migration to remove at contract time. Either is defensible; ours keeps the logic where the team looks first.',
          },
          {
            prompt:
              'Phase 2 — the backfill. Write a management command backfill_duration_ms that converts historical rows in batches of 10,000 with a 200ms sleep, logs progress, and is safe to kill and re-run. Run it against your 5M seeded rows and record how long it takes.',
            hint: 'Loop: UPDATE ... WHERE id IN (SELECT id ... WHERE duration_ms IS NULL ORDER BY id LIMIT n), check cursor.rowcount, sleep, repeat until a batch updates fewer rows than the batch size. Each batch is its own transaction — that is what keeps dead tuples and lock hold-times small.',
            solution:
              "# library/management/commands/backfill_duration_ms.py\nimport time\n\nfrom django.core.management.base import BaseCommand\nfrom django.db import connection\n\n\nclass Command(BaseCommand):\n    help = 'Backfill reading_events.duration_ms from seconds_read in batches.'\n\n    def add_arguments(self, parser):\n        parser.add_argument('--batch-size', type=int, default=10_000)\n        parser.add_argument('--sleep', type=float, default=0.2)\n\n    def handle(self, *args, **opts):\n        batch_size, sleep_s = opts['batch_size'], opts['sleep']\n        total = 0\n        start = time.monotonic()\n        while True:\n            with connection.cursor() as cur:  # one txn per batch (autocommit)\n                cur.execute(\n                    '''\n                    UPDATE reading_events\n                       SET duration_ms = seconds_read::bigint * 1000\n                     WHERE id IN (\n                           SELECT id FROM reading_events\n                            WHERE duration_ms IS NULL\n                            ORDER BY id\n                            LIMIT %s\n                     )\n                    ''',\n                    [batch_size],\n                )\n                updated = cur.rowcount\n            total += updated\n            elapsed = time.monotonic() - start\n            self.stdout.write(\n                f'backfilled {total:,} rows in {elapsed:,.0f}s '\n                f'(last batch: {updated})'\n            )\n            if updated < batch_size:\n                break\n            time.sleep(sleep_s)\n        self.stdout.write(self.style.SUCCESS(f'done — {total:,} rows'))\n\n# Run it (off-peak, in a resilient shell or nohup):\n#   docker compose exec web python manage.py backfill_duration_ms\n# 5M rows / 10k per batch = ~500 batches; with ~50ms per batch + 200ms\n# sleep, expect roughly 2-3 minutes on the seed box.\n\n# Verify completion before phase 3:\n#   SELECT count(*) FROM reading_events WHERE duration_ms IS NULL;  -- must be 0\n#   SELECT count(*) FROM reading_events\n#    WHERE duration_ms <> seconds_read::bigint * 1000;              -- must be 0",
            explanation:
              "Every design choice maps to a failure mode. Batch-per-transaction keeps row locks short (writers on POST /api/reading-events/ never wait more than one batch) and lets VACUUM reclaim dead tuples as you go instead of facing 5M at once. WHERE duration_ms IS NULL makes it resumable and idempotent — rerunning after a crash re-selects only unfinished rows. ORDER BY id gives the subquery an index path (the PK) instead of a scan-and-filter. The sleep bounds WAL production per second, which matters the moment a replica exists: a backfill that outruns replication replay is how you get a replica minutes behind, which is milestone 8's opening scene. The ::bigint cast on seconds_read before ×1000 avoids INT overflow on pathological values (2.1M seconds is only ~25 days — retried clients have sent worse). Interviewer probe: why not UPDATE ... LIMIT directly? Postgres has no UPDATE ... LIMIT; the id IN (subquery) shape is the standard workaround.",
          },
          {
            prompt:
              'Phases 3 + 4 — switch reads, then contract. Ship v3: all aggregates (progress, streak, leaderboard) read duration_ms, plus a migration adding the new leaderboard index CONCURRENTLY. Then ship v4: code stops writing seconds_read, and two migrations land — SET NOT NULL on duration_ms safely, and DROP COLUMN seconds_read via SeparateDatabaseAndState.',
            setup:
              '-- Pre-flight for phase 3 (both must return 0):\nSELECT count(*) FROM reading_events WHERE duration_ms IS NULL;\nSELECT count(*) FROM reading_events\n WHERE duration_ms <> seconds_read::bigint * 1000;',
            hint: 'CIC needs atomic = False (django.contrib.postgres.operations.AddIndexConcurrently). For NOT NULL without a table scan under ACCESS EXCLUSIVE: CHECK ... NOT VALID, then VALIDATE CONSTRAINT, then SET NOT NULL (PG12+ reuses the validated check and skips the scan). The DROP ships only after v4 is on every pod — old code still SELECTs seconds_read.',
            solution:
              "# ---- v3 code: aggregates switch (API converts back to seconds for now)\nSum('duration_ms')  # everywhere Sum('seconds_read') was; divide by 1000 at the edge\n\n# library/migrations/0013_leaderboard_idx.py — ships with v3\nfrom django.contrib.postgres.operations import AddIndexConcurrently\nfrom django.db import migrations, models\n\nclass Migration(migrations.Migration):\n    atomic = False  # CREATE INDEX CONCURRENTLY cannot run in a transaction\n    dependencies = [('library', '0012_readingevent_duration_ms')]\n\n    operations = [\n        AddIndexConcurrently(\n            model_name='readingevent',\n            index=models.Index(\n                fields=['occurred_at', 'user'],\n                name='re_leaderboard_ms_idx',\n            ),\n        ),\n    ]\n\n# ---- v4, migration 1: NOT NULL without freezing the table\n# library/migrations/0014_duration_ms_not_null.py\nfrom django.db import migrations\n\nclass Migration(migrations.Migration):\n    atomic = False  # each statement commits alone; VALIDATE runs lock-light\n    dependencies = [('library', '0013_leaderboard_idx')]\n\n    operations = [\n        migrations.RunSQL(\n            [\n                \"SET lock_timeout = '5s'\",\n                'ALTER TABLE reading_events ADD CONSTRAINT duration_ms_nn '\n                'CHECK (duration_ms IS NOT NULL) NOT VALID',\n                # full scan, but only SHARE UPDATE EXCLUSIVE — writes continue:\n                'ALTER TABLE reading_events VALIDATE CONSTRAINT duration_ms_nn',\n                # PG12+: sees the validated CHECK, skips its own scan:\n                'ALTER TABLE reading_events ALTER COLUMN duration_ms SET NOT NULL',\n                'ALTER TABLE reading_events DROP CONSTRAINT duration_ms_nn',\n            ],\n            reverse_sql=[\n                'ALTER TABLE reading_events ALTER COLUMN duration_ms DROP NOT NULL',\n            ],\n        ),\n    ]\n\n# ---- v4, migration 2: drop the old column — model state and SQL diverge\n# library/migrations/0015_drop_seconds_read.py\nfrom django.db import migrations\n\nclass Migration(migrations.Migration):\n    dependencies = [('library', '0014_duration_ms_not_null')]\n\n    operations = [\n        migrations.SeparateDatabaseAndState(\n            state_operations=[\n                migrations.RemoveField(\n                    model_name='readingevent', name='seconds_read',\n                ),\n            ],\n            database_operations=[\n                migrations.RunSQL(\n                    \"SET LOCAL lock_timeout = '5s'; \"\n                    'ALTER TABLE reading_events DROP COLUMN seconds_read;',\n                    reverse_sql='ALTER TABLE reading_events '\n                    'ADD COLUMN seconds_read integer NULL;',\n                ),\n            ],\n        ),\n    ]\n\n# v4 model: seconds_read gone, save() override deleted,\n# duration_ms = models.BigIntegerField()  # null=True removed\n\n# Deploy plan (the written artifact acceptance asks for):\n#   Deploy 1: migration 0012 + code v2 (dual-write). Rollback: redeploy v1.\n#   Off-peak: backfill_duration_ms; verify both counts = 0.\n#   Deploy 2: migration 0013 + code v3 (read new). Rollback: redeploy v2.\n#   Soak 24-48h watching error rates and analytics parity.\n#   Deploy 3: code v4 first, fully rolled out; then 0014 + 0015.\n#             Rollback after 0015: reverse migration re-adds the column\n#             NULLABLE — old data is gone. This step is the one-way door;\n#             that is why it ships last and alone.",
            explanation:
              "Phase 3 is the reversible rehearsal: if analytics numbers look wrong reading duration_ms, redeploy v2 and nothing was lost — that is why reads switch before writes stop. The NOT NULL dance exists because a bare SET NOT NULL scans the whole table while holding ACCESS EXCLUSIVE; NOT VALID + VALIDATE does the scan under SHARE UPDATE EXCLUSIVE, so 5M rows get checked while inserts continue. SeparateDatabaseAndState is the honest way to end the story: Django's state records RemoveField (so future makemigrations diffs are clean) while the database ran your guarded SQL, not an auto-generated statement at an uncontrolled moment. The strictest ordering rule in the plan: DROP COLUMN only after zero running code references seconds_read — during a rolling deploy of v4, v3 pods still write it, so the drop cannot ship in the same release. Interviewer probe: why is the reverse_sql of 0015 'wrong'? It restores the column but not the data — a reminder that contract-phase rollbacks are restores from backup, not migration reversals.",
          },
          {
            prompt:
              'The lock_timeout guard, systematically. One-off RunSQL lines get forgotten. Make every migration in the project run with lock_timeout = 5s (and a statement_timeout backstop) without each author remembering to add it — then prove it works by holding a lock in one psql session and watching a migration fail fast instead of queueing.',
            hint: 'Two layers: connection-level OPTIONS on the database alias migrations use (psycopg passes -c flags via the options keyword), and a Migration base class for anything extra. The proof: BEGIN; LOCK TABLE reading_events IN ACCESS EXCLUSIVE MODE; in psql, then run migrate in another shell.',
            solution:
              "# config/settings.py — timeouts ride on the connection itself\nimport os\n\nDATABASES = {\n    'default': {\n        'ENGINE': 'django.db.backends.postgresql',\n        'NAME': 'maktabah',\n        'USER': os.environ.get('DB_USER', 'maktabah_app'),\n        'PASSWORD': os.environ.get('DB_PASSWORD', ''),\n        'HOST': os.environ.get('DB_HOST', 'db'),\n        'PORT': 5432,\n        'OPTIONS': {\n            # applies to every statement on this connection — including\n            # every DDL statement every migration runs:\n            'options': '-c lock_timeout=5s -c statement_timeout=300s',\n        },\n    },\n}\n\n# Optional second layer — a base class for hand-written migrations that\n# want a tighter budget than the connection default:\n# library/migrations/_base.py\nfrom django.db import migrations\n\n\ndef _set_timeouts(apps, schema_editor):\n    schema_editor.execute(\"SET lock_timeout = '5s'\")\n    schema_editor.execute(\"SET statement_timeout = '300s'\")\n\n\nclass SafeMigration(migrations.Migration):\n    def apply(self, project_state, schema_editor, collect_sql=False):\n        if schema_editor.connection.vendor == 'postgresql' and not collect_sql:\n            _set_timeouts(None, schema_editor)\n        return super().apply(project_state, schema_editor, collect_sql)\n\n# The proof. Terminal 1 (psql as maktabah_migrate or postgres):\n#   BEGIN;\n#   LOCK TABLE reading_events IN ACCESS EXCLUSIVE MODE;\n#   -- hold the transaction open, do not COMMIT\n#\n# Terminal 2:\n#   docker compose exec -e DB_USER=maktabah_migrate \\\n#       -e DB_PASSWORD=$MIGRATE_PW web python manage.py migrate library\n#\n# After ~5 seconds:\n#   django.db.utils.OperationalError: canceling statement due to\n#   lock timeout\n#\n# Site impact during those 5 seconds: none — the migration was the one\n# waiting. Without lock_timeout it waits forever, and every reader\n# queues behind it. Terminal 1: ROLLBACK; then re-run migrate — clean.",
            explanation:
              "The connection-level OPTIONS is the layer that actually saves you, because it cannot be forgotten: every statement Django sends — AddField, RunSQL, the schema editor's generated DDL — inherits it. The failure it converts: without a timeout, your ALTER queues behind any long transaction, and the lock queue makes the whole site queue behind your ALTER — the 4-minute outage from the war story, reproduced in your own two terminals. With the timeout, the deploy fails loudly in 5 seconds, the release pipeline goes red, and users never notice; you find the blocking query in pg_stat_activity (state, wait_event_type = 'Lock', query) and either kill it or wait it out, then re-run. statement_timeout = 300s is the backstop against the other disaster: a migration that got its lock but runs a surprise table rewrite. One caveat a reviewer should catch: statement_timeout would kill a long CREATE INDEX CONCURRENTLY — index migrations should SET statement_timeout = 0 for that statement.",
          },
          {
            prompt:
              'Ticket B, all of it. Write the roles SQL script (maktabah_app CRUD, maktabah_readonly SELECT, maktabah_migrate owner/DDL, plus DEFAULT PRIVILEGES for future tables), switch Django to maktabah_app with migrations running as maktabah_migrate, and record a blast-radius proof: maktabah_app failing to DROP TABLE and failing to read pg_shadow.',
            setup:
              "-- Current state (the finding): docker-compose.yml and settings.py\n-- both use POSTGRES_USER=postgres. Every table is owned by postgres.\n-- The app container, the CI runner, and three engineers' laptops all\n-- carry the superuser password.",
            hint: 'Run the script once as postgres. Ownership first (ALTER TABLE ... OWNER TO, or REASSIGN OWNED), then GRANTs on existing objects, then ALTER DEFAULT PRIVILEGES FOR ROLE maktabah_migrate for future ones. In Django, only the USER/PASSWORD env vars change — migrations pass different env vars to the same settings.',
            solution:
              "-- roles.sql — run once as postgres:  psql -U postgres -d maktabah -f roles.sql\n\n-- 1. Roles (passwords from your secret store, not from this file)\nCREATE ROLE maktabah_migrate  LOGIN PASSWORD :'migrate_pw';\nCREATE ROLE maktabah_app      LOGIN PASSWORD :'app_pw';\nCREATE ROLE maktabah_readonly LOGIN PASSWORD :'readonly_pw';\n\n-- 2. Ownership: migrate owns the database and every existing object.\nALTER DATABASE maktabah OWNER TO maktabah_migrate;\nREASSIGN OWNED BY postgres TO maktabah_migrate;  -- run inside maktabah DB\n\n-- 3. Access to the schema itself\nGRANT USAGE ON SCHEMA public TO maktabah_app, maktabah_readonly;\nGRANT CREATE ON SCHEMA public TO maktabah_migrate;\n\n-- 4. Grants on everything that exists today\nGRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public\n    TO maktabah_app;\nGRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO maktabah_app;\nGRANT SELECT ON ALL TABLES IN SCHEMA public TO maktabah_readonly;\n\n-- 5. The future-tables fix: objects maktabah_migrate creates later\n--    (i.e. every table your next migration adds) are granted automatically.\nALTER DEFAULT PRIVILEGES FOR ROLE maktabah_migrate IN SCHEMA public\n    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO maktabah_app;\nALTER DEFAULT PRIVILEGES FOR ROLE maktabah_migrate IN SCHEMA public\n    GRANT USAGE, SELECT ON SEQUENCES TO maktabah_app;\nALTER DEFAULT PRIVILEGES FOR ROLE maktabah_migrate IN SCHEMA public\n    GRANT SELECT ON TABLES TO maktabah_readonly;\n\n-- === Django: same settings, different env vars per context ===\n-- App containers:      DB_USER=maktabah_app      DB_PASSWORD=<app_pw>\n-- Migration step (CI or operator shell):\n--   docker compose exec -e DB_USER=maktabah_migrate \\\n--       -e DB_PASSWORD=$MIGRATE_PW web python manage.py migrate\n-- Nothing anywhere uses postgres anymore; rotate its password last.\n\n-- === Blast-radius proof (attach to the ticket) ===\n-- psql -U maktabah_app -d maktabah\n\nDROP TABLE reading_events;\n-- ERROR:  must be owner of table reading_events\n\nALTER TABLE reading_events ADD COLUMN oops text;\n-- ERROR:  must be owner of table reading_events\n\nSELECT * FROM pg_shadow;\n-- ERROR:  permission denied for view pg_shadow\n\nTRUNCATE reading_events;\n-- ERROR:  permission denied for table reading_events\n\nSELECT count(*) FROM reading_events;   -- works: 5,000,000\nINSERT INTO bookmarks (user_id, chapter_id, note, created_at)\nVALUES (1, 1, 'still works', now());   -- works: CRUD is intact",
            explanation:
              "The proof block is the point of the exercise — 'least privilege' is an assertion until you watch DROP TABLE bounce off. maktabah_app cannot DROP or ALTER because it does not own anything, and no GRANT can confer ownership powers; pg_shadow (the password-hash view) is superuser-only, so the leaked-credential scenario from the finding no longer reaches auth material. The subtle step people skip is 5: without ALTER DEFAULT PRIVILEGES, the roles work perfectly until the next migration creates a table, which maktabah_migrate owns and nobody else can read — a 'permission denied' 500 the morning after a routine deploy, filed as a mystery bug. Note DEFAULT PRIVILEGES are per-creating-role: FOR ROLE maktabah_migrate is required because migrations run as it. Interviewer probes: why does maktabah_app still get DELETE (reviews and votes have real DELETE endpoints — drop it per-table if your API never deletes); what is left for the pg_hba.conf and TLS pass from lesson 16 (this ticket fixed authorization, not authentication or transport); and how do you rotate the now-orphaned postgres password without breaking anything (nothing uses it — that is the point).",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A teammate proposes reordering the plan: "Backfill first while the table is quiet tonight, then ship dual-write tomorrow, then switch reads." The backfill runs clean and reports 0 NULLs at 2 AM. What breaks?',
            options: [
              'Nothing — as long as the backfill completes before reads switch, order does not matter',
              'Every reading event inserted between the backfill finishing and dual-write deploying has a NULL duration_ms, so the NULL set starts growing again the moment the backfill ends — reads switch onto a column with silent holes in exactly the newest, most-queried data',
              'The backfill will deadlock against overnight inserts because dual-write is not deployed yet',
            ],
            answer: 1,
            explanation:
              'Dual-write-before-backfill is the load-bearing ordering in expand/contract: dual-write freezes the NULL set, backfill drains it. Reversed, there is a window where writes create new NULLs and nothing ever converts them — the "0 NULLs" report was true only at 2 AM. The failure is nasty precisely because it is silent: no errors, just missing rows in analytics, discovered weeks later. The fix if you catch it late is easy (re-run the resumable backfill after dual-write ships) — but only if someone catches it.',
          },
          {
            question:
              'Backfill verified, reads switched. You now want duration_ms to be NOT NULL. Why is a plain ALTER TABLE reading_events ALTER COLUMN duration_ms SET NOT NULL still a risk, and what is the safe sequence?',
            options: [
              'It is not a risk — the column has no NULLs, so the statement is instant metadata',
              'SET NOT NULL must verify no NULL exists, which means a full scan of 5M rows while holding ACCESS EXCLUSIVE — minutes of blocked reads and writes. Safe sequence: ADD CONSTRAINT ... CHECK (duration_ms IS NOT NULL) NOT VALID (instant), VALIDATE CONSTRAINT (scans under SHARE UPDATE EXCLUSIVE, writes continue), then SET NOT NULL, which PG12+ satisfies from the validated check without rescanning',
              'NOT NULL cannot be added to a column that was ever nullable; you must create a new column',
            ],
            answer: 1,
            explanation:
              'Postgres cannot take your word that the NULLs are gone — SET NOT NULL proves it, and naively that proof is a scan under the strongest lock. The NOT VALID / VALIDATE pattern splits the operation: the constraint definition commits instantly, the expensive proof runs under a lock that coexists with normal traffic, and the final SET NOT NULL becomes metadata because the planner trusts the validated constraint. Same pattern, same reason, as adding any CHECK or FK to a live table — lesson 14, recipe 2.',
          },
          {
            question:
              'Mid-deploy, the phase 4 DROP COLUMN migration has been running for 40 seconds (no lock_timeout — someone bypassed the settings). API error rates are climbing fast. pg_stat_activity shows: a 25-minute readonly analytics query on reading_events (active), your ALTER TABLE (wait_event_type = Lock), and 190 SELECT/INSERT queries also waiting on Lock. What is the right abort decision?',
            options: [
              'Kill the 190 waiting queries — they are the immediate cause of the connection pool filling up',
              'Wait it out — the analytics query will finish and the queue will drain on its own',
              'Kill your own ALTER (pg_terminate_backend on the migration, or Ctrl-C the migrate process) — the 190 queries are only queued because they are behind the ALTER in the lock queue; removing it lets them flow instantly, and the migration re-ships later with lock_timeout',
            ],
            answer: 2,
            explanation:
              'The lock queue is strict: the SELECTs and INSERTs are compatible with the analytics query and would run fine — they are blocked by the waiting ALTER, not by the lock holder. Killing the waiters does nothing (new requests queue right up again); waiting gambles the site on a query with 25 minutes of unknown runtime left. Removing the ALTER un-dams the queue immediately, and DDL is the thing designed to be retried. This exact triage — and the lock_timeout that makes it automatic — is why acceptance says every migration sets it.',
          },
          {
            question:
              'In the design review for Ticket B, the tech lead pushes back: "Why three roles? Let maktabah_app own the tables and just be careful — it is one less credential to manage." What is the strongest counter?',
            options: [
              'Ownership cannot be revoked in Postgres once granted, so it must be assigned correctly from the start',
              'In Postgres the owner can DROP, TRUNCATE, and ALTER its tables regardless of what GRANTs say — so if the app owns the tables, the credential in every app container (and in reach of any SQL injection) carries schema-destroying power, and GRANT-based least privilege is theater. Separating ownership into a migrate role used only at deploy time caps a leaked app credential at data-level damage',
              'Owning tables adds per-query permission-check overhead, so the app role would be slower',
            ],
            answer: 1,
            explanation:
              'GRANTs are a fence, but ownership is a gate through the fence: you cannot GRANT away the owner\'s implicit rights. The whole value of the maktabah_app role is the guarantee that its credential, which necessarily lives in the most exposed places, cannot execute DDL — and that guarantee only holds if the role owns nothing. The "one less credential" argument gets it backwards: the migrate credential is used rarely, from few places, by deploy tooling — cheap to protect. Ownership is revocable (ALTER TABLE ... OWNER TO), and the permission-check overhead is negligible either way.',
          },
          {
            question:
              'A release engineer wants to compress the plan: "Ship code v4 (stops writing seconds_read) and migration 0015 (DROP COLUMN seconds_read) in the same rolling deploy — they belong together logically." Rolling deploys replace pods over ~10 minutes. What happens?',
            options: [
              'Nothing bad — migrations run first, and the new code never touches seconds_read',
              'The migration drops the column while v3 pods are still serving: every reading-event INSERT from a not-yet-replaced pod fails with "column seconds_read does not exist", so the deploy itself causes a partial outage lasting until the rollout completes — the exact class of failure the ticket forbids',
              'Django blocks the deploy because the model state and database would disagree',
            ],
            answer: 1,
            explanation:
              '"Migrations run first" is exactly the problem: during a rolling deploy, running migrations first means the schema changes while old code still serves traffic, so every migration must be compatible with the previous code version. DROP COLUMN is compatible only with code that never references the column — which means v4 must be fully rolled out before 0015 runs, i.e. two deploys, and the deploy plan document exists to make that ordering explicit. This is also why the rename-in-place shortcut was rejected on day one: RENAME COLUMN breaks old code the same way, just in both directions at once.',
          },
          {
            question:
              'The leaderboard index migration is written as a normal (atomic) migration containing RunSQL("CREATE INDEX CONCURRENTLY re_leaderboard_ms_idx ..."). What happens when it runs, and what is the correct form?',
            options: [
              'It fails immediately: CREATE INDEX CONCURRENTLY cannot execute inside a transaction block, and Django wraps migrations in one by default — the migration needs atomic = False. And if a CONCURRENTLY build ever dies partway (timeout, crash), it leaves an INVALID index behind that must be dropped before retrying',
              'It works but silently downgrades to a normal CREATE INDEX, locking writes for the duration of the build',
              'It works fine — CONCURRENTLY manages its own transactions internally',
            ],
            answer: 0,
            explanation:
              'CIC builds the index in multiple internal transactions with two table scans, which is fundamentally incompatible with running inside an outer transaction — Postgres rejects it outright ("CREATE INDEX CONCURRENTLY cannot run inside a transaction block"). atomic = False on the migration class removes Django\'s wrapper; AddIndexConcurrently from django.contrib.postgres.operations packages the whole pattern. The INVALID-index tail matters operationally: a failed CIC is not cleanly rolled back (there is no transaction to roll back), so the half-built index sits there, invisible to queries but taxing every write, until someone DROPs it — check pg_indexes / \\d after any failed index deploy.',
          },
          {
            question:
              'Two weeks after Ticket B ships, a routine deploy adds a notifications table. Migrations succeed, but every request touching notifications 500s with "permission denied for table notifications" — yet all older tables work fine. What was missed?',
            options: [
              'The migration should have run as maktabah_app so the app would own the new table',
              'GRANT ... ON ALL TABLES IN SCHEMA public only covered tables that existed when the roles script ran. The new table is owned by maktabah_migrate with no grants to anyone else. The missing piece is ALTER DEFAULT PRIVILEGES FOR ROLE maktabah_migrate ... GRANT ... TO maktabah_app — which makes grants automatic for objects the migrate role creates in the future',
              'PgBouncer is caching the old permission set and needs a restart',
            ],
            answer: 1,
            explanation:
              'ON ALL TABLES is a snapshot, not a subscription — the single most common way role hardening breaks a week after it ships. ALTER DEFAULT PRIVILEGES is the subscription, and the FOR ROLE clause matters: defaults apply per creating role, so they must be declared for maktabah_migrate specifically (declaring them as postgres for postgres does nothing for tables the migrate role creates). Running migrations as maktabah_app instead would "fix" it by handing DDL power back to the app credential — undoing the entire point of Ticket B. The immediate patch is a one-line GRANT on notifications; the real fix is the default-privileges statement plus a smoke test in CI that connects as maktabah_app and touches every table.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
