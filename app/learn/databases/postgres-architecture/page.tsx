import { Clock, Gauge, ShieldCheck, Terminal, Unlink2 } from 'lucide-react';
import type { Metadata } from 'next';

import { Callout } from '@/components/features/learn/callout';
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
  title: 'PostgreSQL Architecture',
  description:
    'Processes, shared memory, 8KB pages — the machine underneath every query, and why 500 connections melt a server.',
};

export default function PostgresArchitecturePage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 02"
        title="PostgreSQL Architecture"
        intro="PostgreSQL is not a black box — it's a family of OS processes sharing one memory region, reading and writing 8KB pages. Once you can see that machine, every slow query, every connection-limit error, and every memory knob has a mechanical explanation instead of a guess."
      />

      <ConceptBlock title="One process per connection — the postmaster and its children">
        <p>
          When PostgreSQL starts, a single parent process — the <strong>postmaster</strong> — comes
          up first. It owns the shared memory segment, listens on port 5432, and does almost no
          query work itself. Its job: authenticate each incoming connection (against{' '}
          <code>pg_hba.conf</code>), then <strong>fork() a dedicated backend process</strong> for
          it. Not a thread — a full OS process that parses, plans, and executes every query for that
          one client, then dies on disconnect. If a backend crashes, the postmaster restarts
          everything to guarantee a consistent state; if the postmaster dies, all backends die with
          it.
        </p>
        <p>You can watch the whole family from the shell:</p>
        <CodeBlock
          code={`$ ps aux | grep postgres
postgres  1234  postgres -D /var/lib/postgresql/16/main   ← postmaster
postgres  1235  postgres: checkpointer
postgres  1236  postgres: background writer
postgres  1237  postgres: walwriter
postgres  1238  postgres: autovacuum launcher
postgres  1239  postgres: stats collector
postgres  1350  postgres: app_user mydb 10.0.0.5(52341) idle    ← a backend
postgres  1351  postgres: app_user mydb 10.0.0.5(52342) SELECT  ← a backend, working`}
          language="bash"
          className="mt-3"
        />
        <p>
          Every line after the launchers is one client connection — and the process title even shows
          what it&apos;s doing right now. This is the single best free observability trick in
          Postgres.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The background workers — the staff that runs the building">
        <p>
          Alongside the backends, a fixed crew of workers runs whether or not any client is
          connected. <strong>Checkpointer</strong>: periodically flushes all dirty pages in shared
          buffers to disk, so crash recovery only replays the write-ahead log from the last
          checkpoint. <strong>Background writer (bgwriter)</strong>: trickles dirty pages to disk{' '}
          <em>between</em> checkpoints so the checkpoint itself isn&apos;t one giant I/O spike.{' '}
          <strong>WAL writer</strong>: flushes the WAL buffer to disk on a tight loop and at every
          commit — the durability guarantee lives here. <strong>Autovacuum launcher</strong>:
          watches tables for dead-tuple buildup and spawns vacuum workers (MVCC and vacuum: next
          lessons). <strong>Stats collector</strong>: gathers activity statistics from all backends
          — every time you query <code>pg_stat_activity</code> or <code>pg_stat_user_tables</code>,
          you&apos;re reading its output. The postmaster restarts any of these that crash.
        </p>

        <Callout variant="concept" icon={ShieldCheck} title="Why committed data survives a crash">
          <p>
            Before a transaction is reported as committed, Postgres writes the change to the WAL{' '}
            <strong>and calls fsync()</strong>&nbsp;to force it onto durable storage — not just into
            a write buffer that vanishes on power loss. If the server crashes right after, the data
            pages in shared_buffers can be stale or half-written; it doesn&apos;t matter. On
            restart, Postgres replays every WAL record since the last checkpoint and rebuilds
            exactly the state your commits promised. That replay is only trustworthy because{' '}
            <code>fsync</code> guaranteed the WAL itself survived the crash. Set{' '}
            <code>fsync = off</code> for a benchmark and commits get faster with a real catch: a
            crash can silently lose transactions the client was already told succeeded.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="A query's journey through the machine">
        <p>
          Put the pieces together. Here is what actually happens between your app calling{' '}
          <code>cursor.execute()</code> and rows coming back:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="SELECT * FROM orders WHERE customer_id = 42"
        leftActor="Client / Backend"
        rightActor="Postgres internals"
        autoPlayMs={2200}
        steps={[
          {
            from: 'left',
            label: 'TCP connect to :5432',
            detail:
              'The postmaster accepts the connection, checks pg_hba.conf, authenticates. If max_connections is already reached: "FATAL: sorry, too many clients already" — the error every backend engineer eventually meets.',
          },
          {
            from: 'right',
            label: 'fork() → new backend process',
            detail:
              'The postmaster forks a dedicated OS process for this client and hands over the socket. This backend now costs ~5-10MB of RAM and a slot in the shared lock table — before running a single query.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Query string arrives',
            detail:
              'The backend parses (syntax → parse tree), analyzes (does the table exist? does the user have SELECT permission?), and rewrites (expands views, applies row-level security).',
          },
          {
            from: 'right',
            label: 'Planner picks the cheapest plan',
            detail:
              'Using statistics from pg_stats, the planner costs candidate plans — Seq Scan vs Index Scan — in abstract units (seq_page_cost=1.0, random_page_cost=4.0 by default). effective_cache_size tilts this choice: a bigger value makes index scans look cheaper.',
          },
          {
            from: 'right',
            label: 'Executor asks shared_buffers for page 3',
            detail:
              'The index gave physical row locations (CTIDs). For each needed 8KB page, first stop: shared_buffers, the Postgres-owned page cache in shared memory. Hit = microseconds, no I/O.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Miss → OS page cache → disk',
            detail:
              'On a miss, the read() call may still be served from the OS page cache (fast, no physical I/O). Only a miss in BOTH caches touches the disk — tens of milliseconds on spinning rust, still the slowest path on NVMe. The page is copied into shared_buffers either way.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'Visibility check per tuple',
            detail:
              'Each tuple found is checked against the transaction snapshot: is its creator committed? Is it deleted? Dead and uncommitted versions are skipped — this is MVCC, next lesson.',
          },
          {
            from: 'left',
            label: 'Rows stream back over TCP',
            detail:
              'Rows are streamed to the client as they are produced. On disconnect the backend process exits and the postmaster reclaims its shared-memory slot.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Why 500 connections melt a server">
        <p>
          The process-per-connection model is robust (one crashing backend can&apos;t corrupt the
          others&apos; memory) but expensive. Each backend carries{' '}
          <strong>~5–10&nbsp;MB of its own memory</strong> — catalog caches, planner structures —
          before doing any work. 500 connections is <strong>2.5–5&nbsp;GB of RAM gone</strong>{' '}
          before a single sort runs. Each backend also needs a slot in the shared-memory lock table,
          and the OS scheduler has to context-switch between hundreds of processes — at 1,000
          connections the scheduler overhead alone is severe. Worse: setting{' '}
          <code>max_connections = 1000</code> &quot;just in case&quot; permanently reserves shared
          memory (lock slots, proc array entries) for backends you never run.
        </p>
        <p>
          The kicker is that most of those 500 connections are <em>idle</em>&nbsp;most of the time —
          your web app holds them open between requests. You&apos;re paying full process cost for
          connections doing nothing.
        </p>

        <Callout variant="pattern" icon={Terminal} title="Try this right now">
          <p>
            Open a psql session against your dev box (or any app database you can reach) and run{' '}
            <code>SELECT * FROM pg_stat_activity WHERE state = &apos;idle&apos;</code>, then count
            the rows. We bet it outnumbers your active queries at least 10 to 1. That gap — dozens
            of processes doing nothing, each still costing 5–10&nbsp;MB and a lock-table slot — is
            the entire argument for pooling, made concrete on your own machine instead of taken on
            faith.
          </p>
        </Callout>

        <p>For the full breakdown by state:</p>
        <CodeBlock
          code={`SELECT count(*) AS total,
       count(*) FILTER (WHERE state = 'idle') AS idle,
       count(*) FILTER (WHERE state = 'active') AS active,
       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_txn
FROM pg_stat_activity
WHERE pid != pg_backend_pid();`}
          language="sql"
          className="mt-3"
        />
        <p>
          In a typical web app, idle dwarfs active by 10:1 or more — which is exactly the problem
          pooling solves.
        </p>
      </ConceptBlock>

      <ConceptBlock title="PgBouncer — multiplexing the herd">
        <p>
          <strong>PgBouncer</strong> sits between your app and Postgres and multiplexes many
          application connections onto a small pool of real backend processes: 500 app threads, 20
          actual backends. Its modes matter. <strong>Session mode</strong>: an app connection owns a
          backend for its whole session — barely helps, since idle sessions still hog backends.{' '}
          <strong>Transaction mode</strong>: a backend is borrowed only for the duration of a
          transaction, then returned to the pool — this is the useful one, but it breaks anything
          that assumes a persistent session: <code>SET</code>, advisory locks, prepared statements.{' '}
          <strong>Statement mode</strong>: returned after every statement — too restrictive for real
          apps.
        </p>
        <CodeBlock
          code={`; pgbouncer.ini
[pgbouncer]
pool_mode = transaction
max_client_conn = 1000     ; app-facing connections
default_pool_size = 20     ; real Postgres backends`}
          language="plaintext"
          className="mt-3"
        />

        <Callout
          variant="pitfall"
          icon={Unlink2}
          title='"I set search_path and it just... disappeared"'
        >
          <p>
            You run <code>SET search_path = tenant_42</code>&nbsp;for a multi-tenant query, then run
            your next query expecting the same schema — and it&apos;s querying <code>public</code>
            &nbsp;again. Nothing crashed; the app just silently used the wrong tables. Here&apos;s
            why: in transaction mode, PgBouncer hands your <em>next</em> transaction to whichever
            real backend is free — almost certainly a different physical process than the one that
            ran your <code>SET</code>. Session state (search_path, <code>SET ROLE</code>, prepared
            statements, advisory locks) lives on that one backend, not on your app&apos;s logical
            connection, so it doesn&apos;t follow you. The fix: use <code>SET LOCAL</code>
            &nbsp;inside an explicit transaction (it&apos;s scoped to that transaction only, which
            is exactly the lifetime a pooled connection actually has), or pass the tenant as a query
            parameter instead of a session variable.
          </p>
        </Callout>

        <p>
          Django&apos;s <code>CONN_MAX_AGE</code> is the app-side half of the story: with the
          default <code>0</code>, Django opens and closes a Postgres connection <em>per request</em>{' '}
          — a fork() per request, brutal. Setting <code>CONN_MAX_AGE = 60</code> (or{' '}
          <code>None</code>) makes each worker reuse its connection. But persistent app connections
          multiplied by many workers is exactly how you creep toward 500 backends — so at any real
          scale the answer is both: persistent connections from Django, into PgBouncer in
          transaction mode. Every managed Postgres (RDS, Supabase) puts a pooler in front for this
          reason; past ~100 connections it&apos;s not optional.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Memory architecture — the knobs that matter">
        <p>
          Postgres memory splits into one <strong>shared</strong> region all backends map
          (shared_buffers, WAL buffers, the lock table) and <strong>per-backend</strong> local
          memory (work_mem, maintenance_work_mem, catalog caches). The shared part is allocated once
          at startup; the local part multiplies by connection count — which is where servers die.
        </p>
        <p>
          <strong>shared_buffers</strong>&nbsp;is Postgres&apos;s own page cache. The canonical
          starting point is <strong>25% of RAM</strong> — but the reasoning matters more than the
          rule: Postgres deliberately relies on the{' '}
          <strong>OS page cache as a second-level cache</strong>. A page evicted from shared_buffers
          is usually still in kernel memory, so the &quot;miss&quot; costs a memcpy, not a disk
          seek. On a 64&nbsp;GB server: 16&nbsp;GB shared_buffers, ~40&nbsp;GB left for the OS
          cache. Replacement is clock-sweep (approximate LRU with a 0–5 usage count per buffer), so
          hot pages survive a one-off full-table scan.
        </p>

        <Callout
          variant="pitfall"
          icon={Gauge}
          title="You set shared_buffers = 75% and queries got slower"
        >
          <p>
            The reasoning felt obvious: &quot;give Postgres more of its own cache.&quot; On a
            64&nbsp;GB box that&apos;s 48&nbsp;GB to shared_buffers, leaving ~16&nbsp;GB for the OS.
            Two things go wrong at once. First, the same hot pages now get cached{' '}
            <strong>twice</strong> — once in shared_buffers, once in the OS page cache — so
            effective cache size actually <em>shrinks</em>&nbsp;relative to what 25% + a fat OS
            cache gave you. Second, checkpoints got worse: a bigger shared_buffers means more dirty
            pages can accumulate before a checkpoint flushes them, so each checkpoint writes more
            data in one burst — bigger I/O spikes, more WAL to replay if you crash mid-checkpoint.
            The fix isn&apos;t a bigger number, it&apos;s the 25% rule plus watching{' '}
            <code>pg_statio_user_tables</code> hit rates to confirm the working set actually fits.
          </p>
        </Callout>

        <p>
          <strong>work_mem</strong> is the most dangerous knob in the file, because it is{' '}
          <strong>per operation, not per connection</strong>. One query with two hash joins and a
          sort can claim work_mem three times. The war-story math: someone sees{' '}
          <code>Sort Method: external merge Disk</code>&nbsp;in an EXPLAIN, bumps work_mem to
          64&nbsp;MB globally, and ships it. 200 connections × 3 operations × 64&nbsp;MB ={' '}
          <strong>38&nbsp;GB</strong>&nbsp;of potential allocation on a 32&nbsp;GB server. The OOM
          killer takes out a backend, the postmaster declares crash recovery, and every connection
          drops at peak traffic. Keep the global value small (4–16&nbsp;MB) and raise it{' '}
          <em>per session</em> for the one reporting query that needs it:{' '}
          <code>SET work_mem = &apos;256MB&apos;</code>. When work_mem runs out Postgres
          doesn&apos;t crash — it spills the sort to temp files on disk, which is slow but safe.
        </p>
        <p>
          <strong>maintenance_work_mem</strong>&nbsp;feeds VACUUM, CREATE INDEX, and foreign-key
          validation. You rarely run many of these concurrently, so 512&nbsp;MB–2&nbsp;GB is safe
          and makes index builds dramatically faster (fewer sort passes).{' '}
          <strong>effective_cache_size</strong> allocates <em>nothing</em>&nbsp;— it&apos;s a
          planner hint estimating total cache across shared_buffers <em>plus</em>&nbsp;the OS page
          cache. Leave it at the 4&nbsp;GB default on a 64&nbsp;GB server and the planner
          underestimates cache efficiency and picks sequential scans where index scans would win.
          Set it to roughly RAM minus what the OS and other processes need (~48&nbsp;GB on that
          server).
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The four memory knobs"
        columns={['Setting', 'What it is / safe starting point', 'The classic mistake']}
        rows={[
          [
            'shared_buffers',
            "Postgres's shared page cache — 25% of RAM",
            'Setting it to 75% of RAM — starves the OS page cache, the second cache level',
          ],
          [
            'work_mem',
            'Per sort/hash OPERATION memory — 4–16MB globally, raise per session',
            'Big global value × connections × operations per query = OOM at peak load',
          ],
          [
            'maintenance_work_mem',
            'For VACUUM / CREATE INDEX — 512MB–2GB, rarely concurrent',
            'Leaving it tiny, then wondering why index builds take hours',
          ],
          [
            'effective_cache_size',
            'Planner HINT (allocates nothing) — shared_buffers + expected OS cache, ~50-75% RAM',
            'Leaving the 4GB default on a big server — planner shuns index scans',
          ],
        ]}
      />

      <ConceptBlock title="The 8KB page — how rows actually live on disk">
        <p>
          Every table and index is a sequence of <strong>8&nbsp;KB pages</strong>. Inside each page:
          a <strong>24-byte header</strong> (including <code>pd_lsn</code> — the WAL position of the
          last change, plus free-space pointers), then an array of <strong>item pointers</strong>{' '}
          (line pointers, 4 bytes each) growing downward from the top, then free space, then the{' '}
          <strong>tuples themselves packed upward from the bottom</strong>. The two grow toward each
          other; when they meet, the page is full. A row&apos;s physical address — its{' '}
          <code>ctid</code>, like <code>(3,7)</code> — means &quot;page 3, item pointer 7.&quot;
          Each tuple carries its own 23-byte header (<code>xmin</code>, <code>xmax</code>, flags)
          before any of your column data — the raw material of MVCC, next lesson.
        </p>
        <CodeBlock
          code={`┌────────────────────────────┐  8192 bytes
│ Page header (24B, pd_lsn…) │
│ Item pointers ↓ (4B each)  │
│                            │
│        free space          │
│                            │
│ Tuples ↑ (23B header + data)│
│ Special area (indexes only)│
└────────────────────────────┘`}
          language="plaintext"
          className="mt-3"
        />
        <p>
          A row can&apos;t span pages — so what about a 2&nbsp;MB JSON blob? <strong>TOAST</strong>{' '}
          (The Oversized-Attribute Storage Technique). Values over ~2&nbsp;KB get compressed (pglz
          or lz4); if still too big, they&apos;re sliced into chunks stored in a hidden companion{' '}
          <em>TOAST table</em>, and the main row keeps only a pointer. The practical consequence:{' '}
          <code>SELECT id, status FROM orders</code> never touches TOAST even if the{' '}
          <code>notes</code> column holds megabytes — but <code>SELECT *</code>&nbsp;pays to fetch
          and decompress every chunk. This is one of the concrete reasons &quot;don&apos;t SELECT *
          in production&quot; is real advice, not style pedantry.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The planner's cost model — a preview">
        <p>
          Step 4 of the journey deserves one more beat. The planner doesn&apos;t time anything — it{' '}
          <em>estimates</em>, using statistics gathered by ANALYZE and a handful of cost constants:{' '}
          <code>seq_page_cost = 1.0</code> (the baseline), <code>random_page_cost = 4.0</code> (a
          random page read assumed 4× dearer — a spinning-disk assumption; on SSDs set it to ~1.1,
          one of the highest-leverage single changes you can make),{' '}
          <code>cpu_tuple_cost = 0.01</code> per row processed. It costs each candidate plan and
          picks the cheapest. For now the architecture point: the plan is chosen from{' '}
          <em>numbers about your data</em>, and you control those numbers — EXPLAIN and how to read
          it gets a full lesson later.
        </p>

        <Callout variant="watch-out" icon={Clock} title="How often does ANALYZE actually run?">
          <p>
            You don&apos;t usually run it by hand — autovacuum runs it for you, triggered per table
            once roughly <code>10%</code> of its rows have changed (
            <code>autovacuum_analyze_scale_factor = 0.1</code>, plus a small base threshold). For a
            10-million-row table, that&apos;s a million changed rows before stats refresh — long
            enough that a fast-growing or rapidly-shifting table can serve stale statistics for a
            while. When stats go stale, the planner&apos;s row-count estimates drift from reality
            and it picks the wrong shape of plan: a sequential scan where an index would win, or a
            nested loop over what it thinks is a handful of rows that&apos;s actually millions. If a
            query&apos;s performance changed after a big bulk load or delete and nothing else did,
            running <code>ANALYZE</code>&nbsp;by hand is the first thing to try — it&apos;s
            read-only and cheap, so there&apos;s little reason not to.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="Observability — see the machine, don't guess">
        <p>
          Everything in this lesson is inspectable live. <code>ps aux | grep postgres</code>
          &nbsp;shows the process tree with each backend&apos;s user, database, client, and current
          state in its process title. <code>pg_stat_activity</code> is the same view from inside
          SQL: one row per backend with <code>state</code> (<code>active</code>, <code>idle</code>,
          the dreaded <code>idle in transaction</code>), <code>wait_event_type</code> (is it waiting
          on a Lock? IO? the Client?), <code>xact_start</code>, and the current query.{' '}
          <code>SHOW shared_buffers</code> and friends read any setting; the{' '}
          <code>pg_buffercache</code> extension shows exactly which tables occupy your shared
          buffers; <code>pg_statio_user_tables</code> gives per-table cache hit rates (hot tables
          should sit above 99%). When something is slow, the discipline is: look first, tune second.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'One OS process per connection: the postmaster authenticates and forks a backend; checkpointer, bgwriter, walwriter, autovacuum launcher, and stats collector run the background machinery.',
          'Each backend costs ~5-10MB plus a lock-table slot plus scheduler overhead — 500 connections burn gigabytes doing mostly nothing. Past ~100 connections, PgBouncer in transaction mode is mandatory.',
          'shared_buffers ≈ 25% of RAM because the OS page cache is a deliberate second cache level; effective_cache_size is a planner hint about both combined, not an allocation.',
          'work_mem is per OPERATION: connections × operations × work_mem is the real ceiling. Keep the global value small and SET it per session for heavy queries.',
          'All data lives in 8KB pages — header, item pointers growing down, tuples growing up; values over ~2KB are compressed and moved out-of-line by TOAST, which is why SELECT * on wide tables hurts.',
          'The whole machine is observable: ps aux, pg_stat_activity, SHOW, pg_buffercache. Look at what the system is doing before touching a knob.',
        ]}
      />

      <PracticeLab
        title="PostgreSQL architecture"
        intro="Run these against any Postgres you can reach (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres works fine). The point is to see the processes and memory numbers with your own eyes."
        exercises={[
          {
            prompt:
              'Look at the actual process tree of a running Postgres. Identify the postmaster, each background worker, and any client backends. What extra information does each backend line show?',
            hint: 'On the host running Postgres: ps aux | grep postgres. In Docker: docker exec <container> ps aux.',
            solution:
              '$ ps aux | grep postgres\n# postmaster: the line with "-D /path/to/data"\n# workers: "postgres: checkpointer", "postgres: background writer",\n#          "postgres: walwriter", "postgres: autovacuum launcher"\n# backends: "postgres: <user> <db> <client_addr>(<port>) <state>"\n#           e.g. "postgres: app_user mydb 10.0.0.5(52341) idle"',
            explanation:
              'Postgres rewrites each process title to show user, database, client, and current state — free observability with no SQL access needed. One backend line per connection is the process-per-connection model made visible.',
          },
          {
            prompt:
              'Query pg_stat_activity to count connections grouped by state. How many are idle vs active? Then check how close you are to max_connections.',
            hint: 'FILTER (WHERE state = ...) on count(*), and exclude your own session with pid != pg_backend_pid(). SHOW max_connections for the limit.',
            solution:
              "SELECT count(*) AS total,\n       count(*) FILTER (WHERE state = 'idle') AS idle,\n       count(*) FILTER (WHERE state = 'active') AS active,\n       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_txn\nFROM pg_stat_activity\nWHERE pid != pg_backend_pid();\n\nSHOW max_connections;",
            explanation:
              'In a real web app, idle typically dwarfs active — each of those idle rows is a full OS process holding 5-10MB. This ratio is the argument for a transaction-mode pooler: those idle app connections could share a handful of real backends.',
          },
          {
            prompt:
              'Inspect the memory configuration of your server with SHOW: shared_buffers, work_mem, maintenance_work_mem, effective_cache_size. Which of these four actually allocates memory?',
            hint: 'SHOW <name>; one at a time, or query pg_settings for all four at once.',
            solution:
              "SELECT name, setting, unit\nFROM pg_settings\nWHERE name IN ('shared_buffers', 'work_mem',\n               'maintenance_work_mem', 'effective_cache_size');\n\n-- shared_buffers: allocated once at startup (shared)\n-- work_mem / maintenance_work_mem: per-operation limits, allocated on demand\n-- effective_cache_size: allocates NOTHING — planner hint only",
            explanation:
              'The defaults are tiny (shared_buffers 128MB, effective_cache_size 4GB) because Postgres must start on any machine. On real hardware, an untouched effective_cache_size silently biases the planner toward sequential scans.',
          },
          {
            prompt:
              'Memory math: a 32GB server runs max_connections = 300 with work_mem = 128MB set globally. During a reporting burst, 150 connections each run a query with 2 hash joins and 1 sort. What is the worst-case work_mem demand, and what actually happens? Write the safer configuration.',
            hint: 'connections × operations per query × work_mem. Compare against 32GB minus shared_buffers.',
            solution:
              "-- worst case: 150 × 3 × 128MB = 57.6 GB on a 32 GB box\n-- reality: allocations climb until the OOM killer shoots a backend;\n-- postmaster detects the crash and restarts ALL backends (crash recovery)\n-- → every client disconnected at peak load\n\n-- safer:\nshared_buffers = 8GB          -- 25% of RAM\nwork_mem = 8MB                -- 300 × 3 × 8MB ≈ 7GB worst case\nmaintenance_work_mem = 1GB\neffective_cache_size = 24GB\n\n-- and per heavy session only:\nSET work_mem = '256MB';  -- run the big report;  RESET work_mem;",
            explanation:
              'work_mem multiplies by operation, not connection — a single query can claim it several times. The global value must survive the multiplication; individual heavy queries get a session-level raise instead.',
          },
          {
            prompt:
              'See TOAST in action: create a table with a text column, insert one small value and one 100KB value, and find the hidden TOAST table and its size.',
            setup:
              "CREATE TABLE toast_demo (id int, body text);\nINSERT INTO toast_demo VALUES (1, 'small');\nINSERT INTO toast_demo VALUES (2, repeat('x', 100000));",
            hint: 'pg_class has a reltoastrelid column linking a table to its TOAST table. pg_relation_size on both shows where the bytes went.',
            solution:
              "SELECT c.relname AS main_table,\n       t.relname AS toast_table,\n       pg_size_pretty(pg_relation_size(c.oid)) AS main_size,\n       pg_size_pretty(pg_total_relation_size(t.oid)) AS toast_size\nFROM pg_class c\nJOIN pg_class t ON t.oid = c.reltoastrelid\nWHERE c.relname = 'toast_demo';\n\n-- note: repeat('x', 100000) compresses extremely well (pglz),\n-- so the TOAST table may be small — try md5-based random text\n-- to see real out-of-line chunks",
            explanation:
              'The 100KB value cannot fit in an 8KB page, so Postgres compressed it and (if still large) sliced it into chunks in the companion TOAST table, leaving only a pointer in the main row. Queries that skip the body column never touch TOAST at all.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A DBA sets work_mem = 256MB globally "because sorts were spilling to disk." The server has 200 connections and 64GB of RAM. What is the failure mode waiting to happen?',
            options: [
              'Nothing — work_mem is per connection, so worst case is 200 × 256MB = 50GB, which fits',
              'work_mem is per sort/hash OPERATION — a query with 3 such operations can claim it 3 times, so a busy period can demand 150GB+ and invoke the OOM killer',
              'Postgres will refuse to start because work_mem × max_connections exceeds RAM',
            ],
            answer: 1,
            explanation:
              'work_mem multiplies by operation, not connection: 200 connections × 3 operations × 256MB = 150GB of potential demand. Postgres does no global accounting, so allocation proceeds until the OS kills a backend — and the postmaster then restarts everything, dropping every client. Keep the global value small; raise it per session for the queries that need it.',
          },
          {
            question:
              'Your API starts failing with "FATAL: sorry, too many clients already" during traffic spikes. pg_stat_activity shows 95 of 100 connections in state "idle". What is the right fix?',
            options: [
              'Raise max_connections to 1000 — the server clearly needs more capacity',
              'Put PgBouncer in transaction mode in front — the idle connections are full OS processes that could share a small pool of real backends',
              'Restart Postgres regularly to clear out the idle connections',
            ],
            answer: 1,
            explanation:
              'The connections are not doing work — they are app-side keepalives each costing a 5-10MB backend process. Raising max_connections just burns more RAM and shared memory (lock slots are reserved for the max even when unused). Transaction pooling lets hundreds of mostly-idle app connections share ~20 real backends.',
          },
          {
            question:
              'You move from a 4GB dev box to a dedicated 64GB production server but keep the default postgresql.conf. Queries that should use indexes keep choosing sequential scans. Which setting is the most likely culprit?',
            options: [
              'effective_cache_size is still 4GB — the planner assumes almost nothing is cached, making random-access index scans look expensive',
              'shared_buffers is too large for the new server',
              'maintenance_work_mem is too small, so indexes were built corrupted',
            ],
            answer: 0,
            explanation:
              'effective_cache_size allocates nothing — it tells the planner how much data is likely cached across shared_buffers plus the OS page cache. At the 4GB default on a 64GB server, the planner prices index scans as mostly-random disk I/O and prefers sequential scans. Set it to roughly 48GB (and random_page_cost to ~1.1 on SSDs).',
          },
          {
            question:
              'Why is setting shared_buffers to 75% of RAM usually a mistake, even on a dedicated database server?',
            options: [
              'Postgres cannot address more than 8GB of shared memory',
              'Postgres deliberately uses the OS page cache as a second cache level — starving it means shared_buffers misses go to disk instead of kernel memory',
              'Larger shared_buffers makes the clock-sweep algorithm slower than the queries it serves',
            ],
            answer: 1,
            explanation:
              'A page evicted from shared_buffers is normally still in the OS page cache, so re-reading it costs a memcpy, not a disk seek. Give shared_buffers 75% of RAM and that second level disappears — every miss becomes physical I/O. The 25% rule keeps both tiers alive; verify your working set fits with pg_buffercache.',
          },
          {
            question:
              'ps aux on your database server shows processes named "checkpointer" and "background writer". A colleague asks why Postgres needs both when they both write dirty pages to disk. The correct distinction is:',
            options: [
              'The checkpointer writes data pages, the background writer writes WAL',
              'The checkpointer flushes ALL dirty pages at checkpoint time to bound crash-recovery replay; the bgwriter trickles pages out between checkpoints so that flush is not one giant I/O spike',
              'They are redundant — the bgwriter is a legacy process kept for compatibility',
            ],
            answer: 1,
            explanation:
              'The checkpointer exists for recovery: after a checkpoint, WAL before that point never needs replaying. But flushing every dirty page at once would hammer the disk, so the bgwriter smooths the load by cleaning buffers continuously in between. WAL itself is flushed by a third process, the walwriter.',
          },
          {
            question:
              'A table has a 500KB JSONB "payload" column. Query A: SELECT id, status FROM events WHERE id = 7. Query B: SELECT * FROM events WHERE id = 7. Why is B dramatically slower even for one row?',
            options: [
              'B has to scan the whole table because * disables the primary key index',
              'The payload was TOASTed — stored compressed in chunks in a separate table — and B must fetch and decompress those chunks, while A never touches them',
              'JSONB columns are re-parsed from text on every read',
            ],
            answer: 1,
            explanation:
              'Values over ~2KB are compressed and moved out-of-line into the TOAST table, leaving a pointer in the main row. A query that does not reference the wide column never follows the pointer. This is the mechanical reason SELECT * on wide tables is expensive — the index use is identical in both queries.',
          },
          {
            question:
              'You are on an incident call: the app is timing out. You have psql access to production. Which single query gives you the fastest picture of what the database is doing right now?',
            options: [
              'SELECT * FROM pg_stat_activity — one row per backend with state, wait_event, transaction age, and current query',
              'VACUUM VERBOSE on the largest table to check for bloat',
              'SHOW ALL — to review every configuration setting',
            ],
            answer: 0,
            explanation:
              'pg_stat_activity is the live view of every backend process: what it is running, whether it is active or idle in transaction, what it is waiting on (Lock vs IO vs Client), and how long its transaction has been open. Config review and vacuum are follow-ups; the incident question — "what is stuck and why" — is answered here first.',
          },
          {
            question:
              'Your Django app has CONN_MAX_AGE = 0 (the default) and p50 latency is dominated by connection setup. What is happening, and what is the complete fix at scale?',
            options: [
              'Django is reusing one global connection and serializing requests — raise the worker count',
              'Every request opens a fresh Postgres connection, forcing the postmaster to fork a new backend per request — set CONN_MAX_AGE for reuse, and add PgBouncer in transaction mode so many persistent worker connections share few real backends',
              'The default is fine; the latency must come from slow queries',
            ],
            answer: 1,
            explanation:
              'CONN_MAX_AGE = 0 means connect-and-disconnect per request — each one a fork(), authentication, and backend teardown. Persistent connections (CONN_MAX_AGE = 60 or None) fix the per-request cost, but many workers × many servers holding connections open is how you drift toward 500 backends — so the pooler handles the multiplication.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
