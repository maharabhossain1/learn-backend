import type { Metadata } from 'next';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'WAL & Durability',
  description:
    'How COMMIT survives a power cut — write-ahead logging, checkpoints, crash recovery, and the backup strategies that ride on the WAL stream.',
};

export default function WalDurabilityPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 03"
        title="WAL & Durability"
        intro="Your COMMIT returned success, and 50 milliseconds later the server lost power. Is the row there when it comes back? Yes — and the mechanism that guarantees it, the write-ahead log, turns out to be the same stream that powers replication, point-in-time recovery, and half of database ops. Understand WAL and a lot of Postgres stops being magic."
      />

      <ConceptBlock title="The problem: a crash mid-write">
        <p>
          Postgres stores tables as 8&nbsp;KB pages, cached in memory (<code>shared_buffers</code>).
          When you UPDATE a row, the page changes <strong>in memory only</strong> — writing the full
          page to disk for every small change would be catastrophically expensive, and worse, a
          crash halfway through a multi-page write could leave the file torn: half old data, half
          new. If disk writes happened eagerly and directly, any power cut would be a coin flip
          between &quot;fine&quot; and &quot;corrupt database.&quot; So Postgres deliberately does{' '}
          <em>not</em> write your data to its final location at COMMIT time. It writes something
          else first.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The write-ahead principle">
        <p>
          The rule that gives the log its name:{' '}
          <strong>
            the WAL record describing a change must reach disk before the data page reflecting that
            change does.
          </strong>{' '}
          A WAL record is compact — often under 100 bytes: table, page, offset, old and new values —
          and records are appended to segment files (16&nbsp;MB each, in <code>pg_wal/</code>){' '}
          strictly sequentially. Each byte in the stream has an address, the{' '}
          <strong>LSN (Log Sequence Number)</strong> — a 64-bit offset like <code>0/3A7B4F8</code>.
        </p>
        <p>
          This split is also why COMMIT is fast. A spinning disk or even an SSD serves{' '}
          <strong>sequential appends</strong> far faster than <strong>random writes</strong>{' '}
          scattered across table and index files. WAL takes the fast path at commit time; the slow
          random writes to data pages happen later, in the background, batched and unhurried —
          because by then the WAL already guarantees nothing can be lost.
        </p>
      </ConceptBlock>

      <ConceptBlock title="What COMMIT actually does">
        <p>
          Walk through one UPDATE from arrival to durability. The step most people get wrong: at the
          moment your client receives &quot;COMMIT&quot; success, the actual table file on disk is
          still <em>stale</em> — and that&apos;s fine:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="One UPDATE, from query to durable"
        leftActor="Backend process"
        rightActor="Disk"
        autoPlayMs={2200}
        steps={[
          {
            from: 'left',
            label: 'UPDATE orders SET status = shipped',
            detail:
              'The backend locks the row and modifies the page in shared_buffers — memory only. Nothing has touched disk yet. The page is now "dirty": memory disagrees with disk.',
          },
          {
            from: 'left',
            label: 'WAL record → WAL buffer',
            detail:
              'A compact record (~100 bytes: table, page, offset, old and new tuple values) is appended to the WAL buffer. Still memory — but it is now in the one stream that is guaranteed to hit disk before anyone claims durability.',
          },
          {
            from: 'left',
            label: 'COMMIT → fsync WAL to disk',
            detail:
              'The client issues COMMIT. The WAL buffer is written to the current pg_wal segment file and fsync()d — the OS is forced to push it to physical storage. This single sequential append is the entire disk cost of the commit.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'fsync complete → ack client',
            detail:
              'Only after the fsync returns does the client get success. This ordering IS the durability guarantee: "COMMIT returned" means "the WAL record is on disk," nothing less.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'CRASH — power lost',
            detail:
              'The data page never made it to disk; the table file still says status = pending. But the WAL segment has the change. Nothing committed is lost.',
            tone: 'danger',
          },
          {
            from: 'left',
            label: 'Restart: replay WAL from last checkpoint',
            detail:
              'On startup Postgres notices the unclean shutdown, reads WAL forward from the last checkpoint, and re-applies every record to the stale data pages. Committed work is reconstructed; uncommitted work is discarded. The database opens consistent.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: '(normally) checkpoint flushes dirty pages',
            detail:
              'In the no-crash timeline, the background writer and checkpointer flush dirty pages to the table files minutes later, batched. Your transaction never waits for this.',
            tone: 'aside',
          },
        ]}
      />

      <ConceptBlock title="Checkpoints — bounding how much replay a crash costs">
        <p>
          If dirty pages are flushed &quot;eventually,&quot; a crash could mean replaying hours of
          WAL. A <strong>checkpoint</strong> caps that: it flushes all dirty pages modified up to a
          WAL position, then records &quot;recovery may start here.&quot; Crash recovery only
          replays WAL written <em>after</em> the last checkpoint.
        </p>
        <CodeBlock
          code={`checkpoint_timeout = 5min           # max time between checkpoints
max_wal_size = 1GB                  # also triggers one if WAL grows this large
checkpoint_completion_target = 0.9  # spread the flush I/O over 90% of the interval

WAL: ──[CP1]──────[CP2]──────[CP3]────✕ crash
                              └── recovery replays only from CP3`}
          language="plaintext"
          className="mt-3"
        />
        <p>
          The tension: <strong>frequent checkpoints</strong> mean I/O spikes and the same hot page
          written to disk over and over; <strong>infrequent ones</strong> mean long crash recovery
          and a fat <code>pg_wal/</code>. <code>checkpoint_completion_target = 0.9</code> smooths
          the spike by pacing writes across 90% of the interval instead of dumping them at once. The
          diagnostic: in <code>pg_stat_bgwriter</code>, if <code>checkpoints_req</code> (triggered
          by WAL size) dwarfs <code>checkpoints_timed</code>, WAL is filling faster than your
          schedule — raise <code>max_wal_size</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The durability dial: synchronous_commit vs fsync">
        <p>
          Two settings look similar and could not be more different.{' '}
          <strong>
            <code>synchronous_commit = off</code>
          </strong>{' '}
          lets COMMIT return <em>before</em> the WAL fsync; the WAL writer flushes on its own cycle
          (~every 200&nbsp;ms, <code>wal_writer_delay</code>). Crash in that window and you lose the
          last few hundred milliseconds of <em>acknowledged</em> commits — but the WAL that did
          reach disk is intact, so the database is <strong>never corrupt</strong>. That&apos;s a
          legitimate trade for analytics events, logs, metrics: 10–100× more commit throughput for a
          bounded, tiny loss window.
        </p>
        <p>
          <strong>
            <code>fsync = off</code>
          </strong>{' '}
          is a different animal: it stops forcing the WAL itself to physical disk, so after a crash
          the write-ahead invariant may be violated — data pages newer than the surviving WAL. That
          is <strong>corruption</strong>, and the answer is never. If fsync latency hurts, the real
          fixes are NVMe, a battery-backed write cache, or <code>synchronous_commit = off</code> —
          not lying to the durability layer.
        </p>
      </ConceptBlock>

      <ConceptBlock title="WAL is the universal feed">
        <p>
          Here&apos;s the payoff for all this machinery: WAL is a complete, ordered description of
          every change — so anything that needs to reproduce the database can just consume it.{' '}
          <strong>Streaming replication</strong> is a WAL sender on the primary shipping records to
          a replica whose startup process replays them continuously — a replica is a server doing
          crash recovery <em>forever</em> (that&apos;s the whole replication lesson, coming up).{' '}
          <strong>Point-in-time recovery</strong> is the same stream archived to object storage
          instead of a socket. How much detail the stream carries is <code>wal_level</code>:{' '}
          <code>minimal</code> (crash recovery only), <code>replica</code> (the default — enough for
          physical replication and PITR), <code>logical</code> (adds row-level decoding for logical
          replication and CDC tools like Debezium). Changing it requires a restart.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Backups: logical dump vs physical base + WAL">
        <p>
          <code>pg_dump</code> takes a <strong>logical</strong> backup: SQL (or a compressed custom
          format) that recreates your schema and data. It runs at REPEATABLE READ, so you get a{' '}
          <strong>consistent snapshot of a live database</strong> — writes continue, the dump
          doesn&apos;t see them. But it captures one instant; everything after is gone.
        </p>
        <p>
          The <strong>physical</strong> strategy is <code>pg_basebackup</code> (a copy of the data
          directory) plus <strong>continuous WAL archiving</strong>: <code>archive_mode = on</code>{' '}
          and an <code>archive_command</code> that copies each finished 16&nbsp;MB segment somewhere
          safe. Restore = untar the base backup, drop a <code>recovery.signal</code> file, set{' '}
          <code>restore_command</code> and{' '}
          <code>recovery_target_time = &apos;2024-01-15 12:00:00&apos;</code>, start Postgres — it
          replays archived WAL up to that exact moment. Someone ran a DELETE without a WHERE at
          12:03? Restore to 12:02:59.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="pg_dump vs pg_basebackup + WAL archiving"
        columns={['Dimension', 'pg_dump (logical)', 'pg_basebackup + WAL (physical)']}
        rows={[
          [
            'What it captures',
            'SQL to recreate schema + data at one instant',
            'Byte-level copy of the cluster + every change since',
          ],
          [
            'Granularity',
            'Per database, per table (-t users)',
            'Whole cluster only — all databases, all of it',
          ],
          [
            'Restore to a moment',
            'No — only the instant the dump ran',
            'Yes — any point in time covered by the WAL archive (PITR)',
          ],
          [
            'Size & speed at scale',
            'Slow to dump and restore on big databases (rebuilds indexes)',
            'Fast restore (copy files + replay); archive grows with write volume',
          ],
          [
            'Cross-version / portability',
            'Yes — restore into a newer major version or different arch',
            'No — same major version, same architecture',
          ],
          [
            'Typical use',
            'Small DBs, migrations, per-table exports, dev seeds',
            'Production disaster recovery, "undo the bad deploy at 12:03"',
          ],
        ]}
      />

      <ConceptBlock title="The ops angle: what actually pages you">
        <p>
          <strong>
            <code>pg_wal/</code> filling the disk
          </strong>{' '}
          is the classic WAL incident, and its usual cause is a{' '}
          <strong>
            failing <code>archive_command</code>
          </strong>
          : Postgres will not recycle a segment until it&apos;s archived successfully, so one broken
          copy to S3 means WAL accumulates until the disk is full and the database stops. Watch{' '}
          <code>pg_stat_archiver</code> for <code>failed_count</code>. (A replication slot for a
          dead replica pins WAL the same way.) In practice nobody writes <code>cp</code>-based
          archive commands by hand — <strong>pgBackRest</strong> and <strong>WAL-G</strong> handle
          archiving, compression, retention, and the restore dance, and are the default answer for
          production PITR.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Write-ahead rule: the WAL record hits disk before the data page does. COMMIT = one sequential fsync of the WAL; dirty data pages flush lazily later.',
          'Sequential WAL appends are cheap; random data-page writes are expensive — that asymmetry is why the design is fast AND durable.',
          'Crash recovery replays WAL from the last checkpoint. Checkpoints bound replay time; checkpoint_completion_target spreads the flush I/O, max_wal_size caps growth between them.',
          'synchronous_commit = off: risk losing the last ~200ms of acked commits, never corruption — fine for analytics/logs. fsync = off: corruption risk, never acceptable.',
          'WAL is the universal feed: streaming replication and PITR are both consumers of the same stream; wal_level controls how much it carries.',
          'pg_dump = consistent logical snapshot of one instant; pg_basebackup + WAL archiving = restore the whole cluster to any moment. Production PITR runs on pgBackRest or WAL-G.',
        ]}
      />

      <PracticeLab
        title="WAL & backups"
        intro="Run these against a scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). Exec into the container for the filesystem ones: docker exec -it <id> bash."
        exercises={[
          {
            prompt:
              'Watch the WAL move: check pg_current_wal_lsn(), write some rows, check it again, and compute how many bytes of WAL your writes generated. Then look at the segment files in pg_wal/.',
            setup: 'CREATE TABLE events (id serial PRIMARY KEY, payload text);',
            hint: 'pg_wal_lsn_diff(after, before) subtracts two LSNs. The data directory is usually /var/lib/postgresql/data.',
            solution:
              "SELECT pg_current_wal_lsn();  -- e.g. 0/1A2B3C0\nINSERT INTO events (payload)\nSELECT repeat('x', 100) FROM generate_series(1, 10000);\nSELECT pg_current_wal_lsn();  -- moved forward\n\nSELECT pg_wal_lsn_diff(pg_current_wal_lsn(), '0/1A2B3C0') AS wal_bytes;\n\n-- in the container shell:\nls -la /var/lib/postgresql/data/pg_wal/\n-- 16MB files named like 000000010000000000000001",
            explanation:
              'The LSN is a byte offset into the WAL stream, so subtracting two LSNs gives exactly how much WAL your workload produced — the same arithmetic pg_stat_replication uses to report replica lag. The 16 MB segment files are what archive_command ships and what replication streams.',
          },
          {
            prompt:
              'Take a logical backup of your scratch database with pg_dump in custom format, drop the events table, and restore it with pg_restore. Confirm the rows came back.',
            hint: 'Custom format is -Fc; pg_restore needs an existing database to restore into. Inside the container you can run pg_dump as the postgres user.',
            solution:
              'pg_dump -U postgres -Fc postgres > /tmp/backup.dump\n\npsql -U postgres -c "DROP TABLE events;"\n\npg_restore -U postgres -d postgres /tmp/backup.dump\npsql -U postgres -c "SELECT count(*) FROM events;"  -- 10000',
            explanation:
              'pg_dump runs inside a REPEATABLE READ transaction, so the dump is a consistent snapshot even while writes continue — the isolation-level trick from the transactions lesson doing real work. Note what you did NOT get: any writes made after the dump started are not in the backup. That gap is what WAL archiving closes.',
          },
          {
            prompt:
              'Inspect the durability and checkpoint configuration of your instance: wal_level, fsync, synchronous_commit, checkpoint_timeout, max_wal_size, checkpoint_completion_target. Then check pg_stat_bgwriter to see whether checkpoints are being forced by WAL growth.',
            hint: 'SHOW works for one setting; pg_settings lets you grab several with a WHERE ... IN (...).',
            solution:
              "SELECT name, setting, unit FROM pg_settings\nWHERE name IN ('wal_level', 'fsync', 'synchronous_commit',\n               'checkpoint_timeout', 'max_wal_size',\n               'checkpoint_completion_target');\n\nSELECT checkpoints_timed, checkpoints_req\nFROM pg_stat_bgwriter;",
            explanation:
              'checkpoints_timed are healthy scheduled checkpoints; checkpoints_req are forced because WAL hit max_wal_size before the timer fired. If req dominates, checkpoints are running back-to-back and re-writing hot pages repeatedly — raise max_wal_size. Also note wal_level: replica is the production default; minimal would silently rule out replication and PITR.',
          },
          {
            prompt:
              'Measure what synchronous_commit buys: time 5,000 single-row INSERTs (autocommit) with synchronous_commit on, then off. SET it per-session so you do not touch the server config.',
            setup: 'CREATE TABLE bench (id serial PRIMARY KEY, v int);\n\\timing on',
            hint: 'Each autocommit INSERT is its own transaction, so with synchronous_commit=on each one waits for an fsync. DO blocks run as ONE transaction, so use \\timing with a psql loop or pgbench instead.',
            solution:
              "-- with pgbench (in the container):\n-- pgbench -n -f <(echo 'INSERT INTO bench (v) VALUES (1);') -t 5000 -U postgres postgres\n\nSET synchronous_commit = off;\n-- rerun the same pgbench command\n\n-- on laptop-class disks expect roughly 10-100x more\n-- transactions per second with it off",
            explanation:
              'With it on, every commit pays a real fsync; with it off, commits return immediately and the WAL writer flushes in the background (~every 200ms). The risk you accepted: a crash loses up to ~200ms of acknowledged commits. The database restarts consistent either way — this dial never causes corruption.',
          },
          {
            prompt:
              'Decision exercise, no keyboard: your analytics-events table takes 20,000 inserts/minute from a Kafka consumer, and commit latency is your bottleneck. Someone proposes fsync = off; someone else proposes synchronous_commit = off "only for this workload." Write down which you would ship, how (globally or scoped), and the exact failure mode you are accepting.',
            hint: 'One of these settings can be applied per-session or per-table-owner role. What happens to the Kafka consumer offsets vs the database on a crash?',
            solution:
              '-- Ship: synchronous_commit = off, scoped to the ingest role only:\nALTER ROLE analytics_ingest SET synchronous_commit = off;\n\n-- Accepted failure mode: on a crash, the last <=200ms of\n-- acked events are lost. Kafka still holds them (consumer\n-- offsets committed after DB ack), so replay refills the gap.\n-- Payments/user data on other roles keep full durability.\n\n-- Rejected: fsync = off -- crash can corrupt the cluster,\n-- taking the payments tables down with the analytics ones.',
            explanation:
              'This is the pattern worth remembering: synchronous_commit is per-transaction/per-role, so you can pay for durability only where it matters. fsync is cluster-wide physics — turning it off risks every table to speed up one. And with an upstream source of truth (Kafka), even the 200ms loss window is recoverable by replay.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Your server lost power 50ms after a COMMIT returned to the client (default settings). After restart, is the committed row there — and what made that possible?',
            options: [
              "Yes — the WAL record was fsync'd to disk before COMMIT returned, and recovery replayed it onto the stale data pages",
              'Yes — Postgres flushed the data page to the table file as part of COMMIT',
              'No — the data page was only in shared_buffers, so the row is gone',
            ],
            answer: 0,
            explanation:
              'COMMIT does not return until the WAL fsync completes — that ordering is the durability guarantee. The data page was indeed only in memory and was lost, but crash recovery replays WAL from the last checkpoint and reconstructs it. "COMMIT returned" means "it is in the WAL on disk," not "the table file is current."',
          },
          {
            question:
              'Why is committing via WAL fast, when the same data written straight to table files would be slow?',
            options: [
              'WAL records are compressed and table pages are not',
              'WAL is one sequential append per commit; table updates are random writes scattered across many files — and disks serve sequential I/O far faster',
              'WAL is kept in memory, so commits never touch disk',
            ],
            answer: 1,
            explanation:
              'A commit needs one fsync of a compact record appended to the end of one file. Updating table and index files directly would mean random 8 KB page writes all over the disk. WAL turns the latency-critical path into the I/O pattern disks are best at, and defers the random writes to the background where they can be batched.',
          },
          {
            question:
              'A batch ingestion job runs 100x faster after you set synchronous_commit = off. What exactly did you put at risk?',
            options: [
              'Database corruption if the server crashes mid-batch',
              'Nothing — the setting only changes internal buffering',
              'Up to a few hundred ms of acknowledged commits are lost on a crash — but the database restarts consistent, never corrupt',
            ],
            answer: 2,
            explanation:
              'COMMIT now returns before the WAL fsync; the WAL writer flushes about every 200ms. Crash inside that window and those acked transactions vanish — but the write-ahead invariant still holds for everything that did reach disk, so recovery produces a consistent database. Corruption is the risk of fsync = off, a completely different setting.',
          },
          {
            question:
              'Monitoring shows pg_stat_bgwriter with checkpoints_req = 340 and checkpoints_timed = 12 over the last day, and I/O latency spikes during business hours. What is happening and what is the fix?',
            options: [
              'checkpoint_completion_target is too high, delaying flushes — lower it to 0.1',
              'WAL hits max_wal_size long before checkpoint_timeout fires, forcing back-to-back checkpoints that rewrite hot pages repeatedly — raise max_wal_size',
              'The background writer is broken — restart Postgres',
            ],
            answer: 1,
            explanation:
              "Requested (req) checkpoints are triggered by WAL volume, timed ones by the schedule. Req dominating means your write rate outruns max_wal_size, so checkpoints fire constantly, each one flushing dirty pages in a spike. Raising max_wal_size spaces them out; checkpoint_completion_target = 0.9 then spreads each one's I/O over 90% of the interval. The cost of fewer checkpoints: longer crash-recovery replay.",
          },
          {
            question:
              'At 12:03 a developer runs DELETE FROM orders (no WHERE) on production and it commits. Your nightly pg_dump ran at 02:00. Which setup lets you recover to 12:02:59, and why can pg_dump alone not do it?',
            options: [
              'pg_dump can — restore the dump and replay the WAL into it',
              'pg_basebackup + continuous WAL archiving: restore the base backup, set recovery_target_time, and Postgres replays archived WAL up to that second. A dump is one instant — everything after 02:00 exists only in the WAL',
              'Neither — a committed DELETE is permanent',
            ],
            answer: 1,
            explanation:
              'PITR = base backup + every WAL segment since, replayed up to recovery_target_time. The dump would lose ten hours of writes, and you cannot replay WAL into a logical restore — WAL records address physical pages, which a pg_restore rebuilds differently. This scenario is why production runs continuous archiving (pgBackRest/WAL-G) alongside, not instead of, logical dumps.',
          },
          {
            question:
              'Disk usage on the database server climbs steadily until pg_wal/ fills the volume and Postgres stops accepting writes. The most common root cause?',
            options: [
              'archive_command has been failing (or a replication slot is orphaned), so Postgres refuses to recycle WAL segments until they are safely archived',
              'Autovacuum is disabled, so dead tuples accumulate in pg_wal/',
              'checkpoint_completion_target is set too low',
            ],
            answer: 0,
            explanation:
              'Postgres will not delete a WAL segment that has not been archived — losing it would break PITR — so one silently failing copy to S3 means unbounded WAL growth until the disk is full. Check pg_stat_archiver for failed_count and last_failed_wal. Orphaned replication slots pin WAL the same way. Dead tuples live in table files, not pg_wal/.',
          },
          {
            question:
              'You want to attach Debezium for change-data-capture, but it errors: logical decoding requires wal_level = logical. The server runs the default. What is the current level, and what does changing it involve?',
            options: [
              'Default is minimal; run SET wal_level = logical in a superuser session',
              'Default is replica — enough for physical replication and PITR but not row-level decoding; switching to logical means editing the config and restarting Postgres',
              "Default is logical already — the error is in Debezium's config",
            ],
            answer: 1,
            explanation:
              'wal_level controls how much detail the WAL stream carries: minimal (crash recovery only), replica (default — physical replication + PITR), logical (adds row-level change decoding for CDC). It cannot be changed at runtime — plan the restart. The slight cost of logical is more WAL volume, which is why it is not the default.',
          },
          {
            question:
              "A replica applies the primary's changes with sub-second delay. Which is the most accurate description of what the replica is doing?",
            options: [
              'Re-executing every SQL statement the primary receives',
              "Continuously replaying the primary's WAL stream — effectively running crash recovery forever",
              "Periodically copying changed data pages from the primary's disk",
            ],
            answer: 1,
            explanation:
              'Streaming replication ships WAL records over a socket to the replica, whose startup process applies them exactly as crash recovery would — the same replay machinery, running continuously. That is why replication needed no separate change-tracking system: WAL already describes every change in order. The replication lesson builds on exactly this.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
