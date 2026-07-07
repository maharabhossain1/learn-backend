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
  title: 'Capstone 08 — Replication & Durability',
  description:
    'Add a streaming replica to Maktabah, reproduce and fix the stale-read bug with read-your-writes routing, write the durability memo, and prove one real restore.',
};

export default function ReplicationAndDurabilityPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 08"
        title="Replication & Durability"
        intro="Two things happened this week. First: a competitor lost four days of user data in a botched migration, it made the rounds on tech Twitter, and our board meeting produced two questions I could not answer — 'can we lose data?' and 'can we survive the database dying?'. Second, the engineering reality: we're closing in on 50k DAU, the Redis hit ratio from milestone 06 is still excellent, but the reads that miss the cache — book details, review lists, progress queries — are saturating the primary at evening peak. CPU pegs at 90% for two hours a night. One ticket answers both: a streaming replica takes the read load AND is the first half of the availability story. But the moment reads leave the primary, you inherit replication lag — so this milestone you will also build the bug that comes with the architecture, on purpose, and fix it properly."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>User story:</strong> as the business, we need Maktabah to survive the loss of the
          primary database with bounded data loss, and we need evening-peak reads served without
          saturating the primary — without users ever seeing their own writes disappear.
        </p>
        <p>
          <strong>Acceptance criteria:</strong>
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            A streaming replica runs in docker-compose alongside the primary, fed through a{' '}
            <strong>replication slot</strong>, cloned with <code>pg_basebackup -R</code>.
          </li>
          <li>
            Django <code>DATABASES</code> gains a <code>&apos;replica&apos;</code> alias and a
            database router sends read-only queries to it; writes and migrations stay on{' '}
            <code>&apos;default&apos;</code>.
          </li>
          <li>
            The stale-read bug is <strong>reproduced deterministically</strong>:{' '}
            <code>POST /api/reviews/</code> followed by an immediate{' '}
            <code>GET /api/books/{'{id}'}/reviews/</code> that does not contain the new review.
          </li>
          <li>
            Fixed with <strong>read-your-writes routing</strong>: the writing user&apos;s reads
            stick to the primary for N seconds after any write. Other users may lag; the author may
            not.
          </li>
          <li>
            Lag monitoring queries saved as a runbook (<code>pg_stat_replication</code> lag columns
            + slot retention check) with alert thresholds.
          </li>
          <li>
            A one-page <strong>durability decision memo</strong>: <code>synchronous_commit</code>{' '}
            per workload, argued from RPO — reviews and votes vs <code>reading_events</code>.
          </li>
          <li>
            Nightly <code>pg_basebackup</code> + WAL archiving, and{' '}
            <strong>one proven restore</strong> into a third container. A backup you haven&apos;t
            restored is a hope, not a backup.
          </li>
        </ul>
        <p>
          <strong>Constraints:</strong> budgets from milestone 04 still stand (list endpoints p95
          &lt; 50 ms at seed volume). The fix for stale reads must not tax every write on the site —
          sync replication for all traffic is explicitly out of budget. Review question I will ask:
          &quot;what are our RPO and RTO numbers <em>after</em> this ticket, in seconds and
          minutes?&quot; Have them ready.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The replication pair in docker-compose">
        <p>
          The mechanics — WAL as the feed, sender/receiver processes, slots — are{' '}
          <Link href="/learn/databases/replication-ha" className="text-primary underline">
            lesson 15 — Replication &amp; HA
          </Link>
          ; this ticket is the applied version. Three moving parts. The <strong>primary</strong>{' '}
          needs <code>wal_level = replica</code> (the PG16 default, but pin it explicitly in the
          compose command), a <code>REPLICATION</code>-privileged role, a <code>pg_hba.conf</code>{' '}
          line allowing that role to connect for replication, and a{' '}
          <strong>physical replication slot</strong> so it never recycles WAL the replica
          hasn&apos;t consumed. The <strong>replica</strong> is not created by SQL — it&apos;s a
          byte-level clone: <code>pg_basebackup -R</code> copies the primary&apos;s data directory
          and the <code>-R</code> flag writes <code>standby.signal</code> plus{' '}
          <code>primary_conninfo</code> so the clone boots as a standby and starts streaming. In
          compose, that means the replica container&apos;s entrypoint runs{' '}
          <code>pg_basebackup</code> once, only when its volume is empty. The third part is the
          danger you sign up for: a slot makes the primary <strong>retain WAL forever</strong> if
          the replica dies and nobody notices — which is why the runbook exercise includes a
          slot-retention query, not just lag.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The router — and why you'll break it on purpose">
        <p>
          The Django side is small: a <code>&apos;replica&apos;</code> entry in{' '}
          <code>DATABASES</code> and a router whose <code>db_for_read</code> returns{' '}
          <code>&apos;replica&apos;</code>, <code>db_for_write</code> returns{' '}
          <code>&apos;default&apos;</code>, and <code>allow_migrate</code> pins migrations to the
          primary (replicas are read-only; a migration routed there is a confusing crash). The trap
          is what the router silently changes: yesterday, <code>POST /api/reviews/</code> then{' '}
          <code>GET /api/books/42/reviews/</code> read from the same database and always agreed.
          Today the GET goes to a replica that may be 80 ms — or under peak load, 8 seconds —
          behind. The user posts a review, the page refreshes, their review is gone. Support ticket:
          &quot;the site ate my review.&quot;
        </p>
        <p>
          On your laptop with zero load, the replica replays in single-digit milliseconds and
          you&apos;ll never catch the bug by clicking around. So make it deterministic:{' '}
          <code>recovery_min_apply_delay = &apos;5s&apos;</code> on the replica forces every
          transaction to wait five seconds before replay. It exists for delayed standbys
          (oops-protection against replicating a bad <code>DELETE</code> instantly), but it&apos;s
          also the perfect lag simulator. Reproduce the bug, write a failing test against it,{' '}
          <em>then</em> fix it. A fix you can&apos;t demonstrate failing first is a fix you
          can&apos;t trust.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Read-your-writes: three fixes, one winner for Maktabah">
        <p>
          Lesson 15 gives you three ways to guarantee a user sees their own write. Ranked for{' '}
          <em>this</em> app:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Fixing the stale read — who pays, and how much?"
        columns={['Question', 'Sticky-to-primary (chosen)', 'remote_apply · LSN-wait']}
        rows={[
          [
            'Who pays the cost?',
            'Only the writing user — their reads hit the primary for N seconds after a write',
            'remote_apply: every writer on the site waits for the replica on every COMMIT · LSN-wait: every post-write read polls the replica',
          ],
          [
            'Write latency impact',
            'Zero — writes are unchanged, async replication throughout',
            'remote_apply: +1 network round trip + replay time on all writes · LSN-wait: writes unchanged, reads block',
          ],
          [
            'What happens when the replica stalls?',
            'Nothing — the pinned user reads the primary anyway',
            'remote_apply: COMMITs hang site-wide · LSN-wait: reads hang or need a timeout-fallback path',
          ],
          [
            'Implementation cost',
            'One middleware + a session timestamp + 4 lines in the router',
            'remote_apply: config only, but a synchronous availability coupling · LSN-wait: track LSN per write, wait on replica per read — the most code',
          ],
          [
            'Guarantee strength',
            'Heuristic — N seconds must exceed worst observed lag (monitor it!)',
            'Exact — both provably wait for the write to be visible',
          ],
        ]}
      />

      <ConceptBlock title="Why sticky wins here">
        <p>
          Maktabah is ~95% reads, and the consistency requirement is narrow: <em>the author</em>{' '}
          must see their own review; nobody is harmed if another reader sees it two seconds later.{' '}
          <code>synchronous_commit = remote_apply</code> buys a global guarantee we don&apos;t need
          and charges it to every write — and couples primary availability to the replica, so a
          replica reboot freezes all writes on the site. LSN-wait (capture{' '}
          <code>pg_current_wal_lsn()</code> after the write, have reads wait until the
          replica&apos;s replay LSN passes it) is the precise middle option, but it&apos;s the most
          code and it turns replica lag into user-facing read latency. Sticky-to-primary is the
          standard answer for a web app: after any write, set a session timestamp; for the next N
          seconds route that session&apos;s reads to the primary. Cost lands only on recent writers
          — a tiny fraction of traffic in a 95%-read app — so the replica still absorbs the
          peak-hour read load this ticket exists to offload. The honest weakness: N is a guess. Pick
          N by measuring (10s covers a p99 replay lag of ~2s with margin), and alert when lag
          approaches it — that alert, not the guarantee, is what keeps the heuristic honest.
        </p>
        <p>
          One more thing from lesson 15 you&apos;ll need for the runbook:{' '}
          <strong>lag is three numbers, not one</strong>. <code>write_lag</code> (WAL reached the
          replica&apos;s memory), <code>flush_lag</code> (on the replica&apos;s disk — the
          durability number), and <code>replay_lag</code> (applied and <em>visible to queries</em>).
          Users feel <code>replay_lag</code> and only <code>replay_lag</code> — a replica can have
          received and flushed everything and still serve stale reads because replay is stuck behind
          a long query&apos;s conflict. Alert on replay.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The durability memo: one dial, per workload">
        <p>
          Board question one — &quot;can we lose data?&quot; — is answered by{' '}
          <code>synchronous_commit</code>, the dial from{' '}
          <Link href="/learn/databases/wal-durability" className="text-primary underline">
            lesson 03 — WAL &amp; Durability
          </Link>
          . The memo&apos;s insight is that it&apos;s settable <strong>per transaction</strong>, so
          different workloads get different answers, argued from RPO (how much data can we afford to
          lose). <strong>reviews / review_votes / bookmarks:</strong>{' '}
          <code>synchronous_commit = on</code> (default). A user spent ten minutes writing a review;
          if we say &quot;saved&quot; and a crash eats it, that&apos;s the support ticket — and the
          board headline — this memo exists to prevent. <strong>reading_events:</strong>{' '}
          <code>synchronous_commit = off</code> for that endpoint&apos;s transactions. It&apos;s
          telemetry-shaped: 5M rows and growing, written on every page turn, feeding progress bars
          and the leaderboard. A crash loses at most ~600 ms of <em>acknowledged</em> commits (3×{' '}
          <code>wal_writer_delay</code>) — a few seconds of reading history nobody can even notice,
          and the client retries anyway (your idempotency work from milestone 03 makes the retry
          safe). In exchange, the hottest write path stops waiting for <code>fsync</code> on every
          page turn. Critically — as lesson 03 hammers — <code>off</code> is <em>not</em>{' '}
          <code>fsync = off</code>: the database can never corrupt, it can only lose the tail. In
          Django: <code>cursor.execute(&quot;SET LOCAL synchronous_commit = off&quot;)</code> inside
          the reading-events transaction. RPO summary for the memo: reviews ≈ 0 on a crash;
          reading_events ≤ 1 s on a crash; everything ≈ current replication lag if the
          primary&apos;s disk is destroyed and we promote the replica.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Backups you've proven, and a taste of failover">
        <p>
          The replica is not a backup — it faithfully replicates your mistakes, including{' '}
          <code>DELETE FROM reviews</code>, within milliseconds. Backups are the second, independent
          leg: nightly <code>pg_basebackup</code> plus continuous WAL archiving (
          <code>archive_mode = on</code>, an <code>archive_command</code> that copies each 16 MB
          segment to a mounted archive volume). Base + archived WAL gives you{' '}
          <strong>point-in-time recovery</strong>: restore last night&apos;s base, replay WAL to any
          moment — including 09:41, one minute before the bad delete at 09:42. And the drill is the
          deliverable: restore into a <em>third</em> container, run row-count checks, and record how
          long it took — that&apos;s your measured RTO, not a guess. Teams that skip the drill find
          out during the incident that <code>archive_command</code> had been failing silently for
          three months.
        </p>
        <p>
          Board question two — &quot;can we survive the primary dying?&quot; — gets a taste here and
          full treatment in real infra: <code>SELECT pg_promote()</code> on the replica ends
          recovery, opens it for writes, and starts a <strong>new timeline</strong>. The old
          primary, if it comes back, is now a divergent database — it cannot rejoin as a standby
          without <code>pg_rewind</code> or a fresh clone, and if the app can still reach it you
          have <strong>split-brain</strong>: two primaries accepting writes that can never be
          merged. That&apos;s why production failover is never a human running{' '}
          <code>pg_promote</code> on instinct — it&apos;s Patroni (consensus-based leader election,
          fencing the old primary) as lesson 15 explains. For Maktabah at this stage, a documented
          manual promotion runbook is honest and sufficient; know what you&apos;d automate next.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'A replica solves two problems at once — read offload and a warm standby — and creates one: replication lag, which turns read-after-write into a bug class.',
          'Reproduce the stale read deterministically (recovery_min_apply_delay) before fixing it. A fix you never saw fail is a fix you cannot trust.',
          'Read-your-writes for a 95%-read app: sticky-to-primary after a write. It costs only the writing user, keeps writes async, and degrades gracefully — sync replication charges everyone for a guarantee only the author needs.',
          'Lag is three numbers; users feel replay_lag. Slots guarantee the replica never misses WAL — and guarantee a dead replica fills the primary’s disk. Monitor both.',
          'Durability is per-workload: synchronous_commit = on for reviews/votes (a lost review is a support ticket), off for reading_events (≤1s of telemetry, safely retried). off can lose the tail; it can never corrupt.',
          'The replica replicates your mistakes; only base backup + WAL archiving undoes them (PITR). And a backup you haven’t restored is a hope, not a backup — the drill, with its measured RTO, is the deliverable.',
        ]}
      />

      <PracticeLab
        title="The work"
        intro="Do these in order against your Maktabah repo — each builds on the last. Attempt each before opening the solution; the stale-read reproduction (exercise 3) is the heart of the ticket."
        exercises={[
          {
            prompt:
              'Add a streaming replica to docker-compose: primary configured for replication with a physical replication slot named maktabah_replica_1, replica cloned via pg_basebackup -R on first boot. Prove it works: INSERT a row on the primary, SELECT it on the replica, and try an INSERT on the replica to confirm it is read-only.',
            setup:
              '# current docker-compose.yml (relevant service)\nservices:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_USER: maktabah\n      POSTGRES_PASSWORD: maktabah\n      POSTGRES_DB: maktabah\n    volumes:\n      - pgdata:/var/lib/postgresql/data',
            hint: 'The primary needs an init script (docker-entrypoint-initdb.d) creating a REPLICATION role, the slot, and a pg_hba rule. The replica needs a custom entrypoint that runs pg_basebackup only when its data volume is empty, then execs postgres.',
            solution:
              "# docker-compose.yml (db services)\nservices:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_USER: maktabah\n      POSTGRES_PASSWORD: maktabah\n      POSTGRES_DB: maktabah\n    command:\n      - postgres\n      - '-c' \n      - wal_level=replica\n      - '-c'\n      - max_wal_senders=10\n      - '-c'\n      - max_replication_slots=10\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n      - ./db/init-replication.sh:/docker-entrypoint-initdb.d/90-replication.sh\n\n  db-replica:\n    image: postgres:16\n    user: postgres\n    environment:\n      PGPASSWORD: replicator_pw\n    entrypoint: ['/bin/bash', '/replica-entrypoint.sh']\n    volumes:\n      - pgreplica:/var/lib/postgresql/data\n      - ./db/replica-entrypoint.sh:/replica-entrypoint.sh\n    depends_on:\n      - db\n\nvolumes:\n  pgdata:\n  pgreplica:\n\n# db/init-replication.sh (runs once on the PRIMARY's first init)\n#!/bin/bash\nset -e\npsql -v ON_ERROR_STOP=1 -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\" <<'SQL'\nCREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'replicator_pw';\nSELECT pg_create_physical_replication_slot('maktabah_replica_1');\nSQL\necho 'host replication replicator all scram-sha-256' >> \"$PGDATA/pg_hba.conf\"\n\n# db/replica-entrypoint.sh\n#!/bin/bash\nset -e\nexport PGDATA=/var/lib/postgresql/data\nif [ ! -s \"$PGDATA/PG_VERSION\" ]; then\n  until pg_isready -h db -U maktabah; do sleep 1; done\n  pg_basebackup -h db -U replicator -D \"$PGDATA\" \\\n    -R -X stream --slot=maktabah_replica_1 --progress\n  chmod 700 \"$PGDATA\"\nfi\nexec postgres\n\n# Prove it:\ndocker compose up -d db db-replica\ndocker compose exec db psql -U maktabah -c \\\n  \"INSERT INTO books (title, slug, author_name, category, language) \\\n   VALUES ('Repl Test', 'repl-test', 'Ops', 'test', 'en');\"\ndocker compose exec db-replica psql -U maktabah -c \\\n  \"SELECT title FROM books WHERE slug = 'repl-test';\"   -- row is there\ndocker compose exec db-replica psql -U maktabah -c \\\n  \"INSERT INTO books (title) VALUES ('nope');\"\n-- ERROR: cannot execute INSERT in a read-only transaction",
            explanation:
              'pg_basebackup -R is doing the heavy lifting: it byte-clones the data directory and writes standby.signal plus primary_conninfo (into postgresql.auto.conf), so the clone boots straight into standby mode and starts streaming from the slot. The entrypoint guard (only clone when PG_VERSION is absent) makes the replica survive container restarts without re-cloning. Interviewer probes: why a slot instead of wal_keep_size (the slot is exact — the primary keeps precisely what this replica still needs, no guessing), and what the read-only error tells you (recovery mode rejects all writes — which is exactly why a mis-routed migration crashes loudly rather than corrupting anything).',
          },
          {
            prompt:
              "Wire the replica into Django: add the 'replica' alias to DATABASES and write a database router that sends reads to the replica, writes to the primary, and keeps migrations on the primary only. Then confirm with the docker compose logs that GET /api/books/ hits db-replica.",
            hint: 'Four router methods matter: db_for_read, db_for_write, allow_relation, allow_migrate. Forgetting allow_migrate is the classic mistake — migrate will try to run against the read-only replica.',
            solution:
              "# config/settings.py\nDATABASES = {\n    'default': {\n        'ENGINE': 'django.db.backends.postgresql',\n        'NAME': 'maktabah',\n        'USER': 'maktabah',\n        'PASSWORD': env('DB_PASSWORD'),\n        'HOST': 'pgbouncer',   # writes still go through PgBouncer (milestone 06)\n        'PORT': 6432,\n    },\n    'replica': {\n        'ENGINE': 'django.db.backends.postgresql',\n        'NAME': 'maktabah',\n        'USER': 'maktabah',\n        'PASSWORD': env('DB_PASSWORD'),\n        'HOST': 'db-replica',\n        'PORT': 5432,\n        'TEST': {'MIRROR': 'default'},  # tests: replica is an alias of default\n    },\n}\nDATABASE_ROUTERS = ['config.routers.PrimaryReplicaRouter']\n\n# config/routers.py\nclass PrimaryReplicaRouter:\n    def db_for_read(self, model, **hints):\n        return 'replica'\n\n    def db_for_write(self, model, **hints):\n        return 'default'\n\n    def allow_relation(self, obj1, obj2, **hints):\n        return True  # same schema, same data — relations are always fine\n\n    def allow_migrate(self, db, app_label, model_name=None, **hints):\n        return db == 'default'  # never run migrations against the replica\n\n# Verify routing:\ndocker compose exec db-replica psql -U maktabah -c \\\n  \"SELECT query FROM pg_stat_activity WHERE state = 'active';\"\n# hit GET /api/books/ and watch the SELECT land on the replica",
            explanation:
              "TEST: {'MIRROR': 'default'} keeps the test suite honest — under pytest both aliases point at one test database, so router-split code paths don't need a live replica in CI. Note what this router deliberately does NOT handle yet: a transaction that reads then writes will read from the replica and write to the primary — usually fine, but any read-modify-write that must be serialized (the vote-count work from milestone 05, which uses select_for_update) must run entirely on 'default'; Django routes select_for_update reads via db_for_write hints only if you pass using('default') — being explicit there is the safe habit. The stale-read hole is exercise 3's job to expose.",
          },
          {
            prompt:
              'Reproduce the stale read deterministically. Give the replica 5 seconds of artificial replay delay, then write a script that POSTs a review and immediately GETs the book’s reviews — proving the new review is missing, then present after the delay. This failing script is your regression test for exercise 4.',
            setup:
              '# Bug report from support (beta user, evening peak):\n# \'Posted a review on "Riyad as-Salihin", page refreshed, my review\n#  was GONE. Panicked, wrote it again — got "you already reviewed\n#  this book" (UNIQUE(user_id, book_id)). So it saved... but where?\'',
            hint: 'recovery_min_apply_delay is a standby setting — ALTER SYSTEM SET it on the replica and restart that container. The received WAL is all there (flush is current); only replay waits.',
            solution:
              '# 1. Add 5s of deterministic replay delay on the replica:\ndocker compose exec db-replica psql -U maktabah -c \\\n  "ALTER SYSTEM SET recovery_min_apply_delay = \'5s\';"\ndocker compose restart db-replica\n\n# 2. scripts/stale_read_repro.sh\n#!/usr/bin/env bash\nset -euo pipefail\nAPI=http://localhost:8000/api\nBOOK_ID=42\n\nREVIEW_ID=$(curl -s -X POST "$API/reviews/" \\\n  -H "Authorization: Token $TOKEN" -H \'Content-Type: application/json\' \\\n  -d "{\\"book_id\\": $BOOK_ID, \\"rating\\": 5, \\"body\\": \\"stale-read repro\\"}" \\\n  | jq -r \'.id\')\necho "created review $REVIEW_ID"\n\nFOUND=$(curl -s "$API/books/$BOOK_ID/reviews/?sort=recent" \\\n  -H "Authorization: Token $TOKEN" \\\n  | jq "[.results[].id] | index($REVIEW_ID)")\nif [ "$FOUND" = "null" ]; then\n  echo "BUG REPRODUCED: immediate read is missing review $REVIEW_ID"\nelse\n  echo "review visible immediately (fix is working)"; exit 0\nfi\n\nsleep 6\nFOUND=$(curl -s "$API/books/$BOOK_ID/reviews/?sort=recent" \\\n  -H "Authorization: Token $TOKEN" \\\n  | jq "[.results[].id] | index($REVIEW_ID)")\n[ "$FOUND" != "null" ] && echo "visible after 6s — classic replication lag"\n\n# Output before the fix:\n#   created review 500123\n#   BUG REPRODUCED: immediate read is missing review 500123\n#   visible after 6s — classic replication lag',
            explanation:
              "recovery_min_apply_delay turns a race you might hit one request in ten thousand into one you hit every single time — which is what makes it testable. The support report's detail is the tell: the UNIQUE(user_id, book_id) violation on retry proves the write committed on the primary; only the read path is lying. Notice which lag this is: write_lag and flush_lag on this replica are near zero (WAL arrived and is on disk); replay_lag is pinned at 5s — visibility is a replay property. Real-world versions of this delay: a long-running replica query forcing apply conflicts to wait, or an I/O-saturated replica at peak. Keep this script; run it again after exercise 4 and it must print the 'fix is working' line.",
          },
          {
            prompt:
              'Fix it with sticky-to-primary read-your-writes: after any authenticated write, pin that user’s reads to the primary for 10 seconds. Implement it as a middleware + session timestamp feeding a thread-local flag the router checks. Re-run the exercise 3 script to prove the fix.',
            hint: 'The router has no access to the request — bridge with a threading.local set by middleware. Set the pin AFTER the response (the write succeeded), read it BEFORE routing. The middleware must sit after SessionMiddleware.',
            solution:
              "# config/routers.py\nimport threading\n\n_state = threading.local()\n\ndef set_read_from_primary(flag: bool) -> None:\n    _state.read_primary = flag\n\ndef reads_pinned_to_primary() -> bool:\n    return getattr(_state, 'read_primary', False)\n\nclass PrimaryReplicaRouter:\n    def db_for_read(self, model, **hints):\n        return 'default' if reads_pinned_to_primary() else 'replica'\n\n    def db_for_write(self, model, **hints):\n        return 'default'\n\n    def allow_relation(self, obj1, obj2, **hints):\n        return True\n\n    def allow_migrate(self, db, app_label, model_name=None, **hints):\n        return db == 'default'\n\n# library/middleware.py\nimport time\n\nfrom config.routers import set_read_from_primary\n\nPIN_SECONDS = 10          # > worst observed replay_lag (p99 ~2s), with margin\nPIN_SESSION_KEY = 'pin_primary_until'\nWRITE_METHODS = frozenset({'POST', 'PUT', 'PATCH', 'DELETE'})\n\nclass ReadYourWritesMiddleware:\n    def __init__(self, get_response):\n        self.get_response = get_response\n\n    def __call__(self, request):\n        pinned_until = request.session.get(PIN_SESSION_KEY, 0)\n        set_read_from_primary(\n            request.method in WRITE_METHODS or time.time() < pinned_until\n        )\n        try:\n            response = self.get_response(request)\n        finally:\n            set_read_from_primary(False)  # never leak the flag to the next request\n        if request.method in WRITE_METHODS and 200 <= response.status_code < 400:\n            request.session[PIN_SESSION_KEY] = time.time() + PIN_SECONDS\n        return response\n\n# config/settings.py\nMIDDLEWARE = [\n    # ...\n    'django.contrib.sessions.middleware.SessionMiddleware',\n    'library.middleware.ReadYourWritesMiddleware',  # after sessions!\n    # ...\n]\n\n# Prove it (replica still has the 5s delay):\n$ scripts/stale_read_repro.sh\ncreated review 500124\nreview visible immediately (fix is working)",
            explanation:
              "Three details carry the correctness. (1) Write requests themselves read from the primary — a POST handler that reads-then-writes must not mix databases mid-request. (2) The finally-reset matters because thread-locals outlive requests on reused worker threads; a leaked flag silently sends some other user's reads to the primary — invisible until the primary is saturated again and nobody knows why. (3) The pin is set only on success — a 400 didn't write anything. Known gaps a senior reviewer will probe: pure token-auth clients with no session cookie need the same timestamp in a signed cookie or a short-TTL Redis key keyed by user id; and multi-device read-your-writes (write on phone, read on laptop) needs the Redis variant since sessions are per-device. The 10s constant is a monitored guess — which is exactly why exercise 5 exists.",
          },
          {
            prompt:
              'Write the lag runbook: the queries on-call runs when the stale-read alert fires or disk usage climbs. Cover the three lag columns in pg_stat_replication, seconds-behind as seen from the replica, and the replication-slot retention check. State an alert threshold for each.',
            hint: 'Lag queries run on the PRIMARY (pg_stat_replication has one row per connected standby). The replica-side view is pg_last_xact_replay_timestamp(). Slot danger = pg_replication_slots.restart_lsn falling far behind pg_current_wal_lsn().',
            solution:
              "-- runbooks/replication-lag.sql\n\n-- 1. On the PRIMARY — the three lags, per standby\nSELECT application_name,\n       state,                -- want: 'streaming'\n       sync_state,           -- 'async' for us, by design\n       write_lag,            -- WAL sent, in standby's memory\n       flush_lag,            -- on standby's disk (durability lag)\n       replay_lag,           -- visible to queries (THE user-facing one)\n       pg_size_pretty(\n         pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)\n       ) AS bytes_behind\nFROM pg_stat_replication;\n-- ALERT: replay_lag > 5s for 2 min  -> warn (approaching the 10s pin window)\n--        replay_lag > 8s            -> page (stale reads imminent for pinned users)\n--        zero rows                  -> page (replica disconnected — slot is now retaining WAL!)\n\n-- 2. On the REPLICA — how stale am I, in seconds?\nSELECT pg_is_in_recovery() AS is_standby,\n       now() - pg_last_xact_replay_timestamp() AS seconds_behind;\n-- Note: during a write lull this grows even with zero real lag\n-- (no transactions to replay) — read it alongside query 1, not alone.\n\n-- 3. On the PRIMARY — slot retention (the disk-eater)\nSELECT slot_name,\n       active,               -- false = replica gone, WAL piling up\n       pg_size_pretty(\n         pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)\n       ) AS retained_wal\nFROM pg_replication_slots;\n-- ALERT: retained_wal > 5GB, or active = false for > 15 min -> page.\n-- Escalation: if the replica is unrecoverable, DROP the slot\n-- (SELECT pg_drop_replication_slot('maktabah_replica_1');)\n-- and re-clone later — a full primary disk takes the whole site down,\n-- a dropped slot only costs a re-clone.",
            explanation:
              "The runbook encodes the two failure stories. Story one: replay_lag climbs past the pin window — sticky-to-primary users are safe, everyone else sees increasingly stale review lists; on-call decides whether to widen the pin or find what's stalling replay (usually a long replica query holding back apply). Story two is sneakier: the replica container dies quietly, pg_stat_replication goes empty, and the slot dutifully retains every WAL segment — at Maktabah's write rate that's a full disk in days, and a primary with a full disk stops accepting writes entirely. The threshold comments are the point: a runbook without numbers is trivia. Interview probe: why not just monitor seconds_behind on the replica? Because it can't distinguish 'no lag' from 'no writes', and it can't see slot retention at all.",
          },
          {
            prompt:
              'Backups, proven: (a) enable WAL archiving and write the nightly pg_basebackup script; (b) restore last night’s backup into a THIRD container and verify row counts; (c) mini-PITR — delete today’s reviews “by accident”, then restore to one minute before the delete using recovery_target_time.',
            hint: 'archive_mode=on + archive_command on the primary, with the archive directory as a shared volume. The restore container gets the untarred base backup, a recovery.signal file, restore_command, and (for PITR) recovery_target_time + recovery_target_action=promote.',
            solution:
              '# (a) Primary: enable archiving (compose command flags, next to wal_level)\n#   -c archive_mode=on\n#   -c "archive_command=test ! -f /wal-archive/%f && cp %p /wal-archive/%f"\n# ...and mount a shared volume at /wal-archive on db AND the restore container.\n\n# scripts/backup.sh — run nightly via host cron\n#!/usr/bin/env bash\nset -euo pipefail\nSTAMP=$(date +%F)\ndocker compose exec -T db pg_basebackup \\\n  -U replicator -D "/backups/base-$STAMP" -Ft -z -X none --checkpoint=fast\ndocker compose exec -T db bash -c \\\n  "ls /backups | sort | head -n -7 | xargs -rI{} rm -rf /backups/{}"  # keep 7\n# -X none: WAL comes from the archive, not the backup — that is what makes PITR work\n\n# (b) The restore drill — a THIRD container, never the live volumes\ndocker compose run --rm --no-deps \\\n  -v maktabah_backups:/backups -v maktabah_walarchive:/wal-archive \\\n  -v maktabah_pgrestore:/var/lib/postgresql/data \\\n  --entrypoint bash db -c \'\n    set -e\n    tar xzf /backups/base-\'$STAMP\'/base.tar.gz -C $PGDATA\n    touch $PGDATA/recovery.signal\n    cat >> $PGDATA/postgresql.auto.conf <<EOF\nrestore_command = \'"\'"\'cp /wal-archive/%f %p\'"\'"\'\nEOF\n    chmod 700 $PGDATA\'\n# then: docker compose up a db-restore service on that volume and verify:\npsql -h localhost -p 5434 -U maktabah -c \\\n  "SELECT (SELECT count(*) FROM reviews)    AS reviews,\n          (SELECT count(*) FROM reading_events) AS events;"\n# reviews  | events\n# 500000+  | 5000000+     <- matches production. Record wall-clock time = your RTO.\n\n# (c) Mini-PITR: undo a bad delete\ndocker compose exec db psql -U maktabah -c "SELECT now();"   -- 2026-07-04 09:41:30\ndocker compose exec db psql -U maktabah -c \\\n  "DELETE FROM reviews WHERE created_at >= \'2026-07-04\';"     -- the \'accident\' (09:42)\ndocker compose exec db psql -U maktabah -c "SELECT pg_switch_wal();"  -- flush segment to archive\n\n# same restore as (b), plus a recovery target just BEFORE the delete:\ncat >> $PGDATA/postgresql.auto.conf <<EOF\nrecovery_target_time = \'2026-07-04 09:41:30+00\'\nrecovery_target_action = \'promote\'\nEOF\n# start the restore container; it replays WAL up to 09:41:30, then promotes.\npsql -h localhost -p 5434 -U maktabah -c \\\n  "SELECT count(*) FROM reviews WHERE created_at >= \'2026-07-04\';"\n# the deleted reviews are back — dump them and re-INSERT into production,\n# or fail the app over to the restored copy if the damage was wider.',
            explanation:
              "Three things this drill teaches that no doc can. First, -X none plus archiving is the PITR-enabling choice: the base backup is just a starting point, and the archive supplies every WAL segment after it — so you can stop replay at any recovery_target_time. Second, the restore goes to a third container because restoring over your live volume converts one incident into two. Third, pg_switch_wal() in the PITR test: archive_command only ships completed 16MB segments, so without the switch your 'accident' might still be sitting in the current segment, unarchived — the exact silent gap that makes untested backups fail. The wall-clock number from (b) is the RTO you quote to the board; the archive shipping interval bounds the backup-path RPO. Interview probe: why does the replica not make backups redundant? Because it replays your DELETE in milliseconds — replication protects against hardware loss, PITR protects against you.",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'The stale-read alert fires. On the primary, pg_stat_replication shows write_lag 40ms, flush_lag 45ms, replay_lag 9s. The tech lead asks: which number explains users missing their own writes, and what does the gap between them tell you?',
            options: [
              'write_lag — the WAL is arriving too slowly over the network',
              'flush_lag — until WAL is fsynced on the replica it cannot be queried',
              'replay_lag — visibility requires the WAL to be applied, not just received and flushed; the gap says the replica has the data on disk but apply is stalled (classic: a long replica query blocking replay)',
            ],
            answer: 2,
            explanation:
              'Queries on a standby see only replayed WAL. write_lag and flush_lag being tiny while replay_lag is 9s means transfer and durability are fine — the apply process is stuck, most often waiting behind a hot-standby conflict with a long-running replica query. That diagnosis changes the fix: no amount of network or disk upgrade helps; you tune conflict settings or kill the blocking query. Reading the three lags as one number would have sent you debugging the wrong layer.',
          },
          {
            question:
              'In the design review: "Why did you create a replication slot for the replica instead of just setting wal_keep_size = 2GB? And what new pager duty did the slot buy us?"',
            options: [
              'Slots compress WAL in transit; the new duty is monitoring compression ratios',
              'A slot makes the primary retain exactly the WAL this replica still needs — no guessing a size, so the replica can never fall permanently behind after a long outage; the price is that a dead, forgotten replica makes the primary retain WAL without bound until the disk fills and the primary stops accepting writes',
              'Slots make replication synchronous; the new duty is watching COMMIT latency',
            ],
            answer: 1,
            explanation:
              'wal_keep_size is a guess: if the replica is down longer than 2GB of WAL, the primary recycles segments the replica still needs and the replica must be re-cloned from scratch. The slot replaces the guess with a guarantee — and every guarantee has a cost. The failure mode is precisely inverted: instead of the replica dying permanently, the primary does. That is why the runbook alerts on pg_replication_slots retained WAL and on active = false, and why the documented escalation is to DROP the slot and re-clone — a re-clone is cheap, a full primary disk is an outage.',
          },
          {
            question:
              'A teammate proposes fixing the stale-read bug with synchronous_commit = remote_apply instead of your sticky routing: "then every read is always correct, no middleware needed." For Maktabah (~95% reads, one replica), what is the honest cost comparison?',
            options: [
              'remote_apply is strictly better — correctness should never be heuristic',
              'They cost the same; it is a style choice',
              'remote_apply charges every write on the site a network round trip plus replay wait, and couples write availability to the replica — a replica restart freezes all COMMITs; sticky routing costs only recent writers a few primary-hit reads, keeps writes async, and degrades gracefully — the right trade for an app where only the author needs immediate visibility',
            ],
            answer: 2,
            explanation:
              'remote_apply buys a global guarantee: every committed write is visible on the replica before COMMIT returns. Maktabah needs a narrow guarantee: the author sees their own review. Paying the global price for the narrow need means every vote, bookmark, and reading event waits on the replica — and when the replica reboots, the whole write path hangs (with one replica there is no failover candidate for the sync set). The sticky heuristic is weaker in theory (N seconds must exceed real lag) but that weakness is monitorable — which is exactly what the lag runbook is for.',
          },
          {
            question:
              'The durability memo sets synchronous_commit = off for reading_events transactions. The primary then loses power at peak. What exactly is lost, and why is the memo right that this is acceptable here but would not be for reviews?',
            options: [
              'Up to ~600ms of acknowledged reading_events commits (WAL not yet fsynced) vanish; the database restarts consistent, not corrupted. Lost page-turn telemetry is invisible to users and the client retries anyway — but a review is authored content the user was told was saved; losing it is a support ticket and exactly the board scenario',
              'The reading_events table may be corrupted and needs a REINDEX; reviews would survive because they are smaller',
              'Nothing is lost — synchronous_commit = off only delays replication to the replica, not local durability',
            ],
            answer: 0,
            explanation:
              'synchronous_commit = off means COMMIT returns before the WAL fsync; the wal writer flushes in the background (worst case ~3× wal_writer_delay ≈ 600ms of acknowledged commits at risk). Crucially it is not fsync = off — WAL ordering is preserved, so recovery replays to a consistent state; you lose the tail, never integrity. The per-workload argument is RPO in business terms: 600ms of page-turn events rounds to nothing (retried by the client, invisible in a 5M-row table), while one lost review is a user-visible broken promise. Option C confuses the dial with synchronous_replication settings — off is about the local fsync.',
          },
          {
            question:
              'Disaster drill: the primary dies, you run SELECT pg_promote() on the replica and point Django at it. Twenty minutes later the old primary boots back up, healthy. The tech lead asks: what is that machine now, and what must NOT happen?',
            options: [
              'It automatically detects the promotion and rejoins as a standby of the new primary',
              'It is a divergent ex-primary on the old timeline — promotion started a new timeline on the replica, so their histories have forked; it cannot rejoin without pg_rewind or a fresh clone, and the thing that must not happen is any app instance still writing to it: two accepting primaries is split-brain, and those writes can never be merged',
              'It is fine to keep as a second primary for write scaling since both have the full dataset',
            ],
            answer: 1,
            explanation:
              'pg_promote() ends recovery and increments the timeline — a fork point in history. The old primary may even hold committed transactions the replica never received (async replication), which are now orphaned on an abandoned timeline. If any stale DNS entry, connection pool, or forgotten cron job writes to the old machine, you have two irreconcilable databases and a data-loss decision no tool can make for you. This fencing problem — guaranteeing the old primary is dead before promoting — is precisely why production failover is Patroni with consensus-based leader election, not a human with a psql prompt.',
          },
          {
            question:
              'The board asks for the numbers, as built after this milestone: async replica (replay lag p99 ≈ 2s), nightly pg_basebackup, continuous WAL archiving, manual promotion. What are the honest RPO and RTO for "the primary machine is destroyed"?',
            options: [
              'RPO 0, RTO 0 — we have a replica, nothing is ever lost',
              'RPO 24 hours (last nightly backup), RTO hours to restore from base + WAL',
              'RPO ≈ replication lag — roughly a couple of seconds of the most recent commits that had not streamed when the primary died; RTO ≈ minutes — detect, run pg_promote on the replica, repoint Django. The nightly-backup-only path (24h base + archived WAL, drill-measured restore time) is the fallback if the replica is lost too — or if the data loss was a bad query, which replication happily replicates',
            ],
            answer: 2,
            explanation:
              'Async replication caps machine-loss RPO at the lag: whatever was committed on the primary but not yet streamed is gone with it — at p99 lag ≈ 2s, that is the honest number, not zero (zero would require synchronous replication and its write-latency bill). RTO is the human path: notice, promote, repoint — minutes if the runbook exists, and only because it was written before the incident. The backup path has different numbers for a different disaster: PITR from base + archive covers "we deleted it ourselves", where the replica is useless because it replayed the mistake within milliseconds. Presenting both pairs, per scenario, is what answering the board actually looks like.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
