import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { TxnLab } from '@/components/features/learn/txn-lab';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Locks & Deadlocks',
  description:
    'Row locks, FOR UPDATE, SKIP LOCKED job queues, deadlock formation and prevention, advisory locks, and diagnosing blockers with pg_locks.',
};

export default function LocksDeadlocksPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 06"
        title="Locks & Deadlocks"
        intro="Last lesson ended with 'or lock the row first'. This is that lesson: which statements take locks, how to take them deliberately, how two well-meaning transactions strangle each other in a deadlock, and how to find the one connection that's blocking your entire API at 3 a.m."
      />

      <ConceptBlock title="First rule: reads never lock">
        <p>
          Thanks to MVCC, a plain <code>SELECT</code> in Postgres takes no row locks and blocks
          nobody — readers don&apos;t block writers, writers don&apos;t block readers. Locking only
          enters the picture when two transactions want to <strong>write</strong> the same row.{' '}
          <code>UPDATE</code> and <code>DELETE</code> take an exclusive row lock implicitly: the
          second writer simply waits until the first commits or rolls back, then proceeds against
          the new row version. That wait is invisible in code — it just looks like a slow query. Row
          locks live in the tuple header itself (the <code>xmax</code> field), not in a central lock
          table, so locking a million rows costs no lock-table memory.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Taking row locks on purpose: SELECT ... FOR UPDATE">
        <p>
          When your logic is &quot;read the row, think, then write it&quot;, waiting for the
          implicit UPDATE lock is too late — you already read stale data. Lock at read time instead:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`BEGIN;
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;
-- exclusive row lock held; any other FOR UPDATE / UPDATE on this row waits
-- ... decide in application code ...
UPDATE accounts SET balance = balance - 800 WHERE id = 1;
COMMIT;  -- lock released; the waiter wakes up and sees the NEW balance`}</pre>
        <p>
          <code>FOR UPDATE</code> is the strongest of four row-lock modes. The weaker ones exist to
          reduce contention: <code>FOR NO KEY UPDATE</code> (what a non-key <code>UPDATE</code>{' '}
          actually takes — lets foreign-key checks on child tables proceed concurrently),{' '}
          <code>FOR SHARE</code> (many readers may hold it together; blocks writers — &quot;keep
          this row stable while I process it&quot;), and <code>FOR KEY SHARE</code> (the lock FK
          checks take — only blocks key changes and deletes). You&apos;ll write{' '}
          <code>FOR UPDATE</code> 95% of the time; know the others exist so lock-conflict messages
          make sense.
        </p>
        <p>Django maps all of this onto one queryset method:</p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`with transaction.atomic():                       # FOR UPDATE requires a transaction
    account = Account.objects.select_for_update().get(id=account_id)
    account.balance -= 500
    account.save()

# variants:
select_for_update(nowait=True)       # ... FOR UPDATE NOWAIT
select_for_update(skip_locked=True)  # ... FOR UPDATE SKIP LOCKED
select_for_update(no_key=True)       # ... FOR NO KEY UPDATE
select_for_update(of=('self',))      # in a joined query, lock only this table's rows`}</pre>
      </ConceptBlock>

      <ConceptBlock title="What happens when the row is already locked?">
        <p>
          By default: you wait. Possibly forever — behind an idle-in-transaction session from last
          lesson. Postgres gives you two escape hatches on the lock clause itself, and each maps to
          a different product decision:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Three answers to 'the row is locked'"
        columns={['Behavior', 'What happens', 'Use when']}
        rows={[
          [
            'Plain FOR UPDATE (wait)',
            'Blocks until the holder commits/rolls back, then proceeds with the fresh value',
            'Correctness matters more than latency: money transfers, inventory decrement — every request must eventually apply',
          ],
          [
            'FOR UPDATE NOWAIT',
            'Errors immediately: "could not obtain lock on row" — nothing queues',
            'User-facing actions where piling up 1000 waiting requests is worse than failing: return HTTP 409 and let the client retry',
          ],
          [
            'FOR UPDATE SKIP LOCKED',
            'Silently omits locked rows from the result — you get the unlocked ones',
            'Work distribution: many workers pulling from one queue, each should grab a different row',
          ],
        ]}
      />

      <ConceptBlock title="The job-queue pattern — SKIP LOCKED's killer app">
        <p>
          Ten workers polling a <code>jobs</code> table. Naive version: every worker runs{' '}
          <code>SELECT id FROM jobs WHERE status = &apos;pending&apos; LIMIT 1</code> — they all see
          the <em>same</em> job (plain reads don&apos;t lock!) and all process it. The fix is one
          clause. Step through two workers claiming jobs concurrently:
        </p>
      </ConceptBlock>

      <TxnLab
        title="Job queue with FOR UPDATE SKIP LOCKED"
        sessionA="Worker 1"
        sessionB="Worker 2"
        initialState="jobs: id=101 pending · id=102 pending"
        steps={[
          {
            session: 'A',
            sql: "BEGIN;\nSELECT id, payload FROM jobs\nWHERE status = 'pending'\nORDER BY created_at LIMIT 1\nFOR UPDATE SKIP LOCKED;",
            result: 'id: 101',
            note: 'Worker 1 locks job 101. No other worker can see or claim it while this transaction is open.',
          },
          {
            session: 'B',
            sql: "BEGIN;\nSELECT id, payload FROM jobs\nWHERE status = 'pending'\nORDER BY created_at LIMIT 1\nFOR UPDATE SKIP LOCKED;",
            result: 'id: 102',
            note: 'Same query, different answer: job 101 is locked, so SKIP LOCKED skips it and Worker 2 atomically claims 102. No waiting, no double-processing.',
            tone: 'accent',
          },
          {
            session: 'A',
            sql: "UPDATE jobs SET status = 'processing',\n  worker_id = 'w1' WHERE id = 101;\nCOMMIT;",
            note: 'Worker 1 marks its job and commits. Marking status inside the same transaction means a crashed worker leaves the job pending — it just gets re-claimed later.',
          },
          {
            session: 'B',
            sql: "UPDATE jobs SET status = 'processing',\n  worker_id = 'w2' WHERE id = 102;\nCOMMIT;",
            note: 'Worker 2 does the same with 102. Both workers ran the identical query concurrently and got disjoint work — this is exactly how pgqueuer, Solid Queue and Celery-on-Postgres backends claim jobs.',
            tone: 'accent',
          },
          {
            session: 'A',
            sql: "-- Django: Job.objects.select_for_update(\n--   skip_locked=True\n-- ).filter(status='pending').first()",
            note: 'If the SELECT returns nothing, there are no available jobs — the worker sleeps and polls again. Without SKIP LOCKED, workers would either all grab the same job (no lock) or queue up behind one row (plain FOR UPDATE).',
          },
        ]}
      />

      <ConceptBlock title="Table locks — where DDL bites">
        <p>
          Every statement also takes a <em>table-level</em> lock, but normal DML modes (ACCESS SHARE
          for SELECT, ROW EXCLUSIVE for writes) don&apos;t conflict with each other — you never
          notice them. The one that matters:{' '}
          <strong>
            <code>ALTER TABLE</code>, <code>DROP TABLE</code>, <code>TRUNCATE</code> and{' '}
            <code>VACUUM FULL</code> take ACCESS EXCLUSIVE
          </strong>
          , which conflicts with <em>everything</em>, including plain SELECTs. Worse: if the ALTER
          queues behind one long-running transaction, every subsequent query queues behind the ALTER
          — one migration statement freezes the whole table. The seatbelt is a lock timeout:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SET lock_timeout = '2s';
ALTER TABLE users ADD COLUMN preferences JSONB;
-- can't get the lock in 2s → the ALTER fails instead of blocking the world`}</pre>
        <p>
          Which schema changes are instant vs. table-rewriting, and how to migrate safely under
          traffic, gets its own lesson — coming up in the migrations lesson. For now: never ship a
          production DDL statement without <code>lock_timeout</code> set.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Deadlocks — when two transactions strangle each other">
        <p>
          A deadlock is two transactions each holding a lock the other needs. Neither can proceed;
          waiting forever is the only &quot;natural&quot; outcome. The classic recipe is{' '}
          <strong>opposite lock order</strong>: a transfer from account 1→2 racing a transfer 2→1.
          Postgres doesn&apos;t prevent deadlocks — it <em>detects</em> them: once a lock wait
          exceeds <code>deadlock_timeout</code> (default 1s), it checks the waits-for graph for a
          cycle, picks one transaction as the victim, and aborts it with{' '}
          <code>ERROR: deadlock detected</code>. Watch one form:
        </p>
      </ConceptBlock>

      <TxnLab
        title="Deadlock: two transfers in opposite directions"
        sessionA="Txn A — transfer 1 → 2"
        sessionB="Txn B — transfer 2 → 1"
        initialState="accounts: id=1 balance=10000 · id=2 balance=5000"
        steps={[
          {
            session: 'A',
            sql: 'BEGIN;\nUPDATE accounts SET balance = balance - 500 WHERE id = 1;',
            note: 'A takes the row lock on id=1 (implicit — every UPDATE locks its rows until commit).',
          },
          {
            session: 'B',
            sql: 'BEGIN;\nUPDATE accounts SET balance = balance - 300 WHERE id = 2;',
            note: 'B takes the row lock on id=2. So far both are fine — different rows.',
          },
          {
            session: 'A',
            sql: 'UPDATE accounts SET balance = balance + 500 WHERE id = 2;',
            result: '(blocks — waiting for B)',
            note: 'A needs row 2, which B holds. A waits. Still normal — B will commit eventually... right?',
          },
          {
            session: 'B',
            sql: 'UPDATE accounts SET balance = balance + 300 WHERE id = 1;',
            result: 'ERROR: deadlock detected',
            note: 'B needs row 1, which A holds — but A is waiting for B. Cycle. After deadlock_timeout (1s) Postgres finds it, aborts B (the one whose wait completed the cycle), and A un-blocks and completes. B is fully rolled back — no half-applied transfer.',
            tone: 'warn',
          },
          {
            session: 'B',
            sql: 'ROLLBACK;\n-- fix: lock in a consistent order first:\n-- SELECT id FROM accounts WHERE id IN (1,2)\n-- ORDER BY id FOR UPDATE;',
            note: "The cure: every transaction locks rows in the same global order (lowest id first) — then no cycle can ever form. B's transfer runs 2→1 but still locks row 1 before row 2. The aborted party should also retry the whole transaction.",
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Preventing and surviving deadlocks">
        <p>
          <strong>1. Consistent lock ordering</strong> — the root fix. When a transaction touches
          multiple rows, lock them sorted by primary key first, before any work:{' '}
          <code>SELECT id FROM accounts WHERE id IN (...) ORDER BY id FOR UPDATE</code>. If every
          transaction obeys the same order, deadlocks are impossible.{' '}
          <strong>2. Short transactions</strong> — a lock held for 5ms rarely collides; one held
          across a payment-API call collides constantly. <strong>3. Fail fast</strong> — set{' '}
          <code>lock_timeout</code> so a wait surfaces as an error instead of a pile-up, and lower{' '}
          <code>deadlock_timeout</code> (e.g. 500ms) for quicker detection.{' '}
          <strong>4. Retry logic</strong> — deadlock aborts are not corruption; the victim rolled
          back cleanly. Catch the error (SQLSTATE <code>40P01</code>, psycopg&apos;s{' '}
          <code>errors.DeadlockDetected</code>) and re-run the whole transaction with a short
          backoff. In a healthy system deadlocks are rare and retries make them invisible; frequent
          deadlocks in logs mean a lock-ordering bug.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Real-world races and their one-line fixes">
        <p>
          Three production bugs, one shape: <em>check in one statement, act in another</em>, with a
          gap where a concurrent request sees the same pre-check state.
        </p>
        <p>
          <strong>Coupon double-spend</strong>: two requests both SELECT <code>used = false</code>,
          both apply the discount, both mark it used. Fix — put the check inside the write:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`UPDATE coupons SET used = true, used_by = $user_id
WHERE code = $code AND used = false;
-- 0 rows updated → already redeemed; exactly one request wins`}</pre>
        <p>
          <strong>Inventory oversell</strong>: 100 requests all read <code>stock_count = 1</code>{' '}
          and all decrement — stock hits −99. Same fix:{' '}
          <code>
            UPDATE products SET stock_count = stock_count - 1 WHERE id = 99 AND stock_count &gt; 0
            RETURNING stock_count
          </code>{' '}
          — no row returned means sold out. When the redemption logic is genuinely multi-step, use{' '}
          <code>SELECT ... FOR UPDATE</code> to hold the row across the steps instead.
        </p>
        <p>
          <strong>Check-then-create</strong> (&quot;is this username free?&quot; → INSERT): no lock
          can help — the row you&apos;d lock doesn&apos;t exist yet. The only correct tool is a{' '}
          <strong>unique constraint</strong>, which Postgres enforces at insert time regardless of
          isolation level. In Django: <code>get_or_create()</code> plus <code>unique=True</code> on
          the field, catching <code>IntegrityError</code>. An app-level existence check is a hint,
          never a guarantee.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Advisory locks — mutexes on anything">
        <p>
          Sometimes the thing you want to lock isn&apos;t a row: &quot;only one instance of this
          cron job may run across all app servers.&quot; Advisory locks are application-defined
          locks keyed by a <code>bigint</code> you choose — Postgres coordinates them but attaches
          no meaning to them:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT pg_advisory_lock(12345);            -- blocks until acquired (session-level)
SELECT pg_try_advisory_lock(12345);        -- true/false immediately — never blocks
SELECT pg_advisory_unlock(12345);          -- session locks survive COMMIT; release them!
SELECT pg_advisory_xact_lock(12345);       -- auto-released at transaction end

-- one-cron-job-at-a-time, across every server sharing this database:
SELECT pg_try_advisory_lock(hashtext('cron:daily-report')::bigint);
-- false → another instance is running; exit quietly
-- true  → run the job, then pg_advisory_unlock(...)`}</pre>
        <p>
          <code>hashtext(&apos;some-name&apos;)</code> turns a readable job name into a stable key.
          The <code>try</code> variants are what you usually want in workers — skip, don&apos;t
          queue. Watch the session-vs-transaction distinction: session-level locks are <em>not</em>{' '}
          released by COMMIT, so a script that crashes without unlocking holds the lock until its
          connection dies. You can see who holds what in <code>pg_locks</code> with{' '}
          <code>locktype = &apos;advisory&apos;</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Diagnosis: who is blocking whom?">
        <p>
          Symptom: queries &quot;hang&quot;. First stop is <code>pg_stat_activity</code> plus the{' '}
          <code>pg_blocking_pids()</code> function, which does the hard pg_locks join for you:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`SELECT a.pid          AS blocked_pid,
       a.query        AS blocked_query,
       now() - a.query_start AS blocked_for,
       b.pid          AS blocking_pid,
       b.state        AS blocking_state,
       b.query        AS blocking_query
FROM pg_stat_activity a
JOIN pg_stat_activity b ON b.pid = ANY(pg_blocking_pids(a.pid))
WHERE cardinality(pg_blocking_pids(a.pid)) > 0
ORDER BY blocked_for DESC;`}</pre>
        <p>
          Nine times out of ten the blocker&apos;s state is <code>idle in transaction</code> — a
          connection that took locks and went quiet. Waiting sessions show{' '}
          <code>wait_event_type = &apos;Lock&apos;</code>. For the raw view, query{' '}
          <code>pg_locks</code> joined to <code>pg_stat_activity</code> on <code>pid</code> and look
          for <code>granted = false</code> rows. To break the jam:{' '}
          <code>pg_cancel_backend(pid)</code> (cancel the query, keep the connection) or{' '}
          <code>pg_terminate_backend(pid)</code> (kill the connection) — both roll the
          blocker&apos;s transaction back. Preventively, set the trio from last lesson everywhere:{' '}
          <code>lock_timeout</code>, <code>statement_timeout</code>,{' '}
          <code>idle_in_transaction_session_timeout</code>.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'MVCC means plain reads never lock and are never blocked. Locking is a writer-vs-writer story: UPDATE/DELETE lock implicitly, SELECT ... FOR UPDATE locks at read time (Django: select_for_update() inside transaction.atomic()).',
          'When a row is locked, pick your behavior: wait (default, for must-apply operations), NOWAIT (error now — return 409 instead of queueing), SKIP LOCKED (take a different row — the job-queue pattern that lets N workers claim disjoint work).',
          'DDL like ALTER TABLE takes ACCESS EXCLUSIVE, which blocks everything — always SET lock_timeout before schema changes in production.',
          'Deadlocks form from opposite lock order; Postgres detects the cycle after deadlock_timeout (1s) and aborts one victim with a clean rollback — no corruption. Prevent with consistent ordering (lock lowest id first) and short transactions; survive with retry on 40P01.',
          "Check-then-act races (coupon double-spend, inventory oversell) are fixed by putting the check in the UPDATE's WHERE clause; check-then-create needs a unique constraint — no lock can protect a row that doesn't exist yet.",
          'Advisory locks (pg_try_advisory_lock + hashtext) are application-defined mutexes — the tool for "only one cron job instance at a time". Diagnose blocking live with pg_blocking_pids() over pg_stat_activity.',
        ]}
      />

      <PracticeLab
        title="Locks & deadlocks"
        intro="Two psql terminals against a scratch Postgres again — lock behavior only makes sense when you feel the block happen under your own fingers."
        exercises={[
          {
            prompt:
              'Create a lock wait: in terminal 1, BEGIN and UPDATE a row without committing. In terminal 2, UPDATE the same row (it hangs). From a third session (or terminal 1), find the blocked pid and its blocker using pg_blocking_pids(), then release the jam by committing terminal 1.',
            setup:
              'CREATE TABLE accounts (id int PRIMARY KEY, balance int);\nINSERT INTO accounts VALUES (1, 10000), (2, 5000);',
            hint: 'pg_blocking_pids(pid) returns an array of pids blocking the given pid. Join pg_stat_activity to itself with b.pid = ANY(pg_blocking_pids(a.pid)).',
            solution:
              "-- T1: BEGIN; UPDATE accounts SET balance = balance - 1 WHERE id = 1;\n-- T2: UPDATE accounts SET balance = balance + 1 WHERE id = 1;  -- hangs\n-- T3:\nSELECT a.pid AS blocked, a.query,\n       pg_blocking_pids(a.pid) AS blockers,\n       b.state AS blocker_state\nFROM pg_stat_activity a\nJOIN pg_stat_activity b ON b.pid = ANY(pg_blocking_pids(a.pid))\nWHERE cardinality(pg_blocking_pids(a.pid)) > 0;\n-- blocker_state: 'idle in transaction' — T1 holds the lock doing nothing\n-- T1: COMMIT;  -- T2 instantly completes",
            explanation:
              'This is the exact shape of the production incident where "the API hangs": one idle-in-transaction connection holding a row lock. Note that T2 gave no error and no log line — a lock wait is silent until you look at pg_stat_activity.',
          },
          {
            prompt:
              'Reproduce the deadlock: T1 updates row 1 then row 2; T2 updates row 2 then row 1 (interleaved). Observe which session gets "deadlock detected" and confirm the other completed successfully. Then rewrite both as lock-ordered transactions and show the deadlock is gone.',
            setup: '-- same accounts table',
            hint: 'Interleave: T1 row 1 → T2 row 2 → T1 row 2 (blocks) → T2 row 1 (deadlock after ~1s).',
            solution:
              '-- T1: BEGIN; UPDATE accounts SET balance = balance - 500 WHERE id = 1;\n-- T2: BEGIN; UPDATE accounts SET balance = balance - 300 WHERE id = 2;\n-- T1: UPDATE accounts SET balance = balance + 500 WHERE id = 2;  -- blocks\n-- T2: UPDATE accounts SET balance = balance + 300 WHERE id = 1;\n-- T2: ERROR: deadlock detected  → ROLLBACK; T1 completes.\n\n-- fixed: both transactions start with\nSELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE;\n-- now T2 blocks politely on row 1 (no lock on row 2 yet) — no cycle,\n-- it just waits for T1 to commit, then proceeds.',
            explanation:
              'The fix works because whoever locks row 1 first owns both rows — the loser waits at the first lock holding nothing the winner needs. A cycle requires each side to hold something; consistent ordering makes that impossible.',
          },
          {
            prompt:
              'Build the SKIP LOCKED worker query: create a jobs table with 3 pending jobs, then in two terminals BEGIN and run the claim query. Verify each terminal gets a different job, and that a third claim while both are open gets the third job.',
            setup:
              "CREATE TABLE jobs (id bigserial PRIMARY KEY, status text DEFAULT 'pending',\n  payload jsonb, created_at timestamptz DEFAULT now());\nINSERT INTO jobs (payload) VALUES ('{}'), ('{}'), ('{}');",
            hint: 'ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED — and stay inside BEGIN, the claim only holds while the transaction is open.',
            solution:
              "-- each terminal:\nBEGIN;\nSELECT id FROM jobs WHERE status = 'pending'\nORDER BY created_at LIMIT 1\nFOR UPDATE SKIP LOCKED;\n-- T1 gets id=1, T2 gets id=2 (skips the locked 1)\nUPDATE jobs SET status = 'processing' WHERE id = <claimed>;\nCOMMIT;\n-- experiment: drop SKIP LOCKED in T2 and watch it block on job 1 instead",
            explanation:
              'Run it once more without SKIP LOCKED to feel the difference: plain FOR UPDATE makes T2 queue behind T1 for the same row — and after T1 commits, T2 gets a job that is no longer pending. SKIP LOCKED plus the status filter is what makes the claim atomic and disjoint.',
          },
          {
            prompt:
              "Make a script single-instance with pg_try_advisory_lock: in terminal 1, acquire an advisory lock for the key hashtext('cron:report'). In terminal 2, try the same lock and confirm you get false. Inspect the lock in pg_locks, then release and re-try.",
            hint: "pg_try_advisory_lock returns a boolean instead of blocking. Advisory locks show up in pg_locks with locktype = 'advisory'.",
            solution:
              "-- T1: SELECT pg_try_advisory_lock(hashtext('cron:report')::bigint);  -- true\n-- T2: SELECT pg_try_advisory_lock(hashtext('cron:report')::bigint);  -- false → exit\n-- T2: SELECT pid, classid, objid, granted FROM pg_locks\n--     WHERE locktype = 'advisory';\n-- T1: SELECT pg_advisory_unlock(hashtext('cron:report')::bigint);\n-- T2: retry → true",
            explanation:
              'This is the whole "distributed cron mutex" pattern: every server tries the lock, exactly one wins, the rest exit. Because it is session-level, remember the unlock (or use pg_advisory_xact_lock inside a transaction) — a crashed script that keeps its connection alive keeps the lock too.',
          },
          {
            prompt:
              'Reproduce the DDL traffic jam: in T1, BEGIN and run a SELECT on accounts (leave the transaction open). In T2, run ALTER TABLE accounts ADD COLUMN note text — it hangs. In T3, run a plain SELECT on accounts and watch it hang too. Fix with lock_timeout.',
            hint: "Even an open transaction that only SELECTed holds ACCESS SHARE, which conflicts with the ALTER's ACCESS EXCLUSIVE. Everything after the ALTER queues behind it.",
            solution:
              "-- T1: BEGIN; SELECT * FROM accounts;   -- keep open\n-- T2: ALTER TABLE accounts ADD COLUMN note text;   -- waits on T1\n-- T3: SELECT count(*) FROM accounts;   -- waits on T2's queued ALTER!\n-- T1: COMMIT;  -- everything unblocks in order\n\n-- production-safe version of T2:\nSET lock_timeout = '2s';\nALTER TABLE accounts ADD COLUMN note text;\n-- ERROR: canceling statement due to lock timeout (retry later)",
            explanation:
              'The scary part is T3: a plain read blocked by a queued ALTER. This is why "a tiny migration" can take a busy site down — and why lock_timeout before DDL is non-negotiable. The migrations lesson covers which ALTERs are metadata-only versus full rewrites.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A Celery task opens transaction.atomic(), does select_for_update() on a user row, then calls a slow external API. Meanwhile every API request touching that user hangs for 30+ seconds. What is happening?',
            options: [
              'The external API is exhausting the database connection pool',
              'The worker holds the row lock across the network call — every UPDATE and select_for_update() on that row queues behind it until the task commits',
              'Postgres escalated the row lock to a table lock under contention',
            ],
            answer: 1,
            explanation:
              'Row locks are held until COMMIT/ROLLBACK, so lock hold time equals transaction length — and a network call inside the transaction stretches it indefinitely. Postgres never escalates row locks to table locks. Fix: do the external call outside the transaction, or claim the work with a status column first, commit, then call out.',
          },
          {
            question:
              "Two workers pull from a jobs table and occasionally process the same row twice. The claim query is: SELECT id FROM jobs WHERE status = 'pending' ORDER BY id LIMIT 1 FOR UPDATE — inside a transaction. What is missing?",
            options: [
              'An index on status',
              'SERIALIZABLE isolation on the worker transactions',
              'SKIP LOCKED — with plain FOR UPDATE the second worker waits on the same row, and after the first commits it proceeds with the now-stale claim',
            ],
            answer: 2,
            explanation:
              "Plain FOR UPDATE makes both workers converge on the same first row: worker 2 blocks, then wakes when worker 1 commits. At READ COMMITTED, Postgres re-checks the WHERE clause on the fresh row — but if worker 1's status update happened in a separate transaction (or the code re-reads the id it already fetched), the stale claim goes through. SKIP LOCKED sidesteps it entirely: locked rows are invisible, each worker claims a disjoint row.",
          },
          {
            question:
              'Your logs show "ERROR: deadlock detected" a few times a day on the transfers endpoint. A teammate is worried the database has corrupted balances. What actually happened?',
            options: [
              'Nothing was corrupted — Postgres aborted one of the two transactions and rolled it back completely; the fix is consistent lock ordering plus retrying the aborted transaction',
              'One transfer was half-applied: the debit committed but the credit did not',
              'Both transactions committed but in the wrong order, so the balances drifted',
            ],
            answer: 0,
            explanation:
              'Deadlock detection is a clean abort: the victim rolls back atomically (that is what the A in ACID guarantees), the survivor completes normally. Data is fine — the only harm is a failed request unless the app retries. Occasional deadlocks call for lock ordering (sort IDs before FOR UPDATE) and a retry on SQLSTATE 40P01.',
          },
          {
            question:
              'A migration adds a column: ALTER TABLE orders ADD COLUMN note text. In staging it took 5ms; in production the whole site went down for 4 minutes. Most likely cause?',
            options: [
              'Adding a column rewrites the entire table row by row',
              "The ALTER queued behind a long-running transaction's lock, and every other query on orders — including SELECTs — queued behind the waiting ACCESS EXCLUSIVE request",
              'The new column invalidated all indexes on the table',
            ],
            answer: 1,
            explanation:
              "ADD COLUMN (nullable, no volatile default) is a metadata-only change — the lock is needed for milliseconds. The danger is acquiring it: ACCESS EXCLUSIVE conflicts with everything, so one open transaction makes the ALTER wait, and the waiting ALTER makes everyone else wait. SET lock_timeout = '2s' before DDL turns a site-wide freeze into a retryable failure.",
          },
          {
            question:
              'A coupon must be single-use. Current code: SELECT used FROM coupons WHERE code = $1; if false, apply discount and UPDATE coupons SET used = true. Under load, some coupons redeem twice. What is the minimal correct fix?',
            options: [
              'Wrap both statements in transaction.atomic()',
              'Run the SELECT at REPEATABLE READ',
              'One atomic statement: UPDATE coupons SET used = true WHERE code = $1 AND used = false — and treat 0 rows updated as "already redeemed"',
            ],
            answer: 2,
            explanation:
              'A transaction alone does not close the gap — both requests can still SELECT false before either UPDATEs (plain reads take no locks at any isolation level below SERIALIZABLE). Moving the check into the WHERE clause makes check-and-act one statement under the row lock: exactly one concurrent request matches used = false. SELECT ... FOR UPDATE also works when the logic is multi-step.',
          },
          {
            question:
              'Signup flow: check if the username exists with .filter(username=name).exists(), then .create(). Duplicate usernames still appear occasionally. Which fix actually closes the race?',
            options: [
              'select_for_update() on the existence check',
              'A UNIQUE constraint on username, with the code catching IntegrityError (get_or_create + unique field)',
              'Running the check and create at SERIALIZABLE',
            ],
            answer: 1,
            explanation:
              'select_for_update() cannot help: there is no row to lock until the INSERT happens, so two requests both see "no row" and both insert. Unique constraints are enforced by the index at insert time, outside MVCC visibility rules — one insert wins, the other gets a duplicate-key error your code handles. SERIALIZABLE would also catch it, but a constraint is cheaper, simpler, and protects every code path forever.',
          },
          {
            question:
              'Three app servers each run the same nightly cleanup script via cron. You need exactly one to execute per night, without adding new infrastructure. Best tool?',
            options: [
              'LOCK TABLE cleanup_log IN ACCESS EXCLUSIVE MODE at script start',
              'SELECT ... FOR UPDATE NOWAIT on a designated "leader" row',
              "pg_try_advisory_lock(hashtext('cron:cleanup')) — the first server gets true and runs, the others get false and exit",
            ],
            answer: 2,
            explanation:
              'This is precisely what advisory locks are for: a mutex on a concept ("this job") rather than on data. try-variant means losers exit instantly instead of queueing. A FOR UPDATE NOWAIT leader row also works but requires a table and a transaction held for the whole job; LOCK TABLE blocks unrelated readers of that table. Remember to pg_advisory_unlock when done (session locks survive COMMIT).',
          },
          {
            question:
              "Users report the app is frozen. pg_stat_activity shows 40 sessions with wait_event_type = 'Lock'. What is the fastest path to the root cause?",
            options: [
              'Restart Postgres to clear all locks',
              'Run pg_blocking_pids() on the waiting pids to find the blocker (usually one idle-in-transaction session), inspect its query, then pg_cancel_backend / pg_terminate_backend it',
              'Increase max_connections so new requests can get through',
            ],
            answer: 1,
            explanation:
              'Lock pile-ups almost always have a single root blocker at the bottom of the chain — typically idle in transaction. pg_blocking_pids() walks the pg_locks join for you; terminate the culprit and the 40 waiters drain in seconds. A restart drops every connection and in-flight transaction; more connections just means more waiters. Afterwards: set idle_in_transaction_session_timeout and lock_timeout so it cannot recur silently.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
