import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { MvccVisualizer } from '@/components/features/learn/mvcc-visualizer';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'MVCC & Vacuum',
  description:
    'How Postgres lets readers and writers coexist — row versions, snapshots, dead tuples, VACUUM, autovacuum tuning, and the transaction ID wraparound failure mode.',
};

export default function MvccVacuumPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 04"
        title="MVCC & Vacuum"
        intro="Delete a million rows and the table file doesn't shrink. Autovacuum runs constantly yet a table keeps bloating. A database refuses all writes with a wraparound error. All three are the same story: Postgres never updates a row in place — it writes new versions and cleans up old ones later. This lesson is that story, end to end."
      />

      <ConceptBlock title="The problem MVCC solves">
        <p>
          The naive way to handle a reader and a writer touching the same row is locking: the reader
          blocks the writer or the writer blocks the reader. Under real load that means every UPDATE
          stalls your SELECTs and your database serializes. Postgres&apos;s answer is{' '}
          <strong>MVCC — Multi-Version Concurrency Control</strong>:{' '}
          <strong>readers never block writers, writers never block readers</strong>. The trick is to
          keep <em>multiple versions of the same row</em> on disk at once. A writer creates a new
          version; readers keep seeing the old one until the writer commits. Nobody waits. The price
          — and the entire second half of this lesson — is that somebody eventually has to take out
          the garbage.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Row versions: xmin, xmax, and what UPDATE really does">
        <p>
          Every row carries hidden system columns that <code>SELECT *</code> never shows — but you
          can ask for them by name:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT xmin, xmax, ctid, * FROM orders WHERE id = 42;

-- xmin: transaction ID that CREATED this row version
-- xmax: transaction ID that DELETED or REPLACED it (0 = still current)
-- ctid: physical location — (page_number, tuple_offset)`}</pre>
        <p>
          These two numbers define everything. An <strong>INSERT</strong> writes a tuple with{' '}
          <code>xmin</code> = my transaction ID, <code>xmax</code> = 0. An <strong>UPDATE</strong>{' '}
          never touches the row in place: it <em>inserts a whole new version</em> (new{' '}
          <code>xmin</code>, new <code>ctid</code>) and stamps the old version&apos;s{' '}
          <code>xmax</code> with the updating transaction&apos;s ID. A <strong>DELETE</strong> is
          even lazier — it just sets <code>xmax</code>. The tuple stays physically on disk,
          invisible to new transactions but very much still there. Step through a heap page and
          watch it happen:
        </p>
      </ConceptBlock>

      <MvccVisualizer
        title="One heap page, seven transactions"
        frames={[
          {
            label: 'Txn 100: INSERT two rows',
            description:
              'Transaction 100 inserts two users. Each tuple gets xmin=100 (the creating transaction) and xmax=∅ (nobody has deleted or replaced it). Both are live and visible to everyone after txn 100 commits.',
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: null, state: 'live' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'Txn 101: UPDATE id=1 → plan=pro',
            description:
              'UPDATE does not modify the old tuple. It inserts a brand-new version (xmin=101) and stamps the old one with xmax=101 — "replaced by transaction 101". The old version is now dead weight, but it stays on the page: a transaction with an older snapshot might still need to read it.',
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: 101, state: 'dead' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: null, state: 'live' },
              { id: 'v3', value: 'id=1 plan=pro', xmin: 101, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'Txn 102: UPDATE id=1 again → plan=team',
            description:
              'Same dance: txn 102 kills the pro version (xmax=102) and inserts a team version. One logical row, three physical tuples. A row updated 50 times leaves 50 versions until vacuum runs — this is why hot UPDATE-heavy tables bloat.',
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: 101, state: 'dead' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: null, state: 'live' },
              { id: 'v3', value: 'id=1 plan=pro', xmin: 101, xmax: 102, state: 'dead' },
              { id: 'v4', value: 'id=1 plan=team', xmin: 102, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'Txn 103: DELETE id=2',
            description:
              "DELETE is the laziest operation of all: it only sets xmax=103 on the tuple. Nothing is erased. The page is now 3/4 dead tuples for exactly one live logical row — and your disk usage reflects all four. This is why DELETE doesn't shrink anything.",
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: 101, state: 'dead' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: 103, state: 'dead' },
              { id: 'v3', value: 'id=1 plan=pro', xmin: 101, xmax: 102, state: 'dead' },
              { id: 'v4', value: 'id=1 plan=team', xmin: 102, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'VACUUM runs… and removes nothing',
            description:
              'A reporting transaction that started as txn 99 is still open — its snapshot predates every change on this page, so it might still need any of these versions. The xmin horizon is stuck at 99, and VACUUM can only remove tuples dead to ALL transactions. It scans, finds 3 dead tuples, reclaims zero. One forgotten idle-in-transaction session pins garbage across the entire database.',
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: 101, state: 'dead' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: 103, state: 'dead' },
              { id: 'v3', value: 'id=1 plan=pro', xmin: 101, xmax: 102, state: 'dead' },
              { id: 'v4', value: 'id=1 plan=team', xmin: 102, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'Txn 99 finally commits',
            description:
              'The report finishes and its snapshot is released. The xmin horizon jumps forward past txn 103. Every dead tuple on this page is now invisible to all current and future transactions — finally removable.',
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: 101, state: 'dead' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: 103, state: 'dead' },
              { id: 'v3', value: 'id=1 plan=pro', xmin: 101, xmax: 102, state: 'dead' },
              { id: 'v4', value: 'id=1 plan=team', xmin: 102, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'VACUUM sweeps the page',
            description:
              'VACUUM removes the dead tuples, deletes the index entries that pointed at them, and records the freed slots in the Free Space Map so future INSERTs and UPDATEs can reuse the space. Note what it does NOT do: the table file on disk stays the same size.',
            tuples: [
              { id: 'v1', value: 'id=1 plan=free', xmin: 100, xmax: 101, state: 'frozen' },
              { id: 'v2', value: 'id=2 plan=free', xmin: 100, xmax: 103, state: 'frozen' },
              { id: 'v3', value: 'id=1 plan=pro', xmin: 101, xmax: 102, state: 'frozen' },
              { id: 'v4', value: 'id=1 plan=team', xmin: 102, xmax: null, state: 'live' },
            ],
          },
          {
            label: 'Steady state',
            description:
              'The reclaimed slots are gone; only the current version survives. This create-garbage / collect-garbage cycle runs forever on every Postgres table. Healthy databases keep the two rates balanced — everything that goes wrong in the rest of this lesson is one of the two falling behind.',
            tuples: [{ id: 'v4', value: 'id=1 plan=team', xmin: 102, xmax: null, state: 'live' }],
          },
        ]}
      />

      <ConceptBlock title="Snapshots: how a transaction decides what it can see">
        <p>
          With multiple versions on disk, each transaction needs a rule for picking the right one.
          At transaction start (or per statement at READ COMMITTED), Postgres captures a{' '}
          <strong>snapshot</strong>: the lowest still-active transaction ID, the next ID to be
          assigned, and the list of in-progress IDs in between. The visibility rule for a tuple is
          then two checks: <strong>(1)</strong> its <code>xmin</code> committed before my snapshot —
          the row was born, and <strong>(2)</strong> its <code>xmax</code> is 0 <em>or</em> belongs
          to a transaction that had not committed from my snapshot&apos;s point of view — the row is
          not yet dead <em>for me</em>. That second clause is the whole magic: a tuple another
          session deleted five seconds ago is still perfectly visible to you if your snapshot
          predates the delete.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT txid_current();            -- my transaction ID
SELECT txid_current_snapshot();   -- xmin:xmax:in-progress-list
-- e.g. 1001:1005:1002,1004
-- txns < 1001 all finished · >= 1005 not started · 1002,1004 running`}</pre>
        <p>
          One optimization worth knowing by name: a <strong>HOT update</strong> (Heap-Only Tuple).
          When an UPDATE changes no indexed column and the new version fits on the same page,
          Postgres chains it to the old version <em>without writing new index entries</em> — far
          cheaper, and the dead version can be cleaned page-locally. It&apos;s one reason for the
          advice &quot;don&apos;t index columns you don&apos;t query&quot;: every index you add
          disqualifies more updates from the HOT path.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Dead tuples → bloat">
        <p>
          Every UPDATE and DELETE leaves a dead tuple behind. They waste space on data pages, they
          slow index scans (indexes still point at dead versions that must be fetched and checked),
          and they are invisible to your queries but fully present on disk. Left unchecked, a
          100&nbsp;MB table of live data quietly becomes a 2&nbsp;GB file — <strong>bloat</strong> —
          and every sequential scan pays for the full 2&nbsp;GB. Indexes bloat the same way: B-tree
          pages fill with entries for vacuumed rows and the index grows past its optimal size. Watch
          the accumulation live:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT relname, n_live_tup, n_dead_tup,
       round(100.0 * n_dead_tup / NULLIF(n_live_tup + n_dead_tup, 0), 1) AS dead_pct,
       last_autovacuum
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC LIMIT 20;`}</pre>
        <p>
          For an exact (not estimated) picture, the <code>pgstattuple</code> extension scans the
          table and reports dead-tuple bytes and free space precisely.
        </p>
      </ConceptBlock>

      <ConceptBlock title="VACUUM vs VACUUM FULL — know exactly which one you're typing">
        <p>
          Plain <strong>VACUUM</strong> is the garbage collector: it removes dead tuples, cleans the
          index entries pointing at them, records freed space in the Free Space Map for{' '}
          <em>reuse</em>, updates the Visibility Map (which enables index-only scans), and advances
          the table&apos;s freeze horizon. It runs alongside normal reads and writes.{' '}
          <strong>What it does not do is return space to the OS</strong> — the file stays the same
          size; the space is recycled internally. <strong>VACUUM FULL</strong> is a different
          operation wearing the same name: it rewrites the entire table into a new file, does shrink
          the file — and holds an <strong>ACCESS EXCLUSIVE lock</strong> the whole time. Every read
          and every write blocks until it finishes.
        </p>
        <p>
          War story, straight from production lore: an engineer sees a bloated 500&nbsp;GB table,
          types <code>VACUUM FULL</code> on a live system to &quot;free the space&quot;, and the
          table is now locked — reads included — for the hours it takes to rewrite half a terabyte.
          The app is down and the rewrite can&apos;t safely be interrupted without losing the
          progress. If you genuinely must reclaim disk on a live table, use the{' '}
          <code>pg_repack</code> extension: it rebuilds the table online, taking only brief locks at
          the start and end. Or accept the bloat and let regular VACUUM keep it stable.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Reclaiming space: pick your weapon"
        columns={['Aspect', 'VACUUM', 'VACUUM FULL / pg_repack']}
        rows={[
          [
            'What it does',
            'Marks dead-tuple space reusable (FSM), cleans index entries, updates visibility map',
            'Rewrites the whole table (and indexes) into fresh compact files',
          ],
          [
            'Disk space returned to OS',
            'No — file size unchanged, space reused internally',
            'Yes — file shrinks to live data',
          ],
          [
            'Locking',
            'Non-blocking — runs alongside reads and writes',
            'VACUUM FULL: ACCESS EXCLUSIVE for the full duration · pg_repack: brief locks only',
          ],
          [
            'Duration cost',
            'Cheap, incremental, throttled — run it often',
            'Proportional to table size; hours for big tables',
          ],
          [
            'When to use',
            'Continuously, via autovacuum — the default answer',
            'Severe bloat you must reclaim: pg_repack in production, VACUUM FULL only in a maintenance window',
          ],
        ]}
      />

      <ConceptBlock title="Autovacuum: when it fires, and what silently stops it">
        <p>
          You almost never run VACUUM by hand — the <strong>autovacuum launcher</strong> wakes every{' '}
          <code>autovacuum_naptime</code> (1 min) and vacuums a table when:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`dead_tuples > autovacuum_vacuum_threshold        -- default 50
            + autovacuum_vacuum_scale_factor      -- default 0.2 (20%!)
            * table_rows`}</pre>
        <p>
          Read that default again: for a 10-million-row table, autovacuum waits for{' '}
          <strong>two million dead tuples</strong> before doing anything. Big tables need per-table
          overrides — <code>ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.01)</code>{' '}
          triggers at 1% instead. Autovacuum is also deliberately throttled (
          <code>autovacuum_vacuum_cost_delay</code> / <code>cost_limit</code>) so it doesn&apos;t
          eat your I/O; on write-heavy systems the default throttle can make it too slow to keep up.
          Never turn autovacuum off — every &quot;we disabled it because it caused load&quot; story
          ends in the wraparound section below.
        </p>
        <p>
          The sneakier failure is vacuum running fine and <em>removing nothing</em>. VACUUM can only
          reclaim a dead tuple once no snapshot could ever need it — the oldest snapshot in the
          system is the <strong>xmin horizon</strong>, and one long-running query or one{' '}
          <code>idle in transaction</code> session pins it. Second war story: a team&apos;s bloat
          grows for days while autovacuum logs show it running constantly. The cause was one
          forgotten psql session — someone typed <code>BEGIN;</code>, ran a query, and went to lunch
          (for a week). Every dead tuple created after that moment, in every table, was
          unreclaimable. Diagnose it with <code>pg_stat_activity</code> (look for old{' '}
          <code>xact_start</code>), kill it with <code>pg_terminate_backend(pid)</code>, and prevent
          it with <code>idle_in_transaction_session_timeout</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="ANALYZE: feeding the query planner">
        <p>
          Autovacuum&apos;s quieter twin is <strong>autoanalyze</strong>. <code>ANALYZE</code>{' '}
          samples the table and stores per-column statistics — distinct-value counts, most-common
          values, histograms, and physical-order correlation — in <code>pg_statistic</code>{' '}
          (readable via the <code>pg_stats</code> view). The planner uses these to estimate row
          counts, and row-count estimates decide everything: index scan vs sequential scan, hash
          join vs nested loop. Stale statistics after a bulk load are the classic &quot;this query
          was fast yesterday&quot; bug — the fix is one <code>ANALYZE</code>. Sampling depth is
          controlled by <code>default_statistics_target</code> (default 100 ≈ 30,000 sampled rows
          per column); raise it per column for skewed distributions:{' '}
          <code>ALTER TABLE orders ALTER COLUMN customer_id SET STATISTICS 500;</code>
        </p>
      </ConceptBlock>

      <ConceptBlock title="Transaction ID wraparound: the failure mode that stops the database">
        <p>
          Everything above degrades performance. This one stops writes entirely. Transaction IDs are{' '}
          <strong>32-bit integers</strong> compared with modular arithmetic, so Postgres can only
          tell apart about <strong>2 billion</strong> XIDs of &quot;past&quot; at a time. If an
          unvacuumed tuple&apos;s <code>xmin</code> ever fell more than ~2B transactions behind, the
          arithmetic would wrap and that committed row would suddenly look like it was created in
          the <em>future</em> — i.e., silently invisible. Data loss. Postgres refuses to let that
          happen: as the limit approaches it emits warnings, and eventually{' '}
          <strong>shuts down all write transactions</strong> until a vacuum completes.
        </p>
        <p>
          The defense is <strong>freezing</strong>: VACUUM replaces sufficiently old{' '}
          <code>xmin</code> values with a special FrozenTransactionId that means &quot;committed
          forever, visible to everyone&quot; — resetting that tuple&apos;s age to zero. Autovacuum
          force-runs an anti-wraparound freeze on any table older than{' '}
          <code>autovacuum_freeze_max_age</code> (200M) regardless of dead-tuple counts — but a
          pinned xmin horizon or a disabled autovacuum blocks freezing too, and the clock keeps
          ticking on every write in the cluster. Monitor it:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT datname,
       age(datfrozenxid) AS xid_age,
       round(100.0 * age(datfrozenxid) / 2000000000, 2) AS pct_toward_shutdown
FROM pg_database
ORDER BY age(datfrozenxid) DESC;`}</pre>
        <p>
          Production rule: <strong>alert when age(datfrozenxid) crosses 500M</strong>. At 500M you
          have plenty of runway to find what&apos;s blocking freezing; at 1.8B you are in an
          emergency, racing a countdown with a database-wide write outage at the finish line.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'MVCC = multiple row versions so readers never block writers. UPDATE inserts a new version and stamps the old one with xmax; DELETE only sets xmax. SELECT xmin, xmax, ctid shows it all.',
          "A tuple is visible if its xmin committed before your snapshot AND its xmax hasn't (from your snapshot's view). Old snapshots keep old versions alive — by design.",
          'Dead tuples bloat tables AND indexes. VACUUM reclaims their space for reuse but never shrinks files; VACUUM FULL shrinks but takes an exclusive lock for the whole rewrite — use pg_repack online instead.',
          'Autovacuum fires at threshold + scale_factor × rows (default 20% — far too lazy for big tables; lower it per table). Never disable autovacuum.',
          'One long-running or idle-in-transaction session pins the xmin horizon and makes vacuum useless database-wide. Watch pg_stat_activity, set idle_in_transaction_session_timeout.',
          'XIDs are 32-bit: without freezing, the database force-stops writes near 2B transaction age. Alert on age(datfrozenxid) > 500M.',
        ]}
      />

      <PracticeLab
        title="MVCC & Vacuum"
        intro="Any scratch Postgres works (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). These are safe on a toy database — just don't run VACUUM FULL on anything shared."
        exercises={[
          {
            prompt:
              'Watch row versions being born: SELECT xmin, xmax, ctid on a row, UPDATE it twice, and observe how xmin and ctid change with each update. Explain where the old versions went.',
            setup:
              "CREATE TABLE mvcc_demo (id int PRIMARY KEY, val text);\nINSERT INTO mvcc_demo VALUES (1, 'original');",
            hint: 'Run SELECT xmin, xmax, ctid, * FROM mvcc_demo; after every statement. ctid is (page, slot) — watch the slot number climb.',
            solution:
              "SELECT xmin, xmax, ctid, * FROM mvcc_demo;  -- e.g. xmin=741, ctid=(0,1)\nUPDATE mvcc_demo SET val = 'v2' WHERE id = 1;\nSELECT xmin, xmax, ctid, * FROM mvcc_demo;  -- xmin=742, ctid=(0,2)\nUPDATE mvcc_demo SET val = 'v3' WHERE id = 1;\nSELECT xmin, xmax, ctid, * FROM mvcc_demo;  -- xmin=743, ctid=(0,3)",
            explanation:
              'Each UPDATE created a new physical tuple at a new ctid with your transaction ID as xmin. The old versions are still on page 0 with their xmax set — dead but present, invisible to your fresh snapshots. VACUUM will eventually collect them.',
          },
          {
            prompt:
              'Prove both versions coexist: open BEGIN in terminal 1 and SELECT the row; UPDATE and COMMIT from terminal 2; show terminal 1 still reads the old value while terminal 2 reads the new one.',
            setup: '-- same mvcc_demo table; use BEGIN ISOLATION LEVEL REPEATABLE READ in T1',
            hint: 'At the default READ COMMITTED, T1 takes a fresh snapshot per statement and would see the update. REPEATABLE READ holds one snapshot for the whole transaction.',
            solution:
              "-- T1:\nBEGIN ISOLATION LEVEL REPEATABLE READ;\nSELECT val FROM mvcc_demo WHERE id = 1;  -- 'v3'\n-- T2:\nUPDATE mvcc_demo SET val = 'v4' WHERE id = 1;\nSELECT val FROM mvcc_demo;               -- 'v4'\n-- T1:\nSELECT val FROM mvcc_demo WHERE id = 1;  -- still 'v3' — old version served\nCOMMIT;\nSELECT val FROM mvcc_demo WHERE id = 1;  -- 'v4'",
            explanation:
              "T2's UPDATE created a new version, but T1's snapshot predates T2's commit, so the visibility rule serves T1 the old tuple. No locks, no blocking — two transactions reading two different versions of the same logical row simultaneously. That old version also can't be vacuumed until T1 ends.",
          },
          {
            prompt:
              'Generate bloat and watch the counters: update every row in a 100k-row table, then read n_dead_tup and dead percentage from pg_stat_user_tables.',
            setup:
              'CREATE TABLE bloaty AS SELECT g AS id, md5(g::text) AS val FROM generate_series(1, 100000) g;',
            hint: "Stats are collected asynchronously — if n_dead_tup reads 0 right after the UPDATE, wait a second and re-query. pg_relation_size('bloaty') shows the file size.",
            solution:
              "SELECT pg_size_pretty(pg_relation_size('bloaty'));  -- note the size\nUPDATE bloaty SET val = md5(val);                    -- 100k new versions\nSELECT n_live_tup, n_dead_tup,\n       round(100.0 * n_dead_tup / (n_live_tup + n_dead_tup), 1) AS dead_pct\nFROM pg_stat_user_tables WHERE relname = 'bloaty';\n-- ~100000 dead (≈50%)\nSELECT pg_size_pretty(pg_relation_size('bloaty'));   -- roughly doubled",
            explanation:
              'One UPDATE of every row doubled the physical tuple count: 100k live versions plus 100k dead ones. The file size roughly doubled to hold them. This is the raw cost of MVCC that vacuum exists to pay down.',
          },
          {
            prompt:
              'Now clean it up: run VACUUM VERBOSE on the table, confirm n_dead_tup drops to ~0, and check whether the file shrank. Then explain why it did not.',
            hint: 'Compare pg_relation_size before and after. The VERBOSE output tells you exactly how many row versions were removed.',
            solution:
              "VACUUM VERBOSE bloaty;\n-- INFO: removed 100000 row versions in ... pages\nSELECT n_dead_tup FROM pg_stat_user_tables WHERE relname = 'bloaty';  -- 0\nSELECT pg_size_pretty(pg_relation_size('bloaty'));  -- same size as before!\n-- the space is in the Free Space Map, ready for reuse:\nUPDATE bloaty SET val = md5(val);  -- reuses freed slots\nSELECT pg_size_pretty(pg_relation_size('bloaty'));  -- barely grows",
            explanation:
              'VACUUM handed the dead tuples’ space to the Free Space Map but never returns pages to the OS — the file stays big. The follow-up UPDATE proves the space is genuinely reusable: 100k new versions fit without growing the file. Only VACUUM FULL or pg_repack shrink the file itself.',
          },
          {
            prompt:
              'Wraparound monitoring: query age(datfrozenxid) for every database, and find the tables whose relfrozenxid is oldest — the ones autovacuum will force-freeze first.',
            hint: "Databases: pg_database.datfrozenxid. Tables: pg_class.relfrozenxid where relkind = 'r'. age() converts an XID into how-many-transactions-ago.",
            solution:
              "SELECT datname, age(datfrozenxid) AS xid_age,\n       round(100.0 * age(datfrozenxid) / 2000000000, 2) AS pct_used\nFROM pg_database ORDER BY 2 DESC;\n\nSELECT relname, age(relfrozenxid) AS xid_age,\n       pg_size_pretty(pg_total_relation_size(oid)) AS size\nFROM pg_class\nWHERE relkind = 'r'\nORDER BY age(relfrozenxid) DESC LIMIT 10;",
            explanation:
              'On a fresh docker instance the ages are tiny; on a busy production cluster this is the query behind your most important database alert. A database is only as safe as its oldest table — one huge table autovacuum never finishes freezing drags datfrozenxid, and the whole cluster, toward the 2B shutdown.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You DELETE 90% of a 200 GB table to free disk space. Autovacuum runs successfully overnight. In the morning, df shows the disk just as full. Why?',
            options: [
              'Autovacuum only marks tuples dead; a manual VACUUM is needed to remove them',
              'VACUUM reclaimed the space into the Free Space Map for reuse, but it never returns pages to the OS — the file stays 200 GB until VACUUM FULL or pg_repack rewrites it',
              'The deleted rows are retained in the WAL until the next checkpoint',
            ],
            answer: 1,
            explanation:
              "This is VACUUM's most misunderstood property: it recycles space inside the file, it doesn't shrink the file. If the table will grow back, the reclaimed space gets reused and nothing more is needed. If you truly need the disk back, pg_repack rebuilds it online; VACUUM FULL does too but locks the table for the whole rewrite.",
          },
          {
            question:
              "A table's n_dead_tup climbs for days even though the autovacuum logs show it vacuuming the table repeatedly. pg_stat_activity shows a session in state 'idle in transaction' with xact_start three days old. What's the connection?",
            options: [
              'The idle session holds a table lock that makes autovacuum skip the table',
              "The idle session's old snapshot pins the xmin horizon — VACUUM runs but cannot remove any tuple that died after that snapshot, database-wide",
              'Autovacuum is throttled by the idle connection consuming a worker slot',
            ],
            answer: 1,
            explanation:
              'VACUUM may only remove tuples invisible to every possible snapshot. A three-day-old open transaction means every tuple deleted or replaced in the last three days is still "potentially needed" — vacuum scans, finds them, and must leave them. Kill the session (pg_terminate_backend) and set idle_in_transaction_session_timeout so it can\'t recur.',
          },
          {
            question:
              'A senior engineer proposes fixing a bloated 500 GB production table with VACUUM FULL "since regular VACUUM isn\'t shrinking it". What do you tell them?',
            options: [
              'Good idea — VACUUM FULL is just a more thorough VACUUM',
              'VACUUM FULL takes an ACCESS EXCLUSIVE lock for the entire multi-hour rewrite, blocking all reads and writes — use pg_repack for an online rebuild, or schedule a real maintenance window',
              'Run VACUUM FULL FREEZE instead, which skips the lock',
            ],
            answer: 1,
            explanation:
              "The name is misleading: VACUUM FULL is a full table rewrite behind an exclusive lock, not a stronger garbage collection. On 500 GB that's hours of total unavailability for that table — the classic self-inflicted outage. pg_repack does the same rewrite while the table stays online, taking only brief locks at the start and end.",
          },
          {
            question:
              'Autovacuum uses the default scale factor of 0.2 on your 50-million-row orders table. Users report the table gets slower every week. How many dead tuples accumulate before autovacuum even starts, and what is the fix?',
            options: [
              'About 10 million dead tuples (20% + threshold) — lower the per-table scale factor, e.g. ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.01)',
              'About 50,000 dead tuples — increase autovacuum_naptime so vacuum runs less often',
              'Zero — autovacuum runs continuously regardless of table size',
            ],
            answer: 0,
            explanation:
              'The trigger is threshold (50) + scale_factor (0.2) × rows: for 50M rows, ~10M dead tuples before the first pass even begins — and by then the vacuum itself is a huge job. Percentage-based defaults punish big tables; per-table overrides with a 1% scale factor keep the garbage small and the vacuums cheap.',
          },
          {
            question:
              'Your monitoring fires: age(datfrozenxid) = 1.5 billion on the main database and climbing. What is at stake, and what do you do right now?',
            options: [
              'Nothing urgent — the counter resets itself at 2 billion',
              'At ~2B Postgres will refuse all writes to prevent wraparound corruption. Find what is blocking freezing (long transactions, stuck/disabled autovacuum, an enormous table) and run aggressive VACUUM (FREEZE) on the oldest tables immediately',
              'Restart Postgres — transaction IDs are reassigned on startup',
            ],
            answer: 1,
            explanation:
              'At 1.5B you are 75% of the way to a full write outage and something has been blocking freezing for a long time — a pinned xmin horizon, autovacuum disabled or drowning, or one giant table it never finishes. Kill old transactions, prioritize VACUUM FREEZE on the tables with the oldest relfrozenxid, and watch age() fall. Restarting changes nothing; XIDs live in the data files.',
          },
          {
            question:
              'A row is updated 1,000 times per day but queried only by primary key. A colleague suggests adding indexes on three more of its columns "for future flexibility". Beyond write overhead, what MVCC-specific cost does this add?',
            options: [
              'Indexes prevent VACUUM from removing dead tuples in that table',
              'Each new index makes updates that touch any indexed column ineligible for HOT (heap-only tuple) updates — every update then writes entries into all indexes and creates more index bloat',
              'None — indexes are independent of MVCC',
            ],
            answer: 1,
            explanation:
              'HOT updates skip index maintenance entirely when no indexed column changed and the new version fits on the same page — a huge win on hot rows. Every additional index widens the set of columns whose change breaks the HOT path, multiplying index write traffic and bloat. Index columns you query, not columns you might query someday.',
          },
          {
            question:
              'After a nightly job bulk-loads 20 million rows into a fresh table, the first morning query picks a terrible plan (sequential scan where an index scan would win). Autovacuum had not touched the table yet. Minimal fix?',
            options: [
              'Rebuild the indexes with REINDEX',
              'Run ANALYZE on the table — the planner was estimating from empty-table statistics; loading data does not update them',
              'Run VACUUM FULL to compact the fresh data',
            ],
            answer: 1,
            explanation:
              'Planner statistics only update via ANALYZE (manual or auto). A freshly loaded table looks empty to the planner until then, so its row estimates — and every plan choice built on them — are garbage. Bulk-load pipelines should end with an explicit ANALYZE rather than waiting for autoanalyze to notice.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
