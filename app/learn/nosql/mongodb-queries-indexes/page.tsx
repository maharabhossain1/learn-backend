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
  title: 'Queries, Aggregation & Indexes',
  description:
    'MongoDB query mechanics that survive production: atomic update operators, the aggregation pipeline as Unix pipes, the ESR rule for compound indexes, covered queries, reading explain(), and cursor pagination that stays fast at page 50,000.',
};

export default function MongodbQueriesIndexesPage() {
  return (
    <article>
      <LessonHeader
        section="NoSQL & MongoDB · 03"
        title="Queries, Aggregation & Indexes"
        intro="You know how to model documents. Now the workload arrives: a Quran reading app logging millions of reading_events, a streaks collection updated on every session, dashboards aggregating weekly stats, and a feed that must paginate without falling over. This lesson is the query-side survival kit — atomic updates instead of document replacement, the aggregation pipeline treated like Unix pipes, compound indexes ordered by the ESR rule, and the explain() output that tells you whether any of it actually worked."
      />

      <ConceptBlock title="CRUD essentials — and why replace_one is a trap">
        <p>
          The four verbs are <code>insert_one</code> / <code>insert_many</code>, <code>find</code> /{' '}
          <code>find_one</code>, <code>update_one</code> / <code>update_many</code>, and{' '}
          <code>delete_one</code> / <code>delete_many</code>. The decision that separates production
          code from tutorial code is <em>how you update</em>. The tutorial pattern — read the
          document, mutate it in application code, write the whole thing back with{' '}
          <code>replace_one</code> — has two failure modes. First, it&apos;s a <strong>race</strong>
          : two sessions read <code>total_days: 41</code>, both add one, both write 42, and a day of
          reading vanishes. Second, replacement <strong>churns every index</strong> on the
          collection: MongoDB compares the old and new document, and every indexed field that
          appears changed — even fields you didn&apos;t touch, if their bytes moved — triggers index
          maintenance. Atomic update operators fix both:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# Bad — read-modify-write race + full document replacement
doc = await streaks.find_one({"user_id": 1234})
doc["current_streak"] += 1
doc["total_days"] += 1
await streaks.replace_one({"user_id": 1234}, doc)

# Good — one atomic round trip, only touched fields update
await streaks.update_one(
    {"user_id": 1234},
    {
        "$set":  {"last_read_at": now},
        "$inc":  {"current_streak": 1, "total_days": 1},
        "$max":  {"longest_streak": new_streak},   # only writes if larger
        "$push": {"history": {"$each": [entry], "$slice": -30}},  # keep last 30
    },
)`}</pre>
        <p>
          The operators worth memorizing: <code>$set</code> / <code>$unset</code> for fields,{' '}
          <code>$inc</code> / <code>$mul</code> / <code>$min</code> / <code>$max</code> for numbers,
          and <code>$push</code> / <code>$addToSet</code> / <code>$pull</code> / <code>$pop</code>{' '}
          for arrays. Each executes atomically on the server — the increment happens where the data
          lives, so concurrent sessions can&apos;t clobber each other. <code>$max</code> is the
          quiet hero for streaks: &quot;update longest_streak only if the new value is bigger&quot;
          is one operator instead of a read, a comparison, and a racy write. Reach for{' '}
          <code>replace_one</code> only when you genuinely mean &quot;discard everything and start
          over&quot; — which is almost never.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The aggregation pipeline — stages flow like Unix pipes">
        <p>
          <code>find()</code> filters and sorts; it cannot group, join, or compute. For anything
          analytical, MongoDB gives you the <strong>aggregation pipeline</strong>: an array of
          stages where each stage receives the documents the previous stage emitted, exactly like{' '}
          <code>cat access.log | grep 500 | sort | uniq -c | head</code>. Once that mental model
          clicks, aggregations stop being scary JSON and become a pipeline you read top to bottom.
          The core stages: <code>$match</code> filters (WHERE), <code>$group</code> aggregates
          (GROUP BY), <code>$project</code> reshapes documents (SELECT columns), <code>$sort</code>{' '}
          and <code>$limit</code> do what they say, <code>$unwind</code> explodes an array field
          into one document per element, and <code>$lookup</code> is a left join against another
          collection. Here is a real one — the weekly stats card in a Quran reading app, computed
          over <code>reading_events</code>:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`db.reading_events.aggregate([
  // Stage 1: filter to this user's events in the last 7 days
  { $match: {
      user_id: 1234,
      timestamp: { $gte: weekStart, $lte: weekEnd }
  }},
  // Stage 2: group by surah — sum verses, count sessions
  { $group: {
      _id: "$surah_slug",
      verses_read:   { $sum: "$verse_count" },
      session_count: { $sum: 1 },
      last_read:     { $max: "$timestamp" }
  }},
  // Stage 3: reshape — rename _id, drop noise
  { $project: {
      surah: "$_id", verses_read: 1,
      session_count: 1, last_read: 1, _id: 0
  }},
  // Stage 4: most-read first, top 10
  { $sort: { verses_read: -1 } },
  { $limit: 10 }
])`}</pre>
        <p>
          And a harder one: batch streak calculation. To compute reading streaks you need, per user,
          the distinct calendar dates they read on — which means grouping twice, first by (user,
          date) to dedupe multiple sessions per day, then by user to collect the dates:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`db.reading_events.aggregate([
  { $match: { user_id: { $in: batch_user_ids } } },
  // Pass 1: one doc per (user, calendar date) — dedupes 5 sessions
  // on the same day into a single active date
  { $group: {
      _id: {
        user_id: "$user_id",
        date: { $dateToString: {
          format: "%Y-%m-%d",
          date: "$timestamp",
          timezone: "$timezone"   // streaks break at the USER's midnight
        }}
      }
  }},
  // Pass 2: collect active dates per user
  { $group: {
      _id: "$_id.user_id",
      active_dates: { $push: "$_id.date" }
  }}
])
// Walk active_dates in application code to find consecutive runs.`}</pre>
        <p>
          Note the <code>timezone</code> field in the date conversion: a streak that breaks at UTC
          midnight instead of the user&apos;s midnight is a bug report waiting to happen — a user in
          Dhaka who reads at 11 PM and again at 7 AM read on two consecutive local days, not one UTC
          day.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pipeline optimization: filter early, shrink early">
        <p>
          The rules all follow from one fact:{' '}
          <strong>indexes can only help the stages at the front of the pipeline.</strong> Once
          documents have flowed through a <code>$group</code> or <code>$project</code>, they&apos;re
          transformed in-memory objects — no index on the collection can touch them. So: put{' '}
          <code>$match</code> <strong>first</strong>, where it can use an index to select 4,000
          documents instead of streaming 40 million into stage two. A <code>$sort</code> that
          immediately follows an indexed <code>$match</code> can also ride the index; a{' '}
          <code>$sort</code> after a <code>$group</code> is always an in-memory sort.{' '}
          <code>$project</code> early to shrink documents — if the pipeline only needs three fields,
          don&apos;t carry a 40 KB document with an embedded bookmarks array through five stages.{' '}
          <code>$limit</code> right after <code>$sort</code> lets MongoDB keep a top-N heap instead
          of sorting everything. And <code>$lookup</code> is the expensive stage — always{' '}
          <code>$match</code> down to the smallest possible set <em>before</em> joining, never
          after. If a big aggregation dies with a memory error, a stage exceeded the 100 MB
          per-stage limit — <code>allowDiskUse: true</code> lets it spill to disk, but treat that as
          a smell: the real fix is usually an earlier, tighter <code>$match</code>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Index types — one collection, eight tools">
        <p>
          Rule #1 in MongoDB is the same as Postgres: every production query&apos;s filter should
          hit an index, because a collection scan (<code>COLLSCAN</code>) over millions of documents
          is performance death. But MongoDB&apos;s index toolbox is wider than &quot;B-tree on a
          column&quot; — several of these types replace whole subsystems you&apos;d otherwise build
          by hand:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="MongoDB index types — what each one is and when to reach for it"
        columns={['Index type', 'What it does', 'When to use it']}
        rows={[
          [
            'Single field',
            'Plain B-tree on one field, ascending or descending: { user_id: 1 }',
            'The default for a field you filter or sort on alone. Direction only matters for sorts.',
          ],
          [
            'Compound',
            'One B-tree over multiple fields in a fixed order: { user_id: 1, timestamp: -1 }',
            'Queries that filter + sort on multiple fields. Order the columns by the ESR rule (next section) — order is everything.',
          ],
          [
            'Multikey',
            'Automatic when the indexed field is an array — one index entry per element',
            'Tag/array membership queries like { bookmarked_surahs: 36 }. Gotcha: a compound index may contain at most ONE multikey field.',
          ],
          [
            'Text',
            'Tokenized full-text index; queried with $text: { $search: ... }',
            'Basic keyword search. One text index per collection max — for serious search (relevance, typo tolerance), use a real search engine.',
          ],
          [
            'Wildcard',
            'Indexes all fields under a path: { "settings.$**": 1 }',
            'Documents with unpredictable field names — user-defined custom fields. Broad but heavier than a targeted index.',
          ],
          [
            'TTL',
            'Auto-deletes documents N seconds after a date field: { expireAfterSeconds: 2592000 }',
            'Sessions, OTPs, rate-limit windows, temporary events. Replaces the cleanup cron job entirely — a genuine MongoDB superpower.',
          ],
          [
            'Partial',
            'Indexes only documents matching a filter expression',
            'Hot subsets: index only { status: "active" } users. Smaller, faster, cheaper on writes — same idea as Postgres partial indexes.',
          ],
          [
            'Sparse',
            'Skips documents where the field is missing entirely',
            'Optional fields like github_id that most documents lack. Mostly superseded by partial indexes, which are more expressive.',
          ],
        ]}
      />

      <ConceptBlock title="The ESR rule — Equality, Sort, Range">
        <p>
          Compound indexes are where most MongoDB performance is won or lost, and the whole game is{' '}
          <strong>column order</strong>. The rule: fields your query matches with{' '}
          <strong>Equality</strong> come first, then the field you <strong>Sort</strong> by, then
          fields matched with a <strong>Range</strong> (<code>$gt</code>, <code>$lt</code>,{' '}
          <code>$gte</code>, <code>$in</code> with ranges). Worked example — the reading-history
          screen: &quot;this user&apos;s events, newest first, from the last 30 days&quot;:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// Query:
db.reading_events.find({
  user_id: 1234,                          // Equality
  timestamp: { $gte: thirtyDaysAgo }      // Range
}).sort({ timestamp: -1 })                // Sort

// ESR-ordered index — Equality, then Sort (which is also the range field):
db.reading_events.createIndex({ user_id: 1, timestamp: -1 })
// user_id pins one contiguous slice of the B-tree; within it, entries are
// already in timestamp order — MongoDB walks the slice and stops. No sort
// stage, docsExamined == nReturned.`}</pre>
        <p>
          Now the counterexample everyone builds once. Add a range filter on a <em>different</em>{' '}
          field — &quot;long sessions only&quot; — and order the index wrong:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// Query: user's long sessions, newest first
db.reading_events.find({
  user_id: 1234,                       // Equality
  duration_sec: { $gte: 600 }          // Range
}).sort({ timestamp: -1 })             // Sort

// BROKEN ordering — range before sort:
db.reading_events.createIndex({ user_id: 1, duration_sec: 1, timestamp: -1 })
// The range on duration_sec spans MANY duration values; within each value
// entries are timestamp-ordered, but ACROSS values they are not. MongoDB
// must collect all matches and run an in-memory SORT stage. explain()
// shows: stage: "SORT" — the index gave up on the sort.

// ESR ordering — Equality, Sort, THEN Range:
db.reading_events.createIndex({ user_id: 1, timestamp: -1, duration_sec: 1 })
// Walks the user's slice in timestamp order (sort is free), filtering
// duration as it goes. Slightly more keys examined, zero sort memory,
// and it streams — first page returns immediately.`}</pre>
        <p>
          Two more facts complete the picture. <strong>Prefix rule</strong>: an index on{' '}
          <code>{'{ a: 1, b: 1, c: 1 }'}</code> also serves queries on <code>{'{ a }'}</code> and{' '}
          <code>{'{ a, b }'}</code> — but never <code>{'{ b }'}</code> alone, so you rarely need a
          separate single-field index on a compound index&apos;s first column. And this is the same
          left-to-right B-tree logic you saw in{' '}
          <Link href="/learn/databases/indexing" className="text-primary underline">
            the Postgres indexing lesson
          </Link>{' '}
          — Postgres phrases it as &quot;equality columns first, then the sort/range column&quot;;
          MongoDB just gave the ordering a name.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Covered queries and projection discipline">
        <p>
          Projection is the habit; covered queries are the payoff. The habit:{' '}
          <strong>never fetch fields you won&apos;t use.</strong> A streaks document might carry a
          30-entry history array; if the home screen only needs two numbers, asking for the whole
          document wastes network, driver deserialization, and WiredTiger cache on every request:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# Bad — entire document, embedded history array and all
doc = await streaks.find_one({"user_id": 1234})

# Good — two integers over the wire
doc = await streaks.find_one(
    {"user_id": 1234},
    {"current_streak": 1, "longest_streak": 1, "_id": 0},
)`}</pre>
        <p>
          The payoff: when{' '}
          <strong>every field in the filter and the projection lives in one index</strong>, MongoDB
          answers from the index alone and never loads a document — a <strong>covered query</strong>
          , the fastest read the database can do. With an index on{' '}
          <code>{'{ user_id: 1, current_streak: 1 }'}</code>, the query above (minus{' '}
          <code>longest_streak</code>) shows <code>totalDocsExamined: 0</code> in explain output.
          Two things break coverage silently: forgetting <code>_id: 0</code> (the default{' '}
          <code>_id</code> isn&apos;t in your index, so MongoDB must fetch the document to get it),
          and projecting one field too many. Design the index and the projection as a pair for your
          hottest reads.
        </p>
      </ConceptBlock>

      <ConceptBlock title="explain() — the only opinion that matters">
        <p>
          Everything above is theory until <code>explain(&quot;executionStats&quot;)</code> confirms
          it. Three readings tell you almost everything:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`db.reading_events.find({ user_id: 1234, surah_slug: "al-kahf" })
  .explain("executionStats")

// 1. winningPlan stage:
//    IXSCAN  — used an index. Good.
//    COLLSCAN — scanned the whole collection. Never acceptable at scale.
//    SORT    — in-memory sort; the index did not cover your sort order.

// 2. The efficiency ratio:
//    executionStats.totalDocsExamined vs nReturned
//    Examined 40 → returned 40   → ratio 1:1, index fits the query
//    Examined 22,000 → returned 40 → index found candidates, then threw
//    away 99.8% of them — a filter field is missing from the index.

// 3. executionTimeMillis — the before/after number for your fix.

// Find offenders in production: profile queries slower than 100ms
db.setProfilingLevel(1, { slowms: 100 })
db.system.profile.find().sort({ ts: -1 }).limit(10)

// And audit dead weight — indexes nothing uses (each one is a write tax):
db.reading_events.aggregate([{ $indexStats: {} }])`}</pre>
        <p>
          The examined-vs-returned ratio is the same diagnostic you learned for Postgres in{' '}
          <Link href="/learn/databases/query-performance" className="text-primary underline">
            the query performance lesson
          </Link>{' '}
          — rows removed by filter there, <code>docsExamined</code> here; the disease is identical:
          the index narrows to a superset and the database discards the rest one document at a time.
          One MongoDB-specific stake: indexes live in the WiredTiger cache, so every index you add
          competes with your working set for RAM. Index the minimum the workload needs, and let{' '}
          <code>$indexStats</code> tell you which ones to drop.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Bulk writes and connection pooling — stop paying per round trip">
        <p>
          Two cheap wins that show up in every high-write service. First,{' '}
          <strong>bulk operations</strong>: inserting 5,000 reading events with a loop of{' '}
          <code>insert_one</code> is 5,000 network round trips; <code>bulk_write</code> is one. Pass{' '}
          <code>ordered=False</code> so the server executes operations in parallel and a single
          duplicate-key error doesn&apos;t abort the remaining 4,999 — collect the errors from the
          raised <code>BulkWriteError</code> instead. Second, <strong>connection pooling</strong>:
          the driver pools automatically, so the rule is mostly &quot;don&apos;t fight it&quot; —
          create <em>one</em> client at application startup and share it; a client per request
          rebuilds the pool every time. Then set bounds:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`from pymongo import InsertOne

# One round trip, parallel on the server, survives partial failures
ops = [InsertOne(e) for e in events]
await collection.bulk_write(ops, ordered=False)

# One client per PROCESS, created at startup:
client = AsyncIOMotorClient(
    MONGODB_URL,
    maxPoolSize=50,            # cap concurrent connections per process
    minPoolSize=5,             # keep warm connections ready
    maxIdleTimeMS=30000,       # reap idle connections after 30s
    waitQueueTimeoutMS=5000,   # fail fast instead of queueing forever
)`}</pre>
        <p>
          <code>waitQueueTimeoutMS</code> is the one people skip and regret: without it, a slow
          query that exhausts the pool makes every other request queue silently until the upstream
          load balancer times out — you want a fast, loud error instead.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pagination: skip/limit is a slow-motion outage">
        <p>
          The naive translation of SQL pagination is{' '}
          <code>find().skip((page - 1) * 20).limit(20)</code> — and it works beautifully in the
          demo, because <code>skip</code> doesn&apos;t jump anywhere.{' '}
          <strong>It walks and discards.</strong> Page 5 discards 80 documents; page 500 discards
          9,980; page 50,000 on a 10M-document collection scans a million documents to return
          twenty. Latency grows linearly with page depth, so the endpoint degrades gradually as the
          collection grows — the worst kind of failure, because it passes every test and pages you
          six months later. The fix is <strong>cursor (keyset) pagination</strong>: instead of a
          page number, the client sends back the last document it saw, and the query seeks straight
          to that position through the index — O(log n) at any depth:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Cursor pagination: the client carries the position"
        leftActor="Client"
        rightActor="API / MongoDB"
        steps={[
          {
            from: 'left',
            label: 'GET /events?limit=20',
            detail: 'First page — no cursor yet. The client just asks for the newest 20 events.',
          },
          {
            from: 'right',
            label: 'find({user_id}).sort({_id: -1}).limit(20)',
            detail:
              "The index on { user_id: 1, _id: -1 } serves this directly: walk 20 entries from the top of the user's slice, done. docsExamined: 20.",
            tone: 'accent',
          },
          {
            from: 'right',
            label: '20 events + next_cursor: "665f...c1"',
            detail:
              'The response includes the _id of the LAST document as an opaque cursor. Fewer than 20 results would mean next_cursor: null — end of feed.',
          },
          {
            from: 'left',
            label: 'GET /events?limit=20&cursor=665f...c1',
            detail:
              'The user scrolls. The client sends the cursor back — it carries the exact position, so the server needs no page math.',
          },
          {
            from: 'right',
            label: 'find({user_id, _id: {$lt: cursor}}).sort({_id: -1}).limit(20)',
            detail:
              "The $lt seeks directly to the cursor's position in the B-tree and walks 20 more entries. Page 2 and page 50,000 cost exactly the same. docsExamined: 20, every time.",
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Compare: skip(999980).limit(20)',
            detail:
              'The offset version of page 50,000: walk and discard 999,980 index entries, then return 20. Same result, ~50,000× the work — this is the request that times out during a traffic spike.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="Cursor pagination in practice — ties, cursors, and counting">
        <p>
          Sorting by <code>_id</code> works because ObjectIds are unique and roughly time-ordered.
          But the moment you sort by a field with duplicates — <code>created_at</code> at second
          precision, say — a plain <code>{'$lt: last_created_at'}</code> cursor{' '}
          <strong>skips or repeats the tied documents</strong> at the page boundary. The fix is a
          compound cursor: sort by <code>(created_at, _id)</code> and encode both in the cursor,
          with <code>_id</code> as the tiebreaker:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`async def get_page(user_id, cursor=None, limit=20):
    query = {"user_id": user_id}

    if cursor:
        last_ts, last_id = cursor
        query["$or"] = [
            {"created_at": {"$lt": last_ts}},              # strictly older
            {"created_at": last_ts,                        # tied on timestamp:
             "_id": {"$lt": ObjectId(last_id)}},           # break tie on _id
        ]

    docs = await collection.find(query).sort(
        [("created_at", -1), ("_id", -1)]
    ).limit(limit).to_list(limit)

    next_cursor = None
    if len(docs) == limit:
        next_cursor = (docs[-1]["created_at"], str(docs[-1]["_id"]))
    return docs, next_cursor

# The index must mirror filter + sort exactly:
# db.reading_events.createIndex({ user_id: 1, created_at: -1, _id: -1 })`}</pre>
        <p>
          The trade-off is honest: cursors can&apos;t jump to page 47, only forward (or backward
          with a reversed sort) — which is exactly what infinite scroll, feeds, and event logs need.
          Keep <code>skip/limit</code> for the cases it&apos;s fine: small result sets (&lt;1,000
          documents), admin tables, internal tools. Last detail — the page count.{' '}
          <code>countDocuments(filter)</code> actually runs the filter and scans the matching set:
          accurate, arbitrarily slow. <code>estimatedDocumentCount()</code> reads collection
          metadata in O(1) but takes no filter. For a user-facing feed, the right answer is usually
          neither — show &quot;20 of many&quot; with a has-more flag, or cache the count separately,
          rather than paying a full count on every page load.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Update with atomic operators ($set/$inc/$push/$max) — read-modify-write via replace_one races under concurrency and churns every index on the collection.',
          "Aggregation pipelines flow like Unix pipes: each stage consumes the previous stage's output. $match first and $project early — indexes can only help the leading stages, and $lookup should always join the smallest possible set.",
          "Order compound indexes by ESR: Equality → Sort → Range. Put a range field before the sort field and explain() shows a SORT stage — the index found the rows but couldn't deliver them in order.",
          'Project only the fields you use; when filter + projection fit inside one index, the query is covered (totalDocsExamined: 0) — the fastest read MongoDB can do. Remember _id: 0.',
          'explain("executionStats") verdicts: COLLSCAN is never acceptable at scale, and docsExamined far above nReturned means a filter field is missing from the index.',
          'skip/limit walks and discards — it degrades linearly with page depth. Cursor pagination on _id (with a created_at + _id compound cursor for ties) is O(log n) at any page, backed by an index matching filter + sort.',
          'bulk_write(ops, ordered=False) turns N round trips into one; one shared client per process with maxPoolSize and waitQueueTimeoutMS set — fail fast, never queue silently.',
        ]}
      />

      <PracticeLab
        title="Queries, Aggregation & Indexes"
        intro="Run these against a scratch instance (docker run --rm -p 27017:27017 mongo) with mongosh, or adapt to Motor/PyMongo. The scenario throughout: a Quran reading app with reading_events and streaks collections."
        exercises={[
          {
            prompt:
              'Write an aggregation on reading_events that returns daily active users for the last 30 days: one document per calendar date with the count of DISTINCT users who read that day (multiple sessions by one user count once). Sort by date ascending.',
            setup:
              '// reading_events documents look like:\n// { user_id: 1234, surah_slug: "al-kahf", verse_count: 12,\n//   timestamp: ISODate("2026-06-14T18:22:00Z") }',
            hint: 'Two $group passes: first collapse to one document per (date, user_id) to dedupe sessions, then group by date and count. $dateToString turns the timestamp into a calendar-date key.',
            solution:
              'db.reading_events.aggregate([\n  { $match: { timestamp: { $gte: thirtyDaysAgo } } },\n  // Pass 1: one doc per (date, user) — dedupes multiple sessions\n  { $group: {\n      _id: {\n        date: { $dateToString: { format: "%Y-%m-%d", date: "$timestamp" } },\n        user_id: "$user_id"\n      }\n  }},\n  // Pass 2: count distinct users per date\n  { $group: { _id: "$_id.date", dau: { $sum: 1 } } },\n  { $project: { date: "$_id", dau: 1, _id: 0 } },\n  { $sort: { date: 1 } }\n])',
            explanation:
              "The double-$group is the standard distinct-count pattern: the first pass makes (date, user) pairs unique, so the second pass's $sum: 1 counts users, not sessions. The $match leads the pipeline so an index on timestamp can prune 30 days out of years of events before any grouping happens — move it after the first $group and the pipeline reads the whole collection.",
          },
          {
            prompt:
              "A query fetches a user's long reading sessions, newest first: find({ user_id: X, duration_sec: { $gte: 600 } }).sort({ timestamp: -1 }). The existing index is { user_id: 1, duration_sec: 1, timestamp: -1 } and explain() shows an in-memory SORT stage. Fix the index using ESR and explain why the original ordering fails.",
            hint: 'Classify each field: user_id is Equality, timestamp is Sort, duration_sec is Range. Now order them E → S → R.',
            solution:
              '// Broken: Equality, RANGE, Sort — range before sort kills index ordering\n// db.reading_events.createIndex({ user_id: 1, duration_sec: 1, timestamp: -1 })\n\n// ESR fix: Equality, Sort, Range\ndb.reading_events.createIndex({ user_id: 1, timestamp: -1, duration_sec: 1 })\n\n// Verify:\ndb.reading_events.find(\n  { user_id: 1234, duration_sec: { $gte: 600 } }\n).sort({ timestamp: -1 }).explain("executionStats")\n// winningPlan should show IXSCAN with no SORT stage above it',
            explanation:
              "In the broken index, the $gte on duration_sec selects a range spanning many distinct durations; entries are timestamp-ordered only within each duration value, not across them, so MongoDB must buffer all matches and sort in memory. With ESR ordering, the index walks the user's entries already in timestamp order and filters duration_sec during the walk — a few extra keys examined, zero sort memory, and results stream immediately.",
          },
          {
            prompt:
              'Diagnose this explain() output and state (a) what is wrong, (b) the one-line fix, and (c) what the stats should look like afterwards.',
            setup:
              '// Query: db.reading_events.find({ user_id: 1234, surah_slug: "al-mulk" })\n// explain("executionStats") excerpt:\n// winningPlan.stage: "FETCH"\n//   inputStage.stage: "IXSCAN", indexName: "user_id_1"\n// executionStats:\n//   nReturned: 41\n//   totalKeysExamined: 18250\n//   totalDocsExamined: 18250\n//   executionTimeMillis: 314',
            hint: 'It IS using an index — so why does it examine 18,250 documents to return 41? Which filter field is the index blind to?',
            solution:
              "// (a) The index covers only user_id. MongoDB scans all 18,250 of the\n//     user's events, fetches each document, and filters surah_slug in\n//     memory — 445 docs examined per doc returned.\n// (b) Extend the index to cover both equality filters:\ndb.reading_events.createIndex({ user_id: 1, surah_slug: 1 })\n// (c) Afterwards: totalKeysExamined ≈ totalDocsExamined ≈ nReturned ≈ 41,\n//     executionTimeMillis in the single digits. The old user_id_1 index\n//     is now a redundant prefix of the new one — drop it.",
            explanation:
              'IXSCAN alone proves nothing — the examined-to-returned ratio is the real verdict. 18,250 examined for 41 returned means the index narrows to a superset and the FETCH stage discards 99.8% of the work. Adding surah_slug to the index makes the index itself do the discarding. The prefix rule makes { user_id: 1 } redundant once { user_id: 1, surah_slug: 1 } exists: any query the old index served, the new one serves too.',
          },
          {
            prompt:
              'This reading-history endpoint uses offset pagination and times out around page 2,000. Convert it to cursor pagination on _id, including the next_cursor handling, and create the index it needs.',
            setup:
              'async def get_history(user_id, page, page_size=20):\n    skip = (page - 1) * page_size\n    docs = await reading_events.find(\n        {"user_id": user_id}\n    ).sort("_id", -1).skip(skip).limit(page_size).to_list(page_size)\n    return {"page": page, "data": docs}',
            hint: 'Replace the page number with the last _id the client saw: filter _id: { $lt: cursor }, same sort, no skip. Return next_cursor only when the page is full.',
            solution:
              'async def get_history(user_id, cursor=None, page_size=20):\n    query = {"user_id": user_id}\n    if cursor:\n        query["_id"] = {"$lt": ObjectId(cursor)}\n\n    docs = await reading_events.find(query) \\\n        .sort("_id", -1).limit(page_size).to_list(page_size)\n\n    next_cursor = str(docs[-1]["_id"]) if len(docs) == page_size else None\n    return {"data": docs, "next_cursor": next_cursor}\n\n# The index matching filter + sort:\n# db.reading_events.createIndex({ user_id: 1, _id: -1 })',
            explanation:
              'skip(39980) walks and discards 39,980 index entries before returning 20 — O(n) in page depth, which is why deep pages time out. The $lt cursor seeks directly to the last seen position in the { user_id, _id } index and walks exactly 20 entries — O(log n) at any depth. The API contract changes from page numbers to an opaque cursor: clients lose "jump to page 50" and gain a feed that is equally fast at page 2 and page 50,000.',
          },
          {
            prompt:
              'The streak-update code below has a race condition and replaces the whole document. Rewrite it as a single atomic update_one that increments the streak, bumps total_days, records last_read_at, and keeps longest_streak correct — with no prior read.',
            setup:
              'doc = await streaks.find_one({"user_id": user_id})\ndoc["current_streak"] += 1\ndoc["total_days"] += 1\ndoc["last_read_at"] = now\nif doc["current_streak"] > doc["longest_streak"]:\n    doc["longest_streak"] = doc["current_streak"]\nawait streaks.replace_one({"user_id": user_id}, doc)',
            hint: "One catch: $max needs the NEW streak value, but you cannot reference another field's post-update value in a classic update document. An aggregation-pipeline update ([{ $set: ... }]) can.",
            solution:
              '# Pipeline update: stages see the document, so fields can\n# reference each other\'s updated values.\nawait streaks.update_one(\n    {"user_id": user_id},\n    [\n        {"$set": {\n            "current_streak": {"$add": ["$current_streak", 1]},\n            "total_days": {"$add": ["$total_days", 1]},\n            "last_read_at": now,\n        }},\n        {"$set": {\n            "longest_streak": {\n                "$max": ["$longest_streak", "$current_streak"]\n            }\n        }},\n    ],\n)',
            explanation:
              'The original code loses updates: two concurrent sessions both read streak 41, both write 42. The pipeline update executes atomically on the server — the second $set stage sees current_streak already incremented by the first, so longest_streak stays consistent with no read-modify-write window. As a bonus, only the touched fields change, so unrelated indexes on the streaks collection are left alone.',
          },
          {
            prompt:
              'The app stores password-reset OTPs in an otps collection and runs a nightly cron to delete expired ones — which once failed silently for a week and left the collection at 40M documents. Replace the cron with the database feature built for this, expiring OTPs 10 minutes after creation.',
            hint: 'One index type from the CompareTable deletes documents by itself.',
            solution:
              "// TTL index: MongoDB's background thread deletes documents\n// once created_at is more than 600 seconds old.\ndb.otps.createIndex(\n  { created_at: 1 },\n  { expireAfterSeconds: 600 }\n)\n// Delete the cron job. Verify: db.otps.getIndexes()",
            explanation:
              'TTL indexes replace the cleanup-cron subsystem entirely: no job to schedule, monitor, or forget. The TTL monitor runs roughly every 60 seconds, so expiry is approximate — an OTP might live 10–11 minutes, which is why the auth check must still validate the timestamp itself; the TTL index is for storage hygiene, not security. Same pattern serves sessions, rate-limit windows, and any ephemeral data.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Two devices belonging to the same user finish a reading session within the same second. The streak code reads the streaks document, increments current_streak in Python, and writes the document back with replace_one. The user reports their streak went up by one, not two. What happened, and what is the fix?',
            options: [
              'MongoDB deduplicated the identical writes; add a unique index on user_id to prevent it',
              'A lost update: both devices read the same starting value, both computed the same result, and the second replace_one overwrote the first — fix with a single atomic update_one using $inc',
              'Replication lag: one write went to a secondary and was discarded during sync',
            ],
            answer: 1,
            explanation:
              'This is the textbook read-modify-write race. Both reads see streak 41, both compute 42, and the second whole-document replacement silently overwrites the first — no error, just a missing increment. $inc moves the arithmetic to the server, where the two increments serialize: 41 → 42 → 43. Secondaries never accept writes, so option 3 describes something MongoDB cannot do.',
          },
          {
            question:
              'A dashboard aggregation on 80M reading_events runs for 40 seconds. The pipeline is: [$lookup (users), $group (by surah), $match (timestamp last 7 days), $sort]. There is an index on timestamp. What is the highest-impact fix?',
            options: [
              'Add allowDiskUse: true so the $group can spill to disk',
              'Move the $match to the front of the pipeline so the timestamp index prunes to one week of events before the $lookup and $group ever run',
              'Add an index on the $group key (surah_slug) so the grouping can use it',
            ],
            answer: 1,
            explanation:
              'With $match last, the pipeline joins and groups all 80M documents and only then throws away everything outside the week. Moved first, the $match uses the timestamp index to select perhaps a few hundred thousand documents — every later stage, including the expensive $lookup, now processes a tiny fraction of the data. allowDiskUse makes the wrong plan survivable, not fast. An index on surah_slug cannot help a $group fed by a $lookup — indexes only serve the leading stages of a pipeline.',
          },
          {
            question:
              'Query: find({ tenant_id: 7, status: "active", created_at: { $gte: monthStart } }).sort({ created_at: -1 }). Which compound index follows the ESR rule?',
            options: [
              '{ created_at: -1, tenant_id: 1, status: 1 } — the sort field first so the sort is free',
              '{ tenant_id: 1, status: 1, created_at: -1 } — both equality fields, then created_at serving as sort and range together',
              '{ tenant_id: 1, created_at: -1, status: 1 } — equality, sort, then the remaining field',
            ],
            answer: 1,
            explanation:
              "tenant_id and status are Equality; created_at is both the Sort field and the Range field, and ESR puts it after all equality columns — the equality prefix pins one contiguous, already-sorted slice of the B-tree. Option 1 leads with the sort field, so the equality filters cannot narrow the scan and MongoDB walks the whole month across all tenants. Option 3 puts a non-selective field (status) after the sort/range column where it can only filter during the walk, forcing examination of the user's inactive documents too.",
          },
          {
            question:
              'You add a projection to a hot query hoping to make it covered: find({ user_id: X }, { current_streak: 1 }) with an index { user_id: 1, current_streak: 1 }. explain() still shows totalDocsExamined equal to nReturned, not 0. Why?',
            options: [
              'The projection includes _id by default, and _id is not in the index — add _id: 0 to the projection',
              'Covered queries require a partial index',
              'The index must list the projected field first for coverage to work',
            ],
            answer: 0,
            explanation:
              'MongoDB returns _id unless you explicitly exclude it, and since _id is not in { user_id: 1, current_streak: 1 }, every result forces a document fetch just to read it. Adding _id: 0 makes filter + projection fit entirely inside the index: totalDocsExamined drops to 0. This is the most common near-miss on covered queries — one silent default field away from the fastest read the database can do.',
          },
          {
            question:
              'explain("executionStats") on a slow endpoint shows: stage IXSCAN, nReturned: 25, totalDocsExamined: 96,000. What does this tell you?',
            options: [
              'The query is healthy — IXSCAN means the index is being used correctly',
              'The index matches only part of the filter: it selects 96,000 candidates and MongoDB fetches and discards 99.97% of them in memory — a filter (or sort) field needs to be added to the index',
              'The collection needs to be sharded; a single node cannot examine 96,000 documents quickly',
            ],
            answer: 1,
            explanation:
              'IXSCAN is necessary, not sufficient. The examined-to-returned ratio (3,840:1 here) says the index narrows to a huge superset and the real filtering happens document-by-document after fetching. The fix is index design, not hardware: extend the index so the discarded field is filtered inside the B-tree, driving docsExamined toward nReturned. Sharding would distribute the wasted work, not eliminate it — the same diagnosis as a bad rows-removed-by-filter ratio in Postgres.',
          },
          {
            question:
              'Your feed sorts by created_at (second precision, many ties) and paginates with cursor = last created_at, filtering created_at: { $lt: cursor }. QA reports that some items never appear and others show up twice at page boundaries. What is wrong?',
            options: [
              'ObjectIds are not monotonic across app servers, so the sort order is unstable',
              'Ties on created_at straddle the page boundary: strict $lt skips remaining documents that share the last timestamp, and $lte would repeat them — the cursor needs a compound (created_at, _id) with _id as tiebreaker',
              'The cursor must be base64-encoded before being sent to the client',
            ],
            answer: 1,
            explanation:
              'With duplicates in the sort key, a single-field cursor cannot express "where exactly within the tied group did the last page end." $lt drops the rest of the tied group; $lte replays it. The compound cursor — $or: [{created_at: {$lt: ts}}, {created_at: ts, _id: {$lt: id}}] with sort (created_at: -1, _id: -1) — makes the sort key unique, so every boundary is exact. Encoding the cursor is cosmetic; it does not change which documents match.',
          },
          {
            question:
              'A paginated admin API calls countDocuments(filter) on every request to render "page 3 of 41,207", and the count alone takes 2 seconds on the 60M-document collection. The product team insists on showing a total. What is the pragmatic move?',
            options: [
              'Switch to estimatedDocumentCount() — it is O(1) from collection metadata',
              'Decouple the count from the page fetch: cache the filtered count with a short TTL (or maintain it incrementally) and accept it being seconds stale, while the page query stays cursor-based and fast',
              'Run the countDocuments inside the same aggregation using $facet so it only scans once',
            ],
            answer: 1,
            explanation:
              'estimatedDocumentCount() ignores the filter entirely — it counts the whole collection, which is the wrong number for a filtered view. $facet still performs the full filtered scan every request; it saves a round trip, not the 2 seconds. The workable pattern: serve pages via cursor pagination, and serve the total from a cached or incrementally-maintained count that refreshes out-of-band. A page total that is 30 seconds stale is invisible to users; a 2-second count on every page load is not.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
