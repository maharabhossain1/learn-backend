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
  title: 'Replication & HA',
  description:
    'Streaming replication, sync vs async commits, replication slots, read replicas and failover — what actually happens when a Postgres primary dies at 3 AM.',
};

export default function ReplicationHaPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 15"
        title="Replication & HA"
        intro="One Postgres server is one disk failure away from total downtime. Replication gives you a second server that continuously replays every change — for read scaling, for failover, sometimes for zero data loss. But every choice here is a trade: async replicas can lose your last writes, sync replicas can freeze your primary, and a forgotten replication slot can fill a disk. This lesson is what happens when the primary dies at 3 AM — and why you already know what to do."
      />

      <ConceptBlock title="Why replicate — and the two numbers that decide everything">
        <p>
          A replica solves three distinct problems. <strong>High availability</strong>: when the
          primary&apos;s hardware dies, you promote a warm copy instead of restoring a backup for
          hours — the question changes from &quot;how fast can we restore?&quot; to &quot;how fast
          can we redirect traffic?&quot;. <strong>Read scaling</strong>: replicas accept read-only
          queries, so reports and analytics stop competing with your write path.{' '}
          <strong>Disaster recovery</strong>: a cross-region replica survives a datacenter loss.
        </p>
        <p>
          Two numbers define your requirements before any config is written. <strong>RPO</strong>{' '}
          (Recovery Point Objective): how much data you can afford to lose — RPO&nbsp;=&nbsp;0
          demands synchronous replication and slower commits. <strong>RTO</strong> (Recovery Time
          Objective): how long you can be down — RTO under a minute demands automatic failover
          (Patroni), while 5 minutes allows a human with a runbook. And one warning up front:{' '}
          <strong>replication is not a backup</strong>. A <code>DELETE</code> without a WHERE clause
          replicates to every replica in milliseconds — replication faithfully copies your mistakes.
          Backups and delayed replicas solve that problem; replication solves hardware failure.
        </p>
      </ConceptBlock>

      <ConceptBlock title="How streaming replication works: the WAL is the feed">
        <p>
          Remember the WAL from lesson 03? Every change is written to the write-ahead log before it
          touches a data page — that&apos;s how crash recovery works. Streaming replication simply{' '}
          <strong>ships that same WAL stream to another server</strong>. On the primary, a{' '}
          <code>walsender</code> process streams WAL records to each replica. On the replica, a{' '}
          <code>walreceiver</code> receives them and writes them to its own <code>pg_wal/</code>,
          and a separate <strong>startup process</strong> replays the records against the data
          files. Receiver and replayer are decoupled — WAL can arrive faster than it can be applied,
          which is where lag comes from.
        </p>
        <p>
          This is <strong>physical replication</strong>: the replica applies the exact binary
          changes and becomes a byte-for-byte copy of the whole cluster. That&apos;s why the replica
          cannot have a different schema, a subset of tables, or a different{' '}
          <strong>major version</strong> — Postgres 16 WAL only makes sense to a Postgres 16 server.
          The replica is read-only (<code>SELECT pg_is_in_recovery()</code> returns{' '}
          <code>true</code>), but it can serve queries while replaying — that&apos;s{' '}
          <em>hot standby</em>.
        </p>
        <p>The whole setup fits in a compact recipe:</p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- PRIMARY postgresql.conf
wal_level = replica          -- 'minimal' doesn't produce enough WAL
max_wal_senders = 10         -- replicas + 2 for pg_basebackup
wal_keep_size = 1024         -- MB of WAL kept for lagging replicas
hot_standby = on

-- PRIMARY: user + pg_hba.conf line
CREATE USER replicator WITH REPLICATION LOGIN PASSWORD '...';
-- host  replication  replicator  10.0.0.11/32  scram-sha-256

# REPLICA: clone the primary, -R writes the standby config for you
pg_basebackup -h 10.0.0.10 -U replicator -D /var/lib/postgresql/16/main -P -Xs -R

# -R created two things:
#   standby.signal            -> "start as a replica, not a primary"
#   postgresql.auto.conf      -> primary_conninfo = 'host=10.0.0.10 user=replicator ...
#                                                    application_name=replica1'`}</pre>
        <p>
          Start the replica and check <code>pg_stat_replication</code> on the primary — a row with{' '}
          <code>state = &apos;streaming&apos;</code> means it&apos;s live.
        </p>
      </ConceptBlock>

      <ConceptBlock title="One COMMIT, two servers — where the ACK happens is everything">
        <p>
          Trace a single COMMIT through both machines. The only difference between async and sync
          replication is <strong>which step the client&apos;s ACK is attached to</strong>:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="One COMMIT, two servers"
        leftActor="Primary"
        rightActor="Replica"
        steps={[
          {
            from: 'left',
            label: 'COMMIT arrives',
            detail:
              'The client issues COMMIT. The primary generates WAL records for the transaction.',
          },
          {
            from: 'left',
            label: 'WAL flushed locally (fsync)',
            detail:
              'ASYNC MODE: the client is ACKed right HERE — local durability is enough. Everything after this step happens in the background. If the primary dies now, the replica may never see this commit: that gap is your RPO.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'walsender ships the WAL',
            detail:
              "The walsender process streams the WAL records over the replication connection, starting from the replica's last confirmed LSN.",
          },
          {
            from: 'right',
            label: 'walreceiver writes + flushes',
            detail:
              "The walreceiver writes the WAL to the replica's own pg_wal/ and fsyncs it, then reports write_lsn and flush_lsn back to the primary. synchronous_commit = on would ACK the client after this flush.",
          },
          {
            from: 'right',
            label: 'startup process replays',
            detail:
              "A separate startup process applies the WAL to the replica's data files. Only now can a SELECT on the replica see the new row — replay_lsn is what queries actually observe.",
          },
          {
            from: 'left',
            label: 'SYNC remote_apply: ACK only now',
            detail:
              'With synchronous_commit = remote_apply, the client waited through ALL of this — network, flush, and replay — before COMMIT returned. Slowest option, but afterwards a read on the replica is guaranteed to see the write. Compare with step 2: async ACKed four steps earlier.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Replication lag — three lags, not one">
        <p>
          Lag is the gap between the primary&apos;s WAL position and the replica&apos;s, and{' '}
          <code>pg_stat_replication</code> decomposes it into three phases: <code>write_lag</code>{' '}
          (network transit until the replica writes WAL), <code>flush_lag</code> (until the replica
          fsyncs it), and <code>replay_lag</code> (until the startup process applies it to data
          files). <strong>replay_lag is the one users feel</strong> — it&apos;s how stale a query on
          the replica is.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- On the PRIMARY: one row per connected replica
SELECT application_name, state, sync_state,
       write_lag, flush_lag, replay_lag,
       pg_size_pretty(pg_wal_lsn_diff(sent_lsn, replay_lsn)) AS bytes_behind
FROM pg_stat_replication;`}</pre>
        <p>
          Measure lag in <strong>both seconds and bytes</strong>. A replica 500ms behind might be
          10&nbsp;MB or 10&nbsp;GB of WAL behind depending on write rate — and a replica 10&nbsp;GB
          behind can&apos;t catch up quickly while writes continue. Typical causes: write bursts
          (bulk loads, big VACUUMs generate WAL faster than the replica replays it), slow replica
          disks, saturated cross-region links, and long queries on the replica blocking replay.
          Spikes that recover after a known burst are fine;{' '}
          <strong>continuously growing lag</strong> on a failover candidate is your RPO
          materializing — act on it.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Synchronous vs asynchronous — the CAP theorem with a config knob">
        <p>
          Async (the default) is AP: commits never block on a replica, but a primary failure loses
          whatever the replica hadn&apos;t received. Sync is CP: every commit waits for a replica
          ACK, giving RPO&nbsp;=&nbsp;0 — but if the replica is unreachable, the primary&apos;s
          writes wait for it. <code>synchronous_commit</code> is the dial, from weakest to
          strongest: <code>off</code> (don&apos;t even wait for the local fsync — a primary crash
          can lose committed transactions; bulk loads only), <code>local</code> (local fsync only —
          effectively async replication), <code>remote_write</code> (replica wrote WAL to its OS
          buffer), <code>on</code> (replica fsynced WAL — the sync default), and{' '}
          <code>remote_apply</code> (replica <em>applied</em> it — you can read your own write from
          the replica). You can set it <code>SET LOCAL</code> per transaction: sync for payments,
          async for audit logs, on the same database.
        </p>
        <p>
          The war story every team learns once: a cluster ran{' '}
          <code>synchronous_standby_names = &apos;replica1&apos;</code> with a single sync replica.
          Replica1 was taken down for routine maintenance — and{' '}
          <strong>every COMMIT on the primary hung, indefinitely</strong>. Not an error, not a
          timeout: Postgres is doing exactly what it was told — never confirm a commit without a
          replica ACK. The whole application froze while the database was perfectly healthy. The fix
          is quorum syntax:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# Any one of the two must ACK — one replica down no longer blocks writes
synchronous_standby_names = 'ANY 1 (replica1, replica2)'

# FIRST: replica1 is the preferred sync standby; replica2 takes over if it's gone
synchronous_standby_names = 'FIRST 1 (replica1, replica2)'`}</pre>
        <p>
          Never run a single sync replica with no fallback unless a frozen primary is genuinely
          preferable to potential data loss — for most systems it isn&apos;t.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Asynchronous vs synchronous replication"
        columns={['Dimension', 'Asynchronous', 'Synchronous']}
        rows={[
          [
            'Durability on failover',
            'RPO > 0 — commits not yet shipped to the replica are lost',
            'RPO = 0 — every ACKed commit exists on at least one replica',
          ],
          [
            'Write latency',
            'Local fsync only — fastest, unaffected by replica or network',
            'Adds a network round trip + replica flush (or replay) to every COMMIT',
          ],
          [
            'Replica goes down',
            'Nothing happens on the primary; the replica catches up later',
            'Writes hang until it returns — unless ANY/FIRST quorum provides a fallback',
          ],
          [
            'Typical use',
            'Read replicas, cross-region DR (network physics forces async)',
            'Same-DC failover candidate for money-critical data; remote_apply for read-your-writes',
          ],
        ]}
      />

      <ConceptBlock title="Replication slots — a guarantee that can eat your disk">
        <p>
          Without a slot, the primary recycles old WAL based on <code>wal_keep_size</code>. If a
          replica disconnects longer than that window, the WAL it needs is gone and it must be
          rebuilt from a fresh <code>pg_basebackup</code>. A <strong>replication slot</strong> is a
          named cursor (<code>pg_create_physical_replication_slot</code>) that tracks the
          consumer&apos;s position — <code>restart_lsn</code> — and guarantees the primary{' '}
          <strong>never deletes WAL the slot hasn&apos;t consumed</strong>.
        </p>
        <p>
          Read that guarantee again, because it cuts both ways. The war story: a team decommissioned
          a replica but forgot its slot. The slot stayed behind, inactive, its{' '}
          <code>restart_lsn</code> frozen — so the primary dutifully retained every WAL segment
          since. Weeks later, <code>pg_wal/</code> had swallowed the entire 500&nbsp;GB data disk
          and Postgres crashed, unable to write WAL. A dead slot is a slow-motion outage with a
          weeks-long fuse.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Monitor: how much WAL is each slot forcing us to keep?
SELECT slot_name, active,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots
ORDER BY pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn) DESC;

-- Slot for a dead replica? Drop it; WAL frees on the next checkpoint
SELECT pg_drop_replication_slot('dead_replica_slot');

-- Seatbelt (Postgres 13+): cap what any slot can retain
max_slot_wal_keep_size = 10GB   -- overflowing slots are invalidated, disk survives`}</pre>
        <p>
          Alert when an inactive slot retains more than a few GB. Patroni manages slot lifecycle
          automatically — one of several reasons it exists.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Read replicas in practice: the stale read bug">
        <p>
          The moment you route SELECTs to a replica, you&apos;ve signed up for the most common
          replication bug in application code: <strong>read-your-own-write</strong>. The write goes
          to the primary, the very next read goes to a replica that hasn&apos;t replayed it yet, and
          the user watches their own data vanish:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="The stale read"
        leftActor="User / App"
        rightActor="Primary · Replica"
        steps={[
          {
            from: 'left',
            label: 'POST /orders',
            detail:
              'User submits the checkout form. The app routes the write to the primary, as it must.',
          },
          {
            from: 'right',
            label: 'INSERT on primary — ACK',
            detail:
              "The primary commits order id=42 and ACKs (async replication: the replica hasn't seen it yet). The app returns 201 Created.",
          },
          {
            from: 'left',
            label: 'Redirect → GET /orders/42',
            detail:
              'The app immediately redirects the user to the order confirmation page. Milliseconds have passed.',
          },
          {
            from: 'right',
            label: 'SELECT routed to replica (lag 200ms)',
            detail:
              "The read router sends the GET's query to a replica. Its replay_lsn hasn't reached the INSERT yet — the row does not exist there.",
          },
          {
            from: 'left',
            label: '404 — order not found',
            detail:
              'The user just paid and the confirmation page says the order doesn\'t exist. They retry the payment, or file a support ticket. Nothing is "broken" — every component did its job.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'The fixes',
            detail:
              "Pick one: (1) sticky-to-primary — after any write, route that user's reads to the primary for N seconds; (2) synchronous_commit = remote_apply — COMMIT doesn't return until the replica applied it; (3) LSN wait — capture pg_current_wal_lsn() after the write, and on the replica call pg_wal_replay_wait(lsn) before the SELECT.",
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Hot standby conflicts — when the replica kills your query">
        <p>
          A replica serving queries has a built-in tension: WAL replay must apply a VACUUM that
          removed dead rows on the primary, while a long-running replica query might still need
          those row versions. Postgres resolves the conflict <strong>in favor of replay</strong>:
          after waiting <code>max_standby_streaming_delay</code> (default 30s), it cancels the query
          with <code>ERROR: canceling statement due to conflict with recovery</code>. Analytics
          teams hit this constantly — their 10-minute report dies at minute five.
        </p>
        <p>
          Two levers, opposite costs. Raise <code>max_standby_streaming_delay</code> (say to 600s
          for a dedicated analytics replica): queries survive, but replay pauses and{' '}
          <strong>the replica&apos;s lag grows</strong> — fine for reporting, disqualifying for a
          failover candidate. Or set <code>hot_standby_feedback = on</code>: the replica tells the
          primary its oldest running transaction, and the primary <em>skips vacuuming</em> rows the
          replica still needs — no more cancellations, but a long replica query now{' '}
          <strong>holds back VACUUM on the primary</strong>, causing table bloat there. There is no
          free option; choose per replica based on what it&apos;s for.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Logical replication — rows, not bytes">
        <p>
          Physical replication ships raw WAL bytes and clones the whole cluster.{' '}
          <strong>Logical replication</strong> decodes the WAL into row-level INSERT/UPDATE/DELETE
          operations and applies them via a publish/subscribe model:{' '}
          <code>CREATE PUBLICATION ... FOR TABLE orders</code> on the source,{' '}
          <code>CREATE SUBSCRIPTION</code> on the destination. That unlocks what physical
          can&apos;t: <strong>per-table replication</strong> (just <code>orders</code> to the
          analytics DB), a <strong>writable subscriber</strong>, and — the killer use case —{' '}
          <strong>cross-major-version replication</strong>: run Postgres 15 and 16 side by side,
          logically replicate, and cut over with seconds of downtime instead of a{' '}
          <code>pg_upgrade</code> maintenance window. The same WAL-decoding machinery powers CDC
          tools like Debezium, streaming your changes into Kafka.
        </p>
        <p>
          The caveats bite hard if unknown: <strong>DDL does not replicate</strong> (apply schema
          changes on the subscriber first, then the publisher, or the subscription breaks), and{' '}
          <strong>sequences don&apos;t replicate</strong> (fail over to a logical replica and your
          SERIAL ids restart behind reality). For HA, physical replication remains the tool.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Failover: promotion, split-brain, and why Patroni exists">
        <p>
          When the primary is confirmed dead, promotion is one command on the replica:{' '}
          <code>SELECT pg_promote();</code> (or <code>pg_ctl promote</code>). The{' '}
          <code>standby.signal</code> file is removed, the timeline number increments, and the
          replica becomes a writable primary. Then the human work: repoint DNS/load balancer,
          repoint the other replicas&apos; <code>primary_conninfo</code>, and — critically — the old
          primary <strong>cannot simply rejoin</strong>: its WAL has diverged, so it needs{' '}
          <code>pg_rewind</code> or a full <code>pg_basebackup</code> to come back as a replica.
          Manual failover under pressure takes 15–60 minutes. That&apos;s your RTO with a runbook.
        </p>
        <p>
          The danger of automating it naively is <strong>split-brain</strong>: a network partition
          makes the replica think the primary is dead, it promotes itself, and now{' '}
          <em>two primaries accept writes independently</em>. When the network heals, their WALs
          have diverged and there is no automatic merge — data loss is certain.{' '}
          <strong>Patroni</strong> solves this with consensus: a daemon on every node uses{' '}
          <strong>etcd</strong> (a distributed consensus store) as the single source of truth for
          &quot;who is primary&quot;. The primary must continuously renew a{' '}
          <strong>leader lease</strong>; only the lease holder may accept writes. If the old primary
          loses contact with etcd, its lease expires and Patroni{' '}
          <strong>stops its own Postgres</strong> — self-fencing (software STONITH) — while exactly
          one replica wins the atomic etcd election and gets promoted. Total RTO: ~30–45 seconds, no
          human involved, and <code>maximum_lag_on_failover</code> refuses to promote a replica
          that&apos;s too far behind.
        </p>
        <p>
          The last piece is the application: put <strong>PgBouncer</strong> (or HAProxy checking
          Patroni&apos;s <code>/primary</code> health endpoint) in front of the cluster. Apps
          connect to one stable address; after failover the pooler detects the dead server and
          redirects new connections to the new primary. Client code still needs retry-on-connection-
          error — the failover window is short, not zero.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Replication ships the WAL: walsender on the primary → walreceiver writes it on the replica → startup process replays it. Physical replication is a byte-for-byte cluster copy — same major version required. It is NOT a backup: bad writes replicate too.',
          'Async vs sync is where the COMMIT ACK sits: async ACKs after the local fsync (fast, RPO > 0); sync waits for the replica (remote_write < on < remote_apply). A single sync replica with no ANY/FIRST fallback means a dead replica freezes all writes.',
          'Lag has three phases in pg_stat_replication — write_lag, flush_lag, replay_lag — and replay_lag is what queries on the replica see. Track bytes behind, not just seconds.',
          "Replication slots guarantee WAL retention — which means a dead consumer's slot retains WAL forever and fills the disk. Monitor restart_lsn distance and set max_slot_wal_keep_size.",
          "Routing reads to replicas buys the stale-read bug: a user's own write can be invisible on the next GET. Fix with sticky-to-primary after writes, remote_apply, or an LSN wait on the replica.",
          'Failover is pg_promote plus everything around it: fencing against split-brain (Patroni + etcd leader lease), lag-aware candidate selection, and a connection layer (PgBouncer/HAProxy) so apps follow the new primary.',
        ]}
      />

      <PracticeLab
        title="Replication & failover"
        intro="You can run a real two-node replication pair on your laptop with Docker. All exercises build on the same pair — do them in order."
        exercises={[
          {
            prompt:
              'Spin up a primary + replica pair with Docker and verify streaming replication is live: pg_stat_replication on the primary shows state = streaming, and a row inserted on the primary appears on the replica.',
            setup:
              'docker network create pgnet\n\ndocker run -d --name pg-primary --network pgnet -e POSTGRES_PASSWORD=x \\\n  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16 \\\n  -c wal_level=replica -c max_wal_senders=10 -c hot_standby=on',
            hint: 'pg_basebackup -R does the replica config for you. Run it in a throwaway container against pg-primary, then start postgres on the copied data directory.',
            solution:
              "# create replication user on the primary\ndocker exec pg-primary psql -U postgres -c \\\n  \"CREATE USER replicator WITH REPLICATION LOGIN PASSWORD 'rep';\"\ndocker exec pg-primary bash -c \\\n  \"echo 'host replication replicator all trust' >> /var/lib/postgresql/data/pg_hba.conf\"\ndocker exec pg-primary psql -U postgres -c 'SELECT pg_reload_conf();'\n\n# clone into a replica and start it\ndocker run -d --name pg-replica --network pgnet -e POSTGRES_PASSWORD=x postgres:16 \\\n  bash -c 'until pg_basebackup -h pg-primary -U replicator -D /var/lib/postgresql/data -R -Xs; \\\n           do sleep 1; done && chown -R postgres:postgres /var/lib/postgresql/data \\\n           && chmod 700 /var/lib/postgresql/data && su postgres -c \"postgres\"'\n\n# verify\ndocker exec pg-primary psql -U postgres -c \\\n  'SELECT application_name, state, sync_state FROM pg_stat_replication;'\ndocker exec pg-primary psql -U postgres -c \\\n  'CREATE TABLE t (id int); INSERT INTO t VALUES (1);'\ndocker exec pg-replica psql -U postgres -c 'SELECT * FROM t;'          -- row is there\ndocker exec pg-replica psql -U postgres -c 'SELECT pg_is_in_recovery();' -- t",
            explanation:
              'pg_basebackup uses the replication protocol to take a consistent snapshot; -R writes standby.signal and primary_conninfo so the clone boots straight into standby mode. state = streaming in pg_stat_replication is the health signal that matters — startup/catchup means it is still applying the base backup.',
          },
          {
            prompt:
              'Query pg_stat_replication on the primary and interpret all three lag columns. Generate a write burst (INSERT a few million rows) and watch which lag grows first.',
            hint: 'write_lag = network, flush_lag = replica fsync, replay_lag = the startup process applying. Run the monitoring query in a loop with \\watch 1 during the burst.',
            solution:
              "docker exec -it pg-primary psql -U postgres\n\nSELECT write_lag, flush_lag, replay_lag,\n       pg_size_pretty(pg_wal_lsn_diff(sent_lsn, replay_lsn)) AS bytes_behind\nFROM pg_stat_replication;\n\\watch 1\n\n-- in a second terminal, the burst:\ndocker exec pg-primary psql -U postgres -c \\\n  'CREATE TABLE burst AS SELECT g, md5(g::text) FROM generate_series(1, 3000000) g;'",
            explanation:
              'On a local Docker network write_lag and flush_lag stay near zero — there is no real network or slow disk. replay_lag and bytes_behind climb during the burst because a single startup process replays WAL slower than a bulk write generates it, then drain back to zero. That recover-after-burst shape is healthy; continuous growth is not.',
          },
          {
            prompt:
              'Create a physical replication slot, leave it unconsumed, and watch pg_wal grow — the dead-slot disk-fill in miniature. Then drop the slot and verify WAL is released.',
            hint: 'A slot nobody connects to never advances its restart_lsn. Generate WAL with more inserts, and measure with pg_ls_waldir() before and after.',
            solution:
              "-- on the primary\nSELECT pg_create_physical_replication_slot('ghost_slot');\n\nSELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();   -- baseline\n\n-- generate WAL (repeat a few times)\nINSERT INTO burst SELECT g, md5(g::text) FROM generate_series(1, 1000000) g;\nCHECKPOINT;\n\nSELECT slot_name, active,\n       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained\nFROM pg_replication_slots;                                -- retained keeps growing\nSELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();     -- pg_wal grew too\n\nSELECT pg_drop_replication_slot('ghost_slot');\nCHECKPOINT;\nSELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();     -- shrinks back",
            explanation:
              'The slot pins restart_lsn, so checkpoints cannot recycle WAL segments past it — exactly the mechanism that fills a production disk over weeks when a decommissioned replica leaves its slot behind. Dropping the slot lets the next checkpoint reclaim the segments. In production, alert on inactive slots and set max_slot_wal_keep_size as a hard cap.',
          },
          {
            prompt:
              'Reproduce the stale read. Add artificial lag by pausing replay on the replica, insert on the primary, and read from the replica — your write is invisible. Then resume replay and read again.',
            hint: 'SELECT pg_wal_replay_pause(); on the replica simulates 200ms (or 200s) of replay lag perfectly — WAL still arrives, it just is not applied.',
            solution:
              "-- REPLICA: freeze the startup process\nSELECT pg_wal_replay_pause();\n\n-- PRIMARY: the user's POST /orders\nINSERT INTO t VALUES (42);   -- commits fine, client is ACKed (async)\n\n-- REPLICA: the user's GET /orders/42\nSELECT * FROM t WHERE id = 42;   -- 0 rows. The 404.\n\n-- REPLICA: lag 'catches up'\nSELECT pg_wal_replay_resume();\nSELECT * FROM t WHERE id = 42;   -- 1 row",
            explanation:
              'The write was durable and ACKed on the primary the whole time — the replica just had not replayed it, which is all replication lag is. Every fix targets this gap: sticky reads to the primary after a write, synchronous_commit = remote_apply so COMMIT waits for replay, or capturing pg_current_wal_lsn() after the write and calling pg_wal_replay_wait(lsn) on the replica first.',
          },
          {
            prompt:
              'Fail over: stop the primary, promote the replica with pg_promote(), verify it now accepts writes, and observe the timeline change that marks the promotion.',
            hint: 'pg_is_in_recovery() should flip from t to f. The timeline id is in pg_control_checkpoint().',
            solution:
              "docker stop pg-primary        # the 3 AM event\n\ndocker exec pg-replica psql -U postgres -c \\\n  \"SELECT timeline_id FROM pg_control_checkpoint();\"   -- 1\ndocker exec pg-replica psql -U postgres -c 'SELECT pg_promote();'   -- t\ndocker exec pg-replica psql -U postgres -c 'SELECT pg_is_in_recovery();' -- f: primary now\ndocker exec pg-replica psql -U postgres -c 'INSERT INTO t VALUES (99);' -- writes work\ndocker exec pg-replica psql -U postgres -c \\\n  \"SELECT timeline_id FROM pg_control_checkpoint();\"   -- 2: new timeline",
            explanation:
              "Promotion removes standby.signal, ends recovery, and increments the timeline — Postgres's marker that history forked here. That fork is why the old primary cannot just reconnect as a replica: any WAL it wrote past the fork point diverges from timeline 2, so it needs pg_rewind or a fresh pg_basebackup. In production, Patroni runs this whole sequence — plus fencing the old primary first — in ~30 seconds.",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A user saves a new address, is redirected to their profile page, and reports the address has vanished. Refreshing a few seconds later shows it. Writes go to the primary; reads are load-balanced across async replicas. What happened?',
            options: [
              'The INSERT was rolled back by a deadlock and retried later',
              'The profile read hit a replica whose replay_lsn had not yet reached the INSERT — a read-your-own-write stale read; fix with sticky-to-primary reads after a write, remote_apply, or an LSN wait',
              'The browser cached the old profile page',
            ],
            answer: 1,
            explanation:
              "The classic replica bug: the write committed on the primary, but the next read landed on a replica a few hundred milliseconds behind. Nothing failed — async replication is doing exactly what it promises. All three fixes close the same gap: route that user's reads to the primary briefly, make COMMIT wait for replay (remote_apply), or make the replica wait for the write's LSN before answering.",
          },
          {
            question:
              'Disk usage on the primary climbs for weeks even though data size is flat, and pg_wal/ is 400 GB. All replicas were "turned off" last month when the team moved read traffic elsewhere. What is the likely cause and the fix?',
            options: [
              'Autovacuum is disabled, so dead tuples are accumulating — run VACUUM FULL',
              'WAL archiving is duplicating segments — disable archive_mode',
              'The decommissioned replicas left inactive replication slots pinning restart_lsn, so WAL past those slots can never be recycled — drop the dead slots and set max_slot_wal_keep_size as a guard',
            ],
            answer: 2,
            explanation:
              'A replication slot is a promise: never delete WAL the consumer has not confirmed. Turning off the replica does not remove its slot, so the promise holds forever and pg_wal grows until the disk fills and Postgres crashes. pg_replication_slots shows the culprits (inactive, huge retained WAL); pg_drop_replication_slot frees the WAL at the next checkpoint. max_slot_wal_keep_size caps the damage in future.',
          },
          {
            question:
              "During routine maintenance, an engineer shuts down the only replica of a cluster configured with synchronous_standby_names = 'replica1'. Immediately, every write on the (healthy) primary hangs with no error. Why, and what config prevents this?",
            options: [
              "The primary is waiting for a replica ACK that will never come — sync replication refuses to confirm commits without it; use synchronous_standby_names = 'ANY 1 (replica1, replica2)' so one replica down does not block writes",
              'The shutdown took a global lock that replicated to the primary',
              'PgBouncer paused the pool during maintenance and must be resumed',
            ],
            answer: 0,
            explanation:
              'This is synchronous replication working as designed: RPO = 0 means no commit is confirmed until a sync standby has it, and with the sole listed standby gone, commits wait indefinitely. It is the CAP trade-off made concrete — you chose consistency over availability. Quorum syntax (ANY 1 of two replicas, or FIRST with a fallback) keeps RPO = 0 while surviving a single replica outage.',
          },
          {
            question:
              'Analysts complain their 10-minute queries on the reporting replica keep dying with "canceling statement due to conflict with recovery". What is the mechanism, and which fix is appropriate for this replica?',
            options: [
              'The replica is out of memory; increase work_mem',
              'WAL replay needs to apply VACUUM cleanup that would remove row versions the query is still reading; after max_standby_streaming_delay (30s) the query is killed — raise that delay on this analytics replica (accepting more lag), rather than hot_standby_feedback which would bloat the primary',
              'The primary is dropping idle connections; raise tcp_keepalives',
            ],
            answer: 1,
            explanation:
              'Hot standby resolves the replay-vs-query conflict in favor of replay. For a dedicated analytics replica that nobody fails over to, a high max_standby_streaming_delay (e.g. 600s) is the right trade: replay waits, lag grows, queries live. hot_standby_feedback = on would also stop the cancellations, but by holding back VACUUM on the primary for the length of every analyst query — table bloat where it hurts most.',
          },
          {
            question:
              'A network partition isolates the primary from its replica and monitoring. An automated script on the replica promotes it; meanwhile the old primary, unreachable but alive, keeps accepting writes from clients on its side of the partition. What does Patroni do differently to prevent this?',
            options: [
              'Patroni replicates synchronously, so the partition would block all writes anyway',
              'Patroni requires the primary to hold a leader lease in etcd, renewed continuously; a primary that cannot reach etcd loses the lease and stops its own Postgres (self-fencing) before any replica is promoted — the atomic etcd election guarantees at most one leader',
              'Patroni uses a longer failover timeout so partitions heal first',
            ],
            answer: 1,
            explanation:
              'The scenario described is split-brain: two primaries whose WALs diverge with no way to merge — guaranteed data loss. Naive promotion scripts cannot solve it because both sides believe they are right. Patroni externalizes the decision to a consensus store: only the etcd lease holder may take writes, the lease expires when unreachable, and fencing (software STONITH) shuts the old primary down first. Promotion happens only after the old leader is provably out.',
          },
          {
            question:
              'You need to upgrade a busy cluster from Postgres 15 to 16 with near-zero downtime. Streaming replication to a Postgres 16 standby will not work. Why, and what is the standard approach?',
            options: [
              'Physical replication ships raw WAL bytes that are only valid for the same major version — use logical replication instead: publish on 15, subscribe from a parallel 16 cluster, then cut the application over once it is caught up',
              'It works fine — physical replicas can run any newer version',
              'Use pg_dump and restore during a short maintenance window; there is no online option',
            ],
            answer: 0,
            explanation:
              'Physical replication is a byte-for-byte copy — the internal page and WAL formats differ across major versions, so primary and standby must match. Logical replication decodes WAL into row-level operations, which any version (or even another system, via CDC tools like Debezium) can apply. Mind its caveats during the migration: DDL and sequences do not replicate, so freeze schema changes and fix sequence values before cutover.',
          },
          {
            question:
              'After a clean automatic failover (30 seconds), your application stays down for 10 more minutes. The new primary is healthy and accepting connections. What is the most common cause?',
            options: [
              'The new primary starts in read-only mode until a superuser unlocks it',
              "The application layer never followed the failover: pooled connections still point at the dead primary, DNS is cached with a long TTL, or the code has no reconnect logic — fix with PgBouncer/HAProxy health-checking Patroni's /primary endpoint, short DNS TTLs, and retry-on-connection-error",
              'Replication slots must be recreated before clients can connect',
            ],
            answer: 1,
            explanation:
              'The database failing over is half the problem; connections have to follow. Stale pooled connections, hardcoded IPs, 5-minute DNS TTLs, and open-once connection code all keep the app talking to a corpse. A pooler in front that health-checks who is primary gives applications one stable endpoint, and client-side retry with backoff covers the 30-second window itself.',
          },
          {
            question:
              'You run a cross-region async DR replica. During a regional failover you promote it and discover the last ~8 seconds of committed orders are missing. Management asks how to guarantee this never happens. What is the honest answer?',
            options: [
              'Increase wal_keep_size so more WAL is retained on the primary',
              'Enable hot_standby_feedback on the DR replica',
              'That loss is the RPO of asynchronous replication; RPO = 0 across regions would require synchronous commits over a 100ms+ WAN link, adding that latency to every write — the realistic design is a synchronous replica in-region for RPO = 0 on local failures, and accepting a small, documented RPO for whole-region loss',
            ],
            answer: 2,
            explanation:
              'Async means the primary ACKs before the replica has the data — commits in flight when the region died are gone, and no retention setting recovers WAL from a destroyed primary. Making the cross-region replica synchronous would put the WAN round trip inside every COMMIT, which is why cross-region replication is virtually always async. The standard pattern is 1 sync (same DC, RPO = 0) + 1 async (remote, DR), with the regional RPO stated in the SLA.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
