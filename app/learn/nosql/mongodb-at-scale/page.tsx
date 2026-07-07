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
  title: 'MongoDB at Scale',
  description:
    'Replica sets, write and read concerns, sharding and shard-key choice, hot/warm/cold tiering, change streams, schema migrations without ALTER TABLE, and the security hardening checklist — how MongoDB behaves when the data gets big and the stakes get real.',
};

export default function MongodbAtScalePage() {
  return (
    <article>
      <LessonHeader
        section="NoSQL & MongoDB · 04"
        title="MongoDB at Scale"
        intro="A single mongod on a laptop and a sharded cluster serving millions of users run the same query language — but everything around the queries changes: how writes get acknowledged, where reads come from, how data is split across machines, and how you change a schema that lives in fifty million documents. This lesson covers the operational half of MongoDB: replica sets and the durability knobs, sharding and the shard-key decision you only get to make once, data tiering, change streams, zero-downtime migrations, and the security checklist that keeps your cluster off the breach-notification news."
      />

      <ConceptBlock title="Replica sets: one primary, N secondaries, and an oplog">
        <p>
          Production MongoDB is never a single node — it&apos;s a <strong>replica set</strong>: one{' '}
          <strong>primary</strong> that takes all writes, and secondaries that copy them. The
          copying mechanism is the <strong>oplog</strong>, a capped collection on the primary where
          every write operation is recorded; secondaries tail the oplog and replay each operation
          against their own copy. Replication is asynchronous by default — a secondary is always
          some milliseconds behind, exactly like a Postgres streaming replica. When the primary
          dies, the surviving members hold an <strong>election</strong> and promote a secondary,
          typically within 10–30 seconds; the driver notices the topology change and reconnects
          automatically. Your app sees a brief burst of errors, then keeps going. Replica sets buy
          you two things: <strong>high availability</strong> (automatic failover) and{' '}
          <strong>read scaling</strong> (route reads at secondaries). What they do <em>not</em> buy
          is write scaling — every secondary replays every write, so a replica set has exactly one
          machine&apos;s worth of write throughput. The mechanics mirror what you saw in{' '}
          <Link href="/learn/databases/replication-ha" className="text-primary underline">
            Replication &amp; HA
          </Link>{' '}
          — same physics, different spelling.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Write concern: how sure do you want to be?">
        <p>
          Here&apos;s the knob that decides whether a primary crash loses your data.{' '}
          <strong>Write concern</strong> controls when MongoDB acknowledges a write.{' '}
          <code>w=1</code> (the historical default): the primary says &quot;got it&quot; as soon as
          it has applied the write locally — fastest, but if the primary crashes before the oplog
          entry reaches a secondary, the newly elected primary never saw that write and it is{' '}
          <strong>rolled back and gone</strong>. <code>w=&quot;majority&quot;</code>: the primary
          waits until a majority of the replica set has the write before acknowledging — a few
          milliseconds slower, but now any electable primary must have it, so an ack means the write
          survives failover. Add <code>j=true</code> and the ack also waits for the journal flush to
          disk, surviving a whole-node power loss. The decision is per-workload, not per-cluster:
          for a Quran reading app, page-view events at thousands per second can run <code>w=1</code>{' '}
          — losing thirty events in a rare failover is invisible. A donation record runs{' '}
          <code>w=&quot;majority&quot;, j=true</code> — losing one is a support ticket and a refund
          dispute. Watch both paths:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title='w="majority" vs w=1 during a primary crash'
        leftActor="App"
        rightActor="Replica set"
        steps={[
          {
            from: 'left',
            label: 'insertOne(donation, w="majority")',
            detail:
              'The app writes a donation record with write concern majority. The driver sends it to the primary and waits.',
          },
          {
            from: 'right',
            label: 'Primary applies write → oplog',
            detail:
              'The primary applies the insert and appends the operation to its oplog. It does NOT acknowledge yet — majority means more than just me.',
          },
          {
            from: 'right',
            label: 'Secondaries tail the oplog and replay',
            detail:
              'Both secondaries pull the new oplog entry and apply the insert to their own data. Each reports its replication progress back to the primary.',
          },
          {
            from: 'right',
            label: 'Majority reached → ACK',
            detail:
              '2 of 3 members now have the write — a majority. The primary acknowledges. From this moment, ANY member that can win an election has this write. A primary crash cannot lose it.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Response returned to the user',
            detail:
              'The app tells the user their donation is recorded — and that statement is durable. Total added latency: one replication round-trip, typically single-digit milliseconds on a healthy LAN.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'Contrast: insertOne(event, w=1)',
            detail:
              'Now the risky path. A reading event is written with w=1. The primary applies it locally and acknowledges IMMEDIATELY — before any secondary has seen it.',
          },
          {
            from: 'right',
            label: 'Primary crashes before replication',
            detail:
              'The primary dies with that oplog entry unreplicated. An election promotes a secondary that never received the write. When the old primary rejoins, it rolls back the orphaned write. The app got an ACK for data that no longer exists.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'The trade, stated plainly',
            detail:
              'w=1 buys latency and pays in a small data-loss window on failover. Fine for high-volume telemetry; never fine for money, orders, or anything a user expects to still be there tomorrow.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="Read concern and read preference: the other half of consistency">
        <p>
          Writes have a durability knob; reads have two. <strong>Read concern</strong> controls what
          a read is allowed to see: <code>local</code> (default) returns the freshest data on the
          node you asked — including writes that could still be rolled back; <code>majority</code>{' '}
          returns only majority-committed data, so what you read can never un-happen;{' '}
          <code>linearizable</code> is the strongest and slowest, for the rare read that must
          reflect all prior acknowledged writes. <strong>Read preference</strong> controls{' '}
          <em>which node</em> answers: <code>primary</code> (default),{' '}
          <code>secondaryPreferred</code> for offloading read-heavy analytics, <code>nearest</code>{' '}
          for latency. And the classic trap from the replication lesson applies here identically:
          route reads to secondaries and a user who just saved their bookmark can fetch it back a
          moment later and <strong>not see it</strong> — the secondary hasn&apos;t replayed the
          write yet. Two fixes for <strong>read-your-own-writes</strong>: pin the post-write read to
          the primary, or use a <strong>causal session</strong> — reads in the session are
          guaranteed to observe the session&apos;s earlier writes, on whichever node serves them:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# Option 1: force the read-back onto the primary
doc = await bookmarks.find_one(
    {"user_id": 1234},
    read_preference=ReadPreference.PRIMARY,
)

# Option 2: causal session — reads see the session's own writes
async with await client.start_session() as session:
    await bookmarks.insert_one(doc, session=session)
    result = await bookmarks.find_one(
        {"user_id": 1234}, session=session
    )  # guaranteed to see the insert, even on a secondary`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Transactions: single-document atomicity is free — and usually enough">
        <p>
          Every operation on a <strong>single document</strong> is atomic, always, with no
          transaction machinery. One <code>updateOne</code> with <code>$set</code>,{' '}
          <code>$inc</code>, and <code>$push</code> either fully applies or fully doesn&apos;t — and
          this is precisely why the embedding-first schema design from the earlier lessons matters:
          if the reading streak, its counters, and its recent history live in one document, updating
          them together is atomic <em>for free</em>:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// Atomic: all three effects apply together or not at all
db.streaks.updateOne(
  { user_id: 1234 },
  {
    $set: { current_streak: 15, updated_at: new Date() },
    $inc: { total_reading_days: 1 },
    $max: { longest_streak: 15 }   // only updates if 15 > current value
  }
)`}</pre>
        <p>
          <strong>Multi-document transactions</strong> exist since MongoDB 4.0 and work the way
          you&apos;d expect — start a session, start a transaction, all-or-nothing commit. They cost
          2–10× the latency of plain writes and hold document locks for the transaction&apos;s
          duration. Use them where atomicity across documents is genuinely non-negotiable: debit one
          account and credit another; create an order and decrement inventory. But treat them as an
          exception, not a habit —{' '}
          <strong>
            if every second request in your codebase opens a transaction, your schema is fighting
            the document model
          </strong>
          . MongoDB rewards designs where the data that changes together lives together; routine
          multi-document transactions are the smell of a relational schema transplanted into
          collections. Fix the schema before reaching for the escape hatch.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Sharding: splitting the data across machines">
        <p>
          When one replica set can&apos;t hold the data or absorb the writes, MongoDB shards: the
          collection is split into chunks by a <strong>shard key</strong>, and each chunk lives on
          one shard (each shard is itself a replica set). The app never talks to shards directly —
          it connects to <strong>mongos</strong>, a stateless router that consults the{' '}
          <strong>config servers</strong> (a small replica set holding the chunk-to-shard map) and
          forwards each query to the right place. Routing is transparent: your queries don&apos;t
          change syntactically. What changes is the performance model, and it hinges on one thing:{' '}
          <strong>whether the query includes the shard key</strong>. A filter on the shard key is a{' '}
          <strong>targeted query</strong> — mongos sends it to exactly one shard. A filter without
          it is <strong>scatter-gather</strong> — mongos broadcasts to every shard, waits for all of
          them, and merges. One slow shard makes the whole query slow, and your cluster&apos;s
          headroom stops growing with shard count. In a sharded world, the shard key must appear in
          essentially every hot query, or you&apos;ve bought N machines to run one machine&apos;s
          workload N times.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// Targeted — mongos routes to exactly ONE shard:
db.events.find({ user_id: 1234, type: "reading" })

// Scatter-gather — no shard key in the filter, ALL shards hit:
db.events.find({ surah: 18 })   // broadcast, merge, hope`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Choosing a shard key — the decision you make once">
        <p>
          The shard key is close to permanent — resharding a live collection is a migration project,
          so this decision deserves paranoia. Three properties matter. <strong>Cardinality</strong>:
          many distinct values. A key like <code>status</code> with five values can only ever split
          into five groups — a hard ceiling on distribution. <strong>Frequency</strong>: no single
          value should dominate; if one celebrity user owns 40% of the documents, the shard holding
          them melts regardless of key choice.{' '}
          <strong>And the trap that catches everyone: monotonically increasing keys.</strong> Shard
          by <code>created_at</code> or a bare <code>ObjectId</code> and every new document has the
          highest key value so far — meaning every insert lands in the last chunk, on one shard. You
          built a 6-shard cluster and 100% of writes hit shard 6, which is now a{' '}
          <strong>hot shard</strong> doing all the work while five machines idle. Escape hatches: a{' '}
          <strong>hashed shard key</strong> (<code>{`{ user_id: "hashed" }`}</code>) scatters writes
          evenly but turns range queries on that key into scatter-gather; a{' '}
          <strong>compound key</strong> like <code>{`{ user_id: 1, created_at: 1 }`}</code> gets
          cardinality from the first field and keeps per-user time-range queries targeted. For a
          Quran app&apos;s reading events — always queried per user — <code>user_id</code> hashed or
          compound is the natural pick: writes spread across shards, and every streak computation
          stays targeted.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Shard key candidates for an events collection — what each one costs"
        columns={['Candidate key', 'Write distribution', 'Query behavior']}
        rows={[
          [
            '{ created_at: 1 }',
            'Terrible — monotonic, every insert hits the newest chunk on one shard (hot shard)',
            'Time-range queries targeted, but per-user queries scatter-gather',
          ],
          [
            '{ status: 1 }',
            'Terrible — 3–5 distinct values, hard ceiling on how finely data can split',
            'Almost everything scatter-gathers; some values dominate whole shards',
          ],
          [
            '{ user_id: "hashed" }',
            'Excellent — hash scatters even sequential IDs uniformly across shards',
            'Per-user equality queries targeted; range scans over user_id become scatter-gather',
          ],
          [
            '{ user_id: 1, created_at: 1 }',
            'Good — if user IDs are well distributed; heavy single users can still skew chunks',
            'Per-user and per-user-time-range queries both targeted — best for user-centric reads',
          ],
        ]}
      />

      <ConceptBlock title="When to shard — later than you think">
        <p>
          Sharding is the last rung, same as it was for Postgres in{' '}
          <Link href="/learn/databases/scaling" className="text-primary underline">
            Scaling Databases
          </Link>
          , and for the same reason: it charges permanent rent. Config servers and mongos to
          operate, shard-key discipline in every query, chunk balancing to monitor, and no cheap way
          back. Before sharding, exhaust the ladder: <strong>vertical scaling</strong> first —
          MongoDB is mostly RAM-bound, and doubling RAM so the working set fits in the WiredTiger
          cache is often the whole fix. Then <strong>read scaling</strong> — add secondaries and
          route read-heavy workloads at them with <code>secondaryPreferred</code>. Then{' '}
          <strong>tiering</strong> — get cold data out of the hot working set (next section), which
          shrinks what needs to fit in RAM at all. Shard only when one of three walls is real: write
          throughput exceeds what one primary can absorb, data size exceeds one server&apos;s disk,
          or the working set exceeds RAM <em>after</em> indexes and tiering are already right. If
          you shard before that, you&apos;ve converted a hardware problem into a permanent
          distributed-systems problem.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Hot / warm / cold tiering: stop paying NVMe prices for 2023's data">
        <p>
          Append-heavy collections grow forever. A Quran reading app logging a reading event per
          page view accumulates tens of millions of events per year — and the access pattern is
          brutally skewed: this week&apos;s events power streaks and dashboards and are queried
          constantly; events from two years ago are touched almost never. Yet they sit in the same
          collection, on the same NVMe disks, inflating every index and competing for the same RAM.
          Hot storage costs roughly 100× what cold storage does; keeping everything hot means paying
          100× rates for data nobody reads. The fix is <strong>tiering</strong>: last 90 days in the
          hot <code>events</code> collection with full indexes; 90 days to 2 years in{' '}
          <code>events_warm</code> on cheaper disks with only a <code>user_id + date</code> index;
          older data exported to object storage. Crucially, design hot-path queries to be{' '}
          <strong>bounded to the hot tier</strong> — streak computation should only ever need recent
          events, so it never touches warm data at all. On Atlas, Online Archive does the migration
          automatically off a date field; self-hosted, it&apos;s a nightly batch job:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// Nightly job: move events older than 90 days to the warm collection
db.events.aggregate([
  { $match: { created_at: { $lt: ninetyDaysAgo } } },
  { $merge: { into: "events_warm", whenMatched: "keepExisting" } }
])
// ...then delete them from hot (in throttled batches, not one giant deleteMany)
db.events.deleteMany({ created_at: { $lt: ninetyDaysAgo } })`}</pre>
        <p>
          Variants of the same idea: <strong>time-partitioned collections</strong> (
          <code>events_2026_06</code>, <code>events_2026_05</code>, …) where the app picks the
          collection by date and dropping an old month is a single <code>drop()</code> instead of a
          mass delete; or <strong>tag-aware replica set members</strong> — a hot member on NVMe and
          a warm member on HDD, with tag-based read preferences steering recent queries to the fast
          node. Whichever mechanism, the principle is the same one behind Postgres partitioning: the
          data you query constantly should be small, hot, and heavily indexed; everything else
          should be cheap.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Change streams: the database taps you on the shoulder">
        <p>
          Because every write already flows through the oplog for replication, MongoDB can let you
          subscribe to it: <strong>change streams</strong>. Call <code>watch()</code> on a
          collection (or database, or cluster) and you get a cursor that yields every insert,
          update, and delete as it happens — optionally filtered through an aggregation pipeline. No
          polling loop, no &quot;check for new rows every 5 seconds&quot; cron job:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`async def watch_events():
    pipeline = [{"$match": {"operationType": "insert"}}]
    async with db.events.watch(pipeline) as stream:
        async for change in stream:
            await process_new_event(change["fullDocument"])`}</pre>
        <p>
          The use cases are the glue code of every real system: <strong>cache invalidation</strong>{' '}
          (a document changed → delete its Redis key, so invalidation can&apos;t be forgotten in
          some code path), <strong>real-time feeds</strong> (new message → push notification),
          syncing to Elasticsearch, audit logging, and <strong>outbox-ish event publishing</strong>{' '}
          — the write to the collection <em>is</em> the event, and the change-stream consumer
          publishes it downstream, so you never have the &quot;wrote to the DB but the publish
          failed&quot; dual-write inconsistency. The production-critical detail is the{' '}
          <strong>resume token</strong>: every change carries one (
          <code>change[&quot;_id&quot;]</code>). Persist it after processing each event, and when
          your consumer crashes and restarts, pass <code>resume_after=saved_token</code> to{' '}
          <code>watch()</code> — the stream replays from exactly where you stopped, as long as the
          oplog still holds that history. Skip this and every consumer restart silently drops
          whatever changed while it was down; that&apos;s the bug you find weeks later as
          mysteriously stale caches.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Schema migrations without ALTER TABLE">
        <p>
          In Postgres, changing a schema means a migration file and an <code>ALTER TABLE</code> —
          the database enforces the new shape everywhere at once (with the locking care you learned
          in{' '}
          <Link href="/learn/databases/migrations" className="text-primary underline">
            the migrations lesson
          </Link>
          ). MongoDB has no <code>ALTER TABLE</code> because it has no table-level schema: documents
          in one collection can have different shapes simultaneously. That&apos;s the feature — and
          the trap. Nothing forces old documents to update, so without discipline your collection
          becomes archaeological strata of every shape it&apos;s ever had. The discipline: put a{' '}
          <code>schema_version</code> field on every document from day one, and pick a migration
          strategy per change. <strong>Additive changes are free</strong> — a new optional field
          just appears on new documents, and the app defaults it when missing. Renames, type
          changes, and restructures are where strategy matters. <strong>Lazy migration</strong> is
          the default: new writes use the new shape; reads that encounter an old document upgrade it
          in place and save it back, so the collection migrates itself along the hot path:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`async def get_streak(user_id: int):
    doc = await db.streaks.find_one({"user_id": user_id})
    if doc is None:
        return None
    # v1 docs have no timezone — upgrade on read
    if "timezone" not in doc:
        doc["timezone"] = "UTC"
        await db.streaks.update_one(
            {"_id": doc["_id"]},
            {"$set": {"timezone": "UTC", "schema_version": 2}},
        )
    return doc`}</pre>
        <p>
          Lazy migration never finishes on its own — documents nobody reads stay old forever — so
          pair it with a <strong>proactive background migration</strong>: a throttled batch job that
          finds <code>{`{ schema_version: { $ne: 2 } }`}</code>, bulk-updates a thousand at a time,
          sleeps between batches, and can be killed and resumed safely. For <strong>renames</strong>{' '}
          (the high-risk change), use <strong>dual-write</strong>: phase 1 writes both{' '}
          <code>streak</code> and <code>current_streak</code> while reads use the old field; phase 2
          flips reads to the new field; phase 3 stops writing the old field and <code>$unset</code>s
          it everywhere. Each phase deploys independently and rolls back cleanly. For wholesale
          restructures too big to migrate in place, do a <strong>blue-green collection swap</strong>
          : build <code>streaks_v2</code> with a copy job, dual-write during the copy, then{' '}
          <code>renameCollection</code> — atomic within a database — and drop the old one. SQL gives
          you enforcement and makes you pay in locks; MongoDB gives you flexibility and makes you
          pay in discipline.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Security hardening: the checklist that keeps you off the news">
        <p>
          MongoDB&apos;s early reputation for breach headlines came from one default: it used to
          listen on the network <strong>with authentication disabled</strong>. Thousands of
          databases were scraped and ransomed by people running a port scanner. Every item below is
          cheap; skipping any of them is how a Quran app&apos;s user emails end up in a public
          paste. Run the list against your cluster:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# MongoDB security hardening checklist

[ ] Auth ON: security.authorization: enabled in mongod.conf —
    it is NOT the default on self-hosted installs
[ ] RBAC, least privilege: app user gets readWrite on its own db only.
    Never root, never dbOwner. Separate read-only user for analytics.
[ ] TLS everywhere: net.tls.mode: requireTLS — credentials and data
    never cross the wire in plaintext
[ ] Bind to specific IPs: net.bindIp: 127.0.0.1,10.0.1.5 —
    NEVER 0.0.0.0 in production; firewall port 27017 to app servers only
    (on Atlas: private endpoints / VPC peering, never allowlist 0.0.0.0/0)
[ ] Encryption at rest: WiredTiger encryption (Enterprise), LUKS disk
    encryption self-hosted, or Atlas (on by default)
[ ] Field-level encryption exists for PII: the client encrypts SSNs /
    payment fields before they reach the server — even a fully
    compromised mongod never sees plaintext
[ ] Connection strings in env vars, never hardcoded; rotate credentials`}</pre>
        <p>
          The RBAC line deserves emphasis because it&apos;s the one teams skip: if your API server
          connects as an admin, then any injection or dependency compromise in the app is a full
          database compromise. <code>readWrite</code> on one database bounds the blast radius. The
          same defense-in-depth thinking from{' '}
          <Link href="/learn/databases/database-security" className="text-primary underline">
            Database Security
          </Link>{' '}
          applies wholesale — MongoDB just gives you more insecure defaults to fix.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'A replica set is one primary plus oplog-tailing secondaries with automatic elections — it buys availability and read scaling, never write scaling.',
          'Write concern is per-workload durability: w=1 acks can vanish in a failover rollback; w="majority" survives any election. Telemetry gets w=1, money gets w="majority", j=true.',
          'Secondary reads can miss your own just-committed write — pin read-after-write paths to the primary or use causal sessions.',
          'Single-document updates are atomic for free; multi-document transactions cost 2–10× and, if they are routine, mean your schema is fighting the document model.',
          'Shard only after vertical scaling, read scaling, and tiering are exhausted — and choose a high-cardinality, non-monotonic shard key that appears in every hot query, because a monotonic key sends 100% of writes to one hot shard and resharding is a migration project.',
          'Tier append-heavy data: hot (90 days, full indexes) → warm (cheap disks, minimal indexes) → cold (object storage), and bound hot-path queries to the hot tier.',
          'Change streams turn the oplog into an event feed — cache invalidation, real-time notifications, outbox-style publishing — but persist resume tokens or every consumer restart silently drops changes.',
          'No ALTER TABLE means migration discipline lives in your code: schema_version from day one, lazy + background migration for adds, dual-write phases for renames, blue-green collection swap for restructures.',
          'Security is a checklist, not a feeling: auth on, least-privilege RBAC, TLS, bind to private IPs (never 0.0.0.0), encryption at rest, field-level encryption for PII.',
        ]}
      />

      <PracticeLab
        title="MongoDB at Scale"
        intro="Design exercises — reason on paper first, then check against the solution. A local mongosh (docker run --rm -p 27017:27017 mongo) is enough to try the commands, though the judgment calls are the real exercise."
        exercises={[
          {
            prompt:
              'Pick a write concern for each of three writes in a Quran reading app, and justify each in one sentence: (a) a reading event logged on every page view, ~2,000/sec at peak; (b) a donation payment record; (c) a user changing their notification preferences.',
            hint: 'Ask per write: what does it cost if this exact write disappears in a primary failover? And how many of these happen per second?',
            solution:
              '(a) Reading events: w=1.\n    2,000/sec — the majority round-trip on every insert costs real\n    throughput, and losing ~a second of page views in a rare failover\n    changes no streak meaningfully. Cheap, lossy-tolerant telemetry.\n\n(b) Donation record: w="majority", j=true.\n    An acked donation that vanishes is money the user sent and you\n    lost track of — refund disputes, accounting gaps, trust damage.\n    Pay the milliseconds; the ack must mean "durable across failover\n    AND power loss".\n\n(c) Notification preferences: w="majority" (j optional).\n    Low volume, so the latency cost is irrelevant — and a user whose\n    "stop notifying me" toggle silently reverts files a complaint.\n    When writes are rare, majority is effectively free; default to it.',
            explanation:
              'The pattern: write concern is chosen per operation, not per cluster. High-volume, individually-worthless writes buy throughput with w=1; anything a user or an accountant would miss gets majority. The third case is the subtle one — teams reflexively use w=1 everywhere, but majority only costs when volume is high, so low-volume writes should default safe.',
          },
          {
            prompt:
              'You are sharding a messages collection for a chat feature: fields are conversation_id, sender_id, sent_at, body. The hot queries are "load the latest 50 messages in a conversation" and "append a message to a conversation". Choose a shard key and justify it — and explain why { sent_at: 1 } and { sender_id: 1 } both fail.',
            hint: 'Which field appears in every hot query? Then check the three properties: cardinality, frequency, monotonicity.',
            solution:
              'Choose: { conversation_id: 1, sent_at: 1 } (or conversation_id hashed\nif conversation IDs are themselves monotonic, e.g. ObjectIds).\n\nWhy it works:\n- Every hot query filters by conversation_id → always targeted,\n  one shard per query.\n- conversation_id has high cardinality (millions of conversations)\n  and no single value dominates (even a busy group chat is a sliver\n  of total volume).\n- sent_at as the second field keeps "latest 50 in this conversation"\n  a tight range read within one chunk range.\n\nWhy the others fail:\n- { sent_at: 1 }: monotonically increasing — every new message has\n  the highest sent_at so far, so ALL writes land in the last chunk\n  on one shard. A 6-shard cluster where 5 shards idle. Also: loading\n  a conversation filters by conversation_id, not time → scatter-gather\n  on the hottest read.\n- { sender_id: 1 }: reads filter by conversation, not sender, so\n  "load conversation" broadcasts to every shard. Decent write\n  distribution, wrong for the read pattern.',
            explanation:
              'The shard key must serve the query pattern first — distribution is necessary but not sufficient. sender_id distributes writes fine and still fails because the dominant read cannot target. And any purely time-based key hits the monotonic hot-shard trap regardless of workload. Compound keys are how you get both: cardinality and targeting from the first field, range locality from the second.',
          },
          {
            prompt:
              'Design a lazy migration for renaming streak to current_streak in a streaks collection with 40M documents, with zero downtime and old app instances still running during the deploy. List the phases, what each deploy changes, and what could go wrong if you skip a phase.',
            hint: 'A rename is a breaking change — pure lazy migration is not enough while old readers exist. Combine dual-write phases with a read shim, and finish with a background cleanup.',
            solution:
              'Phase 1 — deploy: write BOTH fields, read old.\n  update: { $set: { streak: v, current_streak: v } }\n  Old instances (write streak only, read streak) coexist safely.\n\nPhase 2 — deploy: read new with fallback, still write both.\n  value = doc.get("current_streak", doc.get("streak"))\n  Lazy upgrade on read: if current_streak missing, $set it from\n  streak and stamp schema_version: 2.\n\nPhase 3 — background job: migrate the long tail.\n  Batch 1,000 docs at a time matching\n  { current_streak: { $exists: false } }, bulk_write, sleep 100ms,\n  repeat until zero. Resumable and kill-safe by construction.\n\nPhase 4 — deploy: write only current_streak; then cleanup:\n  db.streaks.updateMany(\n    { streak: { $exists: true } }, { $unset: { streak: "" } })\n\nSkip Phase 1 → old instances still writing streak produce documents\nthe new read path (after Phase 4) cannot see: silently reset streaks.\nSkip Phase 3 → never-read documents keep the old field forever and\nthe Phase 4 cleanup is the only migrator — as one giant unthrottled\nupdateMany against 40M docs, hammering production.',
            explanation:
              'Renames are the highest-risk MongoDB migration because nothing in the database enforces either shape — safety comes entirely from sequencing deploys so every running app version can read every document shape that exists at that moment. The invariant to check at each phase: "can every live reader handle every live writer\'s output?" Dual-write makes that true during the transition; the background job bounds how long the transition lasts.',
          },
          {
            prompt:
              'Sketch a change-stream consumer that invalidates Redis cache keys whenever a document in the users collection is updated or deleted (key pattern user:<user_id>). It must survive crashes without missing invalidations. Identify the failure mode if you store the resume token BEFORE deleting the Redis key.',
            hint: 'watch() with a pipeline filtering operationType; persist change["_id"] as the resume token — but think hard about whether you save it before or after doing the work.',
            solution:
              'async def invalidate_user_cache():\n    state = await db.consumer_state.find_one(\n        {"consumer": "user_cache_invalidator"})\n    kwargs = {}\n    if state and state.get("resume_token"):\n        kwargs["resume_after"] = state["resume_token"]\n\n    pipeline = [{"$match": {\n        "operationType": {"$in": ["update", "delete", "replace"]}}}]\n\n    async with db.users.watch(pipeline, **kwargs) as stream:\n        async for change in stream:\n            user_id = change["documentKey"]["_id"]\n            await redis.delete(f"user:{user_id}")     # work FIRST\n            await db.consumer_state.update_one(        # token AFTER\n                {"consumer": "user_cache_invalidator"},\n                {"$set": {"resume_token": change["_id"]}},\n                upsert=True,\n            )\n\nFailure mode of token-before-work: crash after saving the token but\nbefore redis.delete → on restart the stream resumes PAST that change.\nThe invalidation is lost forever and the cache serves stale user data\nuntil its TTL (if any) expires. Work-then-token flips this to at-least-\nonce: a crash between the two re-deletes an already-deleted key on\nrestart — which is harmless, because cache invalidation is idempotent.',
            explanation:
              'This is the generic exactly-once-vs-at-least-once decision every stream consumer faces. Since deleting a cache key twice is free, you choose at-least-once by persisting the token only after the side effect. The same skeleton with a non-idempotent side effect (sending an email) would need dedup instead. Note also why change streams beat app-level invalidation: every write path — admin scripts, bulk updates, other services — flows through the oplog, so nothing can forget to invalidate.',
          },
          {
            prompt:
              'Your Quran app logs one document per reading event: 60M events accumulated, growing 4M/month, all in one events collection on NVMe. Streaks and dashboards only ever query the last 90 days. Design a tiering scheme: what lives where, which indexes each tier keeps, how data moves, and what you must verify about queries before flipping it on.',
            hint: 'Three tiers, a nightly batch mover, minimal indexes on warm — and grep the codebase for any query that spans tiers.',
            solution:
              'Tiers:\n- events (hot): last 90 days ≈ 12M docs on NVMe. Full index set:\n  { user_id: 1, created_at: -1 }, { type: 1, created_at: -1 }, etc.\n- events_warm: 90 days–2 years on HDD-class storage. One index only:\n  { user_id: 1, created_at: -1 } (per-user history lookups).\n- Older than 2 years: exported to object storage (or Atlas Online\n  Archive with created_at > 90d criteria doing hot→archive itself).\n\nMover (nightly, off-peak):\n  db.events.aggregate([\n    { $match: { created_at: { $lt: ninetyDaysAgo } } },\n    { $merge: { into: "events_warm", whenMatched: "keepExisting" } }\n  ])\n  then delete from hot in throttled batches (e.g. 10k per loop with\n  a sleep), never one 4M-doc deleteMany during traffic.\n  $merge + keepExisting makes the job idempotent — a crashed run\n  re-runs safely.\n\nVerify before flipping:\n- Every hot-path query (streaks, dashboards) has a created_at bound\n  ≥ ninetyDaysAgo — anything unbounded now silently returns partial\n  results from the hot collection alone.\n- Any per-user "full history" feature must explicitly union hot +\n  warm (query both, merge in app).\n- The hot working set (~12M docs + indexes) now fits WiredTiger\n  cache — the actual payoff to measure.',
            explanation:
              'Tiering is the document-store analogue of dropping old Postgres partitions: bound the hot working set instead of letting one collection grow forever. The dangerous step is not the mover — it is queries that implicitly assumed all data lived in one collection. Splitting collections turns those into silent wrong answers, not errors, which is why the query audit comes before the first migration run.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A payment service writes with w=1 for speed. During a failover, several acknowledged payment records disappear. The team is confused: MongoDB acknowledged the writes. What happened?',
            options: [
              'The oplog overflowed and dropped the operations before secondaries could read them',
              'w=1 acknowledges after only the primary applies the write — the primary crashed before replicating, the new primary never had those writes, and the old primary rolled them back on rejoining',
              'The driver retried the writes on the new primary but the retries were deduplicated',
            ],
            answer: 1,
            explanation:
              'This is exactly the w=1 data-loss window: an ack means "the primary has it", not "the replica set has it". Writes that never reached a majority cannot survive an election — the rejoining old primary rolls them back to stay consistent with the new one. Payments needed w="majority" (and j=true): the ack then guarantees any electable primary already holds the write.',
          },
          {
            question:
              'You shard a 500M-document events collection by { created_at: 1 } across 8 shards. Write throughput does not improve at all, and one shard runs at 100% while seven idle. Why?',
            options: [
              'The balancer has not finished distributing existing chunks yet — throughput improves once it catches up',
              'created_at is monotonically increasing, so every new document has the highest key value and routes to the last chunk — all inserts hit one hot shard regardless of shard count',
              'Range-based shard keys always bottleneck; only hashed keys can distribute writes',
            ],
            answer: 1,
            explanation:
              'The monotonic-key trap: with a range-sharded increasing key, "the newest chunk" is always on exactly one shard, and every insert is the newest. Balancing existing chunks cannot fix it — new writes still chase the maximum. The fix is a hashed key or a compound key led by a high-cardinality, non-monotonic field like user_id. Option 3 overcorrects: range keys are fine when the leading field is not monotonic.',
          },
          {
            question:
              'After sharding by { user_id: "hashed" }, per-user queries are fast, but the admin dashboard query db.events.find({ type: "donation", created_at: { $gt: lastWeek } }) got slower than before sharding. Why?',
            options: [
              'Hashed shard keys disable secondary indexes on other fields',
              'The query has no user_id, so mongos scatter-gathers it to all shards and merges — it now pays cross-shard coordination on top of the original work, and one slow shard delays the whole result',
              'The config servers are the bottleneck for range queries on non-key fields',
            ],
            answer: 1,
            explanation:
              "Any query without the shard key broadcasts to every shard. Each shard still uses its local indexes (option 1 is false), but the query now costs max(slowest shard) plus a merge, instead of one node's indexed read. This is the sharding tax: infrequent admin queries can eat it, but if a hot query cannot include the shard key, the key is wrong — or that workload belongs on a separate analytics path.",
          },
          {
            question:
              'A code review finds that nearly every service method in a MongoDB codebase opens a multi-document transaction — updating a user document, their stats document, and a settings document together. Performance is poor. What is the deeper problem?',
            options: [
              'Transactions need a larger connection pool to perform well',
              'The schema is fighting the document model: data that always changes together is split across documents like relational tables. Embedding stats and settings in the user document would make the updates single-document — atomic for free, no transactions',
              'Multi-document transactions require a sharded cluster to be efficient',
            ],
            answer: 1,
            explanation:
              "Transactions since 4.0 are real, but at 2–10× write overhead they are an escape hatch for exceptional cross-document invariants (transfers, order+inventory) — not the default write path. Routine transactions everywhere are the signature of a relational schema transplanted into collections. MongoDB's unit of atomicity is the document; schema design should put co-changing data in one document so most writes need no transaction at all.",
          },
          {
            question:
              'You need to rename streak to current_streak across 40M documents with zero downtime, while old and new app versions run side by side during the deploy. Which approach is safe?',
            options: [
              'Run db.streaks.updateMany({}, { $rename: { streak: "current_streak" } }) during a low-traffic window, then deploy the new code',
              'Deploy code that writes both fields while reading the old one; then flip reads to the new field with a fallback; migrate stragglers with a throttled background job; finally stop writing the old field and $unset it',
              'Just deploy code that reads current_streak with a fallback to streak — documents will migrate themselves lazily and nothing else is needed',
            ],
            answer: 1,
            explanation:
              "Option 1 breaks running old code the instant the rename lands — old readers look up streak and find nothing (and a 40M-doc updateMany hammers production). Option 3 has no writer discipline: old instances keep writing only streak, and documents nobody reads never migrate, leaving mixed shapes forever. Dual-write with phased cutover is the rename playbook: at every moment, every live reader can handle every live writer's output, and the background job bounds the transition.",
          },
          {
            question:
              'A change-stream consumer invalidates Redis keys when user documents change. It saves the resume token to MongoDB as soon as each change arrives, then deletes the Redis key. After a crash and restart, some users see stale profiles for hours. Why?',
            options: [
              'The resume token expired because the consumer was down too long',
              'It persisted the token before doing the work: a crash between saving the token and deleting the key makes the stream resume past that change on restart — the invalidation is skipped permanently',
              'Change streams do not emit update events unless fullDocument lookup is enabled',
            ],
            answer: 1,
            explanation:
              'Token-then-work gives at-most-once processing: any crash in the gap loses that event forever. Work-then-token gives at-least-once — a crash re-processes the last change, which for an idempotent operation like deleting a cache key is completely harmless. Always persist the resume token after the side effect when the side effect is idempotent. Option 1 describes a real but different failure (oplog rolling past the token), which produces an error on resume, not silent skips.',
          },
          {
            question:
              'A security scan finds your self-hosted MongoDB reachable from the internet on port 27017, running with defaults. Which single fact makes this a likely full data breach rather than a mere misconfiguration?',
            options: [
              'Self-hosted MongoDB does not enable authentication by default — an internet-reachable default install lets anyone connect and read every collection with no credentials at all',
              'Port 27017 is a well-known port, so attackers can fingerprint the server version',
              'Without TLS, an attacker on the network path could sniff query traffic',
            ],
            answer: 0,
            explanation:
              'Options 2 and 3 are real but secondary — they require effort or position. No auth plus public bind means a port scanner and a mongosh one-liner dumps the database; this exact combination powered the mass MongoDB ransom incidents. The fix stack: authorization: enabled, bindIp to private interfaces (never 0.0.0.0), firewall 27017 to app servers only, least-privilege app user, then TLS and encryption at rest on top.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
