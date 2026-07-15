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
  title: 'Transactions & Isolation',
  description:
    'ACID, isolation levels and the anomalies they allow — race two transactions against each other and watch it happen.',
};

export default function TransactionsIsolationPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 05"
        title="Transactions & Isolation"
        intro="Your API handles two requests at the same time, both touching the same row. What happens next is not luck — it's defined precisely by transactions and isolation levels. This is the lesson where most production data-corruption bugs are born and fixed."
      />

      <ConceptBlock title="ACID — what each letter actually buys you">
        <p>
          A transaction is a group of statements that succeeds or fails as one unit.{' '}
          <strong>Atomicity</strong>: on crash or ROLLBACK, partial work vanishes — implemented via
          the WAL you met last lesson. <strong>Consistency</strong>: constraints (unique, foreign
          key, check) hold before and after; a transaction that would violate one is rejected.{' '}
          <strong>Isolation</strong>: concurrent transactions don&apos;t see each other&apos;s
          half-finished work — the star of this lesson, and the only letter with a tunable dial.{' '}
          <strong>Durability</strong>: once COMMIT returns, the data survives power loss, because
          the WAL record was fsync&apos;d before the client got its answer.
        </p>
        <p>
          Two facts developers forget: in Postgres <strong>every statement is a transaction</strong>{' '}
          (a bare UPDATE auto-commits), and Django wraps each ORM call the same way — until you use{' '}
          <code>transaction.atomic()</code>, two <code>.save()</code> calls are two independent
          transactions with a gap between them where anything can happen.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The dial: isolation levels">
        <p>
          Perfect isolation (run everything strictly one-at-a-time) would be unusably slow, so SQL
          defines levels that trade correctness guarantees for concurrency. Each level is defined by
          which <strong>anomalies</strong> it permits:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Isolation levels and the anomalies they allow"
        columns={['Anomaly', 'READ COMMITTED (default)', 'REPEATABLE READ / SERIALIZABLE']}
        rows={[
          ['Dirty read (see uncommitted data)', 'Never — Postgres never allows it', 'Never'],
          [
            'Non-repeatable read (same row changes mid-transaction)',
            'Possible — each statement gets a fresh snapshot',
            'Prevented — one snapshot for the whole transaction',
          ],
          [
            'Phantom read (new rows appear in a re-run query)',
            'Possible',
            'Prevented in Postgres from REPEATABLE READ up',
          ],
          [
            'Lost update (two read-modify-writes overwrite each other)',
            'Possible — needs locks or atomic updates',
            'RR: second writer errors · SERIALIZABLE: prevented',
          ],
          [
            'Write skew (two txns break an invariant together)',
            'Possible',
            'RR: still possible! · Only SERIALIZABLE prevents it',
          ],
        ]}
      />

      <ConceptBlock title="See it: why you can't reproduce a dirty read in Postgres">
        <p>
          A <strong>dirty read</strong> is seeing another transaction&apos;s <em>uncommitted</em>{' '}
          data — data that might vanish a moment later on ROLLBACK. It&apos;s the only anomaly in
          the table with no Postgres demo, because Postgres refuses to produce one at any isolation
          level, including when you explicitly ask for the weakest one:
        </p>
      </ConceptBlock>

      <TxnLab
        title="Attempted dirty read (READ UNCOMMITTED, requested)"
        sessionA="Session A — transfer"
        sessionB="Session B — balance check"
        initialState="accounts: id=1 balance=100"
        steps={[
          {
            session: 'A',
            sql: 'BEGIN;',
            note: 'Session A starts a transfer.',
          },
          {
            session: 'A',
            sql: 'UPDATE accounts SET balance = 500 WHERE id = 1;',
            note: 'A writes 500 but has not committed — this row is uncommitted, in-flight, and could still be undone.',
          },
          {
            session: 'B',
            sql: 'BEGIN ISOLATION LEVEL READ UNCOMMITTED;\nSELECT balance FROM accounts WHERE id = 1;',
            result: 'balance: 100',
            note: "B explicitly asks for READ UNCOMMITTED — the level that permits dirty reads — and still gets 100, not 500. Postgres silently upgrades READ UNCOMMITTED to READ COMMITTED; it's the one level it never actually implements.",
            tone: 'accent',
          },
          {
            session: 'A',
            sql: 'ROLLBACK;',
            note: 'A aborts the transfer. The 500 never happened — and B never saw it either.',
          },
          {
            session: 'B',
            sql: 'SELECT balance FROM accounts WHERE id = 1;',
            result: 'balance: 100',
            note: "If B had seen 500 before the rollback — say, printed a receipt or triggered a fraud alert off it — that action would now reference money that never moved. That's the failure mode dirty reads allow, and why no mainstream SQL database ships it as reachable behavior.",
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="See it: non-repeatable read at READ COMMITTED">
        <p>
          Postgres&apos;s default is <strong>READ COMMITTED</strong>: every <em>statement</em> takes
          a fresh snapshot, so data can change between two SELECTs inside one transaction. Step
          through it — predict each result before you advance:
        </p>
      </ConceptBlock>

      <TxnLab
        title="Non-repeatable read (READ COMMITTED)"
        sessionA="Session A — report"
        sessionB="Session B — payment"
        initialState="accounts: id=1 balance=100"
        steps={[
          {
            session: 'A',
            sql: 'BEGIN;',
            note: 'Session A starts a transaction at the default READ COMMITTED level.',
          },
          {
            session: 'A',
            sql: 'SELECT balance FROM accounts WHERE id = 1;',
            result: 'balance: 100',
            note: 'First read: 100. So far, so obvious.',
          },
          {
            session: 'B',
            sql: 'UPDATE accounts SET balance = 50 WHERE id = 1; COMMIT;',
            note: "Session B changes the balance and commits while A's transaction is still open.",
            tone: 'accent',
          },
          {
            session: 'A',
            sql: 'SELECT balance FROM accounts WHERE id = 1;',
            result: 'balance: 50',
            note: 'Same transaction, same query, different answer — a non-repeatable read. Each statement at READ COMMITTED sees the latest committed data. A multi-query report can be internally inconsistent this way.',
            tone: 'warn',
          },
          {
            session: 'A',
            sql: 'COMMIT;',
            note: 'Fix when it matters: run the report at REPEATABLE READ — then both SELECTs would have returned 100, a frozen consistent snapshot. This is exactly what pg_dump does to back up a live database.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="See it: phantom read at READ COMMITTED">
        <p>
          A non-repeatable read is the same <em>row</em> changing value; a{' '}
          <strong>phantom read</strong> is a <em>new row</em> matching your WHERE clause appearing
          (or vanishing) between two runs of the same query — because READ COMMITTED re-evaluates
          the query against the latest committed data every time, not just the row you already
          touched:
        </p>
      </ConceptBlock>

      <TxnLab
        title="Phantom read (READ COMMITTED)"
        sessionA="Session A — pending-orders report"
        sessionB="Session B — new checkout"
        initialState="orders: 3 rows with status = 'pending'"
        steps={[
          {
            session: 'A',
            sql: 'BEGIN;',
            note: 'Session A starts a transaction at the default READ COMMITTED level.',
          },
          {
            session: 'A',
            sql: "SELECT count(*) FROM orders WHERE status = 'pending';",
            result: 'count: 3',
            note: 'First read: 3 pending orders.',
          },
          {
            session: 'B',
            sql: "INSERT INTO orders (status) VALUES ('pending'); COMMIT;",
            note: "Session B checks out and commits a brand-new pending order while A's transaction is still open.",
            tone: 'accent',
          },
          {
            session: 'A',
            sql: "SELECT count(*) FROM orders WHERE status = 'pending';",
            result: 'count: 4',
            note: "Same query, same transaction — a row appeared out of nowhere. Not a row A already read changing; a row A never saw materializing. That's the phantom.",
            tone: 'warn',
          },
          {
            session: 'A',
            sql: 'COMMIT;',
            note: 'Fix: BEGIN ISOLATION LEVEL REPEATABLE READ. Postgres takes REPEATABLE READ further than the SQL standard requires — it prevents phantoms too, so both counts would have returned 3.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="See it: the lost update — the classic money bug">
        <p>
          The most expensive anomaly in practice. Two requests both read a balance, both compute a
          new value in application code, both write. One update silently vanishes:
        </p>
      </ConceptBlock>

      <TxnLab
        title="Lost update (READ COMMITTED)"
        sessionA="Request 1 — spend 30"
        sessionB="Request 2 — spend 20"
        initialState="accounts: id=1 balance=100"
        steps={[
          {
            session: 'A',
            sql: 'BEGIN; SELECT balance FROM accounts WHERE id = 1;',
            result: 'balance: 100',
            note: 'Request 1 reads 100 and computes 100 - 30 = 70 in Python.',
          },
          {
            session: 'B',
            sql: 'BEGIN; SELECT balance FROM accounts WHERE id = 1;',
            result: 'balance: 100',
            note: 'Request 2 reads the same 100 (no lock taken by a plain SELECT) and computes 100 - 20 = 80.',
          },
          {
            session: 'A',
            sql: 'UPDATE accounts SET balance = 70 WHERE id = 1; COMMIT;',
            note: 'Request 1 writes its answer and commits. Balance is now 70.',
          },
          {
            session: 'B',
            sql: 'UPDATE accounts SET balance = 80 WHERE id = 1; COMMIT;',
            note: "Request 2 overwrites with 80 — request 1's deduction is gone. 50 was spent, but the balance shows 80. Nobody got an error.",
            tone: 'warn',
          },
          {
            session: 'B',
            sql: '-- fix: UPDATE accounts SET balance = balance - 20 WHERE id = 1;',
            note: 'The fix: never compute in the app what the database can compute atomically. balance = balance - 20 reads and writes in one statement under the row lock. In Django: F("balance") - 20. Alternative: SELECT ... FOR UPDATE to lock the row first — next lesson.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Write skew — the anomaly REPEATABLE READ can't stop">
        <p>
          From your notes, the on-call doctors problem: the rule is &quot;at least one doctor on
          call.&quot; Alice and Bob are both on call. Each opens a REPEATABLE READ transaction,
          checks <code>SELECT count(*) FROM doctors WHERE on_call</code>, sees 2, decides it&apos;s
          safe, and sets <em>themselves</em> off call. Both commit fine — they wrote to{' '}
          <em>different rows</em>, so nothing conflicted. Result: zero doctors on call, invariant
          broken. This is <strong>write skew</strong>: each transaction&apos;s write invalidates the
          other&apos;s <em>read</em>. Only <strong>SERIALIZABLE</strong> catches it — Postgres
          tracks read/write dependencies (SSI) and aborts one transaction with a serialization
          error, which your app must retry. The same shape appears in booking systems (two users
          grab the last seat via different rows) and budget caps.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Savepoints — partial rollback">
        <p>
          Inside a transaction you can set markers: <code>SAVEPOINT s1;</code> … then{' '}
          <code>ROLLBACK TO SAVEPOINT s1;</code> undoes only the work after the marker, keeping the
          transaction alive. This matters in Postgres because{' '}
          <strong>any error aborts the whole transaction</strong> — every later statement fails with{' '}
          <code>current transaction is aborted</code> until you rollback. Savepoints give you a
          retry point. Django&apos;s nested <code>transaction.atomic()</code> blocks are implemented
          exactly this way: the outer block is BEGIN/COMMIT, inner blocks become savepoints.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Transaction anti-patterns that kill production">
        <p>
          <strong>External calls inside a transaction</strong>: BEGIN → call a payment API (2s) →
          COMMIT holds row locks and an old snapshot for two full seconds; under load this
          serializes your whole system. Do the write, commit, then call out — with a status field (
          <code>pending → paid</code>) to reconcile failures. <strong>Idle in transaction</strong>:
          an app opens a transaction and goes quiet (waiting on something, or a leaked connection) —
          it blocks VACUUM from cleaning dead tuples table-wide; set{' '}
          <code>idle_in_transaction_session_timeout</code>.{' '}
          <strong>One transaction per row in a loop</strong>: 10,000 inserts as 10,000 transactions
          is 10,000 WAL flushes — wrap the loop in one transaction (or batches of ~1,000) for a 100×
          speedup.{' '}
          <strong>
            Django&apos;s <code>ATOMIC_REQUESTS</code>
          </strong>{' '}
          wraps every request in a transaction — convenient, but a slow view holds its locks for the
          whole request. Diagnose all of these live with <code>pg_stat_activity</code>: look for{' '}
          <code>state = &apos;idle in transaction&apos;</code> and long <code>xact_start</code>.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'ACID: atomicity via WAL, consistency via constraints, isolation via snapshots (the tunable one), durability via fsync-before-COMMIT-returns.',
          'Dirty reads (seeing uncommitted data) are never possible in Postgres, even if you explicitly request READ UNCOMMITTED — it silently upgrades to READ COMMITTED.',
          'READ COMMITTED (default): fresh snapshot per statement — non-repeatable reads, phantom reads, and lost updates are all possible. REPEATABLE READ: one snapshot per transaction, and in Postgres that also blocks phantoms.',
          'Lost updates: fix with atomic writes (balance = balance - 20, Django F() expressions) or SELECT ... FOR UPDATE — never read-compute-write across statements.',
          'Write skew breaks invariants across different rows; only SERIALIZABLE (with retry logic) prevents it.',
          'Keep transactions short: no external API calls inside, no idle-in-transaction, batch loops. pg_stat_activity is your live diagnosis tool.',
        ]}
      />

      <PracticeLab
        title="Transactions"
        intro="Run these against any scratch Postgres (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). Open two psql terminals for the concurrency ones — actually seeing the block happen is the point."
        exercises={[
          {
            prompt:
              "Try to force a dirty read: in terminal 1, BEGIN, UPDATE a row, and leave the transaction open (don't commit). In terminal 2, BEGIN ISOLATION LEVEL READ UNCOMMITTED and SELECT the same row. Confirm you still get the old, committed value — then check what isolation level Postgres actually gave you.",
            setup:
              'CREATE TABLE accounts (id int PRIMARY KEY, balance int);\nINSERT INTO accounts VALUES (1, 100);',
            hint: "SHOW transaction_isolation; run inside terminal 2's transaction will tell you what level you actually got.",
            solution:
              '-- T1:\nBEGIN;\nUPDATE accounts SET balance = 500 WHERE id = 1;  -- not committed\n-- T2:\nBEGIN ISOLATION LEVEL READ UNCOMMITTED;\nSHOW transaction_isolation;  -- "read committed"\nSELECT balance FROM accounts WHERE id = 1;  -- 100, not 500\n-- T1:\nROLLBACK;',
            explanation:
              'Postgres accepts READ UNCOMMITTED syntax for standards compliance but silently treats it as READ COMMITTED — there is no code path in Postgres that ever exposes uncommitted data. Other databases (older MySQL/InnoDB configurations, SQL Server with certain hints) do implement true READ UNCOMMITTED and can dirty-read; Postgres architecturally cannot.',
          },
          {
            prompt:
              'Reproduce the non-repeatable read: in terminal 1, BEGIN and SELECT a row twice; between the two reads, UPDATE and COMMIT that row from terminal 2. Then repeat the whole experiment with BEGIN ISOLATION LEVEL REPEATABLE READ and confirm the second read no longer changes.',
            setup:
              'CREATE TABLE accounts (id int PRIMARY KEY, balance int);\nINSERT INTO accounts VALUES (1, 100);',
            hint: 'The isolation level goes on BEGIN: BEGIN ISOLATION LEVEL REPEATABLE READ;',
            solution:
              '-- T1:\nBEGIN ISOLATION LEVEL REPEATABLE READ;\nSELECT balance FROM accounts WHERE id = 1;  -- 100\n-- T2:\nUPDATE accounts SET balance = 50 WHERE id = 1;\n-- T1:\nSELECT balance FROM accounts WHERE id = 1;  -- still 100\nCOMMIT;\nSELECT balance FROM accounts WHERE id = 1;  -- now 50',
            explanation:
              'At REPEATABLE READ the snapshot is taken at the first statement and held for the whole transaction, so committed changes from others stay invisible until you commit. This is how pg_dump reads a consistent database while writes continue.',
          },
          {
            prompt:
              "Reproduce a phantom read: in terminal 1, BEGIN and run SELECT count(*) ... WHERE status = 'pending' twice; between the two runs, INSERT and COMMIT a new pending row from terminal 2. Then repeat at BEGIN ISOLATION LEVEL REPEATABLE READ and confirm the count no longer changes.",
            setup:
              "CREATE TABLE orders (id serial PRIMARY KEY, status text);\nINSERT INTO orders (status) VALUES ('pending'), ('pending'), ('pending');",
            hint: "Unlike the non-repeatable read exercise, you're not touching an existing row — you're inserting a brand-new one that matches the WHERE clause.",
            solution:
              "-- T1:\nBEGIN ISOLATION LEVEL REPEATABLE READ;\nSELECT count(*) FROM orders WHERE status = 'pending';  -- 3\n-- T2:\nINSERT INTO orders (status) VALUES ('pending'); COMMIT;\n-- T1:\nSELECT count(*) FROM orders WHERE status = 'pending';  -- still 3\nCOMMIT;\nSELECT count(*) FROM orders WHERE status = 'pending';  -- now 4",
            explanation:
              'At READ COMMITTED the second SELECT re-scans against the latest committed data and picks up the new row. REPEATABLE READ freezes the snapshot at the first statement, so inserts from other committed transactions stay invisible for the rest of the transaction — same mechanism that fixes the non-repeatable read, applied to a new row instead of a changed one.',
          },
          {
            prompt:
              'Cause a lost update with two terminals using read-then-write, then fix it using a single atomic UPDATE. Verify the final balance is correct with concurrent runs.',
            setup: '-- same accounts table, balance reset to 100',
            hint: 'The broken version SELECTs, computes in your head, then UPDATEs with a literal. The fixed version never has a gap: SET balance = balance - 30.',
            solution:
              '-- broken: both terminals SELECT 100, then\n-- T1: UPDATE accounts SET balance = 70 WHERE id = 1;\n-- T2: UPDATE accounts SET balance = 80 WHERE id = 1;  -- overwrites\n\n-- fixed:\n-- T1: UPDATE accounts SET balance = balance - 30 WHERE id = 1;\n-- T2: UPDATE accounts SET balance = balance - 20 WHERE id = 1;\n-- final balance: 50 — both deductions applied',
            explanation:
              'The atomic form reads and writes under the row lock in one statement; the second UPDATE waits for the first to commit, then sees the new value. In Django: Account.objects.filter(id=1).update(balance=F("balance") - 30).',
          },
          {
            prompt:
              'Reproduce write skew: two REPEATABLE READ transactions each check the on-call count, then set different doctors off call. Then rerun at SERIALIZABLE and observe the error.',
            setup:
              "CREATE TABLE doctors (name text PRIMARY KEY, on_call bool);\nINSERT INTO doctors VALUES ('alice', true), ('bob', true);",
            hint: 'Both transactions must SELECT the count before either commits. At SERIALIZABLE, one COMMIT will fail with SQLSTATE 40001.',
            solution:
              "-- T1: BEGIN ISOLATION LEVEL SERIALIZABLE;\nSELECT count(*) FROM doctors WHERE on_call;  -- 2\n-- T2: BEGIN ISOLATION LEVEL SERIALIZABLE;\nSELECT count(*) FROM doctors WHERE on_call;  -- 2\n-- T1: UPDATE doctors SET on_call = false WHERE name = 'alice'; COMMIT;\n-- T2: UPDATE doctors SET on_call = false WHERE name = 'bob'; COMMIT;\n-- T2 fails: ERROR 40001 could not serialize access\n-- app retries T2, re-reads count = 1, refuses to go off call",
            explanation:
              'At REPEATABLE READ both commits succeed and the invariant silently breaks. SERIALIZABLE detects the read/write dependency cycle and aborts one transaction — your application code must catch 40001 and retry the whole transaction.',
          },
          {
            prompt:
              'Find long-running and idle-in-transaction sessions on any running database using pg_stat_activity, and write the query you would use in an incident.',
            hint: 'Interesting columns: state, xact_start, query, pid. now() - xact_start gives transaction age.',
            solution:
              "SELECT pid, state, now() - xact_start AS txn_age,\n       left(query, 60) AS last_query\nFROM pg_stat_activity\nWHERE state <> 'idle' AND xact_start IS NOT NULL\nORDER BY xact_start;\n\n-- kill a stuck one:\nSELECT pg_terminate_backend(<pid>);",
            explanation:
              '"idle in transaction" with a large txn_age is the classic villain: it holds locks and blocks VACUUM. In production, also set idle_in_transaction_session_timeout so these die automatically.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A transaction runs BEGIN ISOLATION LEVEL READ UNCOMMITTED and reads a row that another, still-open transaction has updated but not committed. What value does it see in Postgres?',
            options: [
              'The old, last-committed value — Postgres maps READ UNCOMMITTED onto READ COMMITTED and never exposes uncommitted data',
              'The new, uncommitted value — that is what READ UNCOMMITTED means',
              'An error, because reading a row someone else is writing is blocked',
            ],
            answer: 0,
            explanation:
              "Postgres accepts the READ UNCOMMITTED syntax but has no implementation of it — it silently behaves like READ COMMITTED, so the dirty read never actually happens. This is a Postgres-specific guarantee, not a general SQL one: some other databases genuinely can dirty-read at this level. And no, the reader isn't blocked — it just gets a safe, committed value instead of an error.",
          },
          {
            question:
              'Two Django requests run simultaneously: both read wallet.balance (1000), request A saves balance=700, request B saves balance=800. Final balance is 800 and no error was raised. What happened and what is the correct fix?',
            options: [
              'A lost update — fix with Wallet.objects.filter(id=x).update(balance=F("balance") - 200)',
              'A dirty read — fix by upgrading to READ COMMITTED',
              'A deadlock — fix by adding retry logic',
            ],
            answer: 0,
            explanation:
              'Classic read-modify-write race: both computed from the same stale read, the second write silently won. Atomic F() expressions (or SELECT ... FOR UPDATE) make the read and write one indivisible operation. Postgres never allows dirty reads at any level, and deadlocks raise errors.',
          },
          {
            question:
              "A nightly report opens one transaction and runs 15 SELECTs over 10 minutes. Numbers from early queries don't add up with later ones. Why, and what's the minimal fix?",
            options: [
              'The report is hitting a read replica with lag — point it at the primary',
              'At READ COMMITTED each statement sees a fresh snapshot, so concurrent commits shift the data mid-report — run it at REPEATABLE READ for one frozen snapshot',
              'The tables need an ACCESS EXCLUSIVE lock during the report',
            ],
            answer: 1,
            explanation:
              'Non-repeatable reads across a multi-statement transaction are expected at READ COMMITTED. REPEATABLE READ gives every statement the same snapshot with no locking cost for readers — exactly the pg_dump technique.',
          },
          {
            question:
              "A dashboard opens one transaction and runs SELECT count(*) FROM orders WHERE status = 'pending' twice, five seconds apart, with no other query in between. The count goes from 3 to 4 even though no existing row it read was touched. What happened?",
            options: [
              'A phantom read — a new row matching the WHERE clause was inserted and committed by another transaction between the two SELECTs; REPEATABLE READ would freeze the snapshot and keep both counts at 3',
              'A dirty read — the dashboard saw an uncommitted insert from another transaction',
              'A lost update — two transactions wrote to the same row and one overwrote the other',
            ],
            answer: 0,
            explanation:
              'This is the phantom read: at READ COMMITTED every statement re-scans the table against the latest committed data, so a brand-new row can appear (or a matching one can disappear) between two runs of an identical query. A dirty read would require seeing uncommitted data, which Postgres never allows. A lost update needs a read-modify-write race on the same row, not a new row appearing.',
          },
          {
            question:
              'A booking system must never sell more than 10 seats. Two SERIALIZABLE transactions each read count=9, insert a booking for different users, and one COMMIT fails with "could not serialize access" (40001). What should the application do?',
            options: [
              'Treat it as a bug in Postgres and lower the isolation level',
              'Catch 40001 and retry the whole transaction — the re-run will read count=10 and correctly refuse',
              'Ignore the error; the booking was still written',
            ],
            answer: 1,
            explanation:
              'Serialization failures are the designed behavior of SERIALIZABLE, not errors to eliminate: the database is telling you your transactions could not have run in any serial order. Retry loops on 40001 are mandatory when using this level. Nothing was written — the failed transaction rolled back.',
          },
          {
            question:
              'Your checkout view runs inside transaction.atomic(): it writes the order, calls the payment gateway (which today takes 8 seconds), then updates the status. During the slowdown the whole app grinds to a halt. Why?',
            options: [
              'The payment gateway is rate-limiting your database',
              'The transaction holds row locks and its snapshot for the full 8 seconds — other checkouts queue on those locks and VACUUM falls behind',
              'transaction.atomic() disables connection pooling',
            ],
            answer: 1,
            explanation:
              'Never do network I/O inside a transaction. Pattern: create the order as status=pending and COMMIT, call the gateway outside any transaction, then update the status in a second short transaction — with reconciliation for the crash-between-steps case.',
          },
          {
            question:
              'A batch job inserts 50,000 rows with autocommit on (each INSERT its own transaction) and takes 20 minutes. Wrapping it in one transaction makes it ~100× faster. What was the bottleneck?',
            options: [
              'Each transaction COMMIT forces a WAL fsync to disk — 50,000 fsyncs instead of one',
              'Autocommit disables indexes during inserts',
              'The connection was re-established for every row',
            ],
            answer: 0,
            explanation:
              'Durability means COMMIT cannot return until WAL hits disk. One transaction per row = one disk flush per row. Batching into one (or chunks of ~1,000) amortizes the flushes. Even better: a single bulk INSERT/COPY or Django bulk_create.',
          },
          {
            question:
              'In a transaction, statement 3 of 5 fails with a constraint error. You fix the value and re-run statement 3, but get "current transaction is aborted, commands ignored until end of transaction block". What is Postgres telling you?',
            options: [
              'The connection is broken and must be reopened',
              'Any error poisons the whole transaction — you must ROLLBACK (or ROLLBACK TO a savepoint set earlier) before anything else runs',
              'The constraint must be dropped before retrying',
            ],
            answer: 1,
            explanation:
              "Postgres aborts the entire transaction on any error. If you anticipated the failure, a SAVEPOINT before the risky statement lets you ROLLBACK TO it and continue; otherwise the only way out is full ROLLBACK. Django's nested atomic() blocks are savepoints for exactly this reason.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
