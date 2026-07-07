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
  title: 'MongoDB Fundamentals & Schema Design',
  description:
    'Documents, BSON, ObjectId, and WiredTiger — then the part that actually decides whether your MongoDB project succeeds: designing schemas around access patterns, the embed-vs-reference decision tree, the patterns catalog, and the anti-patterns that hit the 16 MB wall.',
};

export default function MongodbFundamentalsPage() {
  return (
    <article>
      <LessonHeader
        section="NoSQL & MongoDB · 02"
        title="MongoDB Fundamentals & Schema Design"
        intro="MongoDB projects don't fail because the database is bad — they fail because someone designed the schema like it was Postgres without constraints. This lesson covers the machinery you need (documents, BSON, ObjectId, WiredTiger) fast, then spends most of its time on the one decision that determines everything downstream: what goes inside a document and what gets its own collection. Get embed-vs-reference right and MongoDB feels effortless. Get it wrong and you'll rediscover the 16 MB limit in production, one growing array at a time."
      />

      <ConceptBlock title="Documents, collections, databases — and what BSON actually is">
        <p>
          The hierarchy is simple: a <strong>mongod</strong> instance holds databases, a database
          holds <strong>collections</strong>, a collection holds <strong>documents</strong>. A
          collection is the analogue of a SQL table with one crucial difference: it enforces no
          shape. Two documents in the same collection can have completely different fields, and
          MongoDB will not stop you — unless you add schema validation, which we&apos;ll do at the
          end of this lesson, because you should.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`mongod instance
└── database: "shop"
    ├── collection: "orders"        <- like a table, but no fixed schema
    │   ├── { _id, user_id, total, status, ... }
    │   └── { _id, user_id, total, coupon, ... }   <- different fields, same collection
    └── collection: "users"`}</pre>
        <p>
          Documents are stored as <strong>BSON</strong> — Binary JSON. It looks like JSON in the
          shell, but it&apos;s a binary format with real types JSON lacks: <code>Date</code>,{' '}
          <code>ObjectId</code>, 64-bit integers, <code>Decimal128</code> for money, binary blobs.
          This matters more than it sounds: store a timestamp as a JSON string and you lose range
          queries, correct sorting, and TTL indexes; store it as a BSON <code>Date</code> and you
          get all three. Every document has an <code>_id</code> — the primary key, auto-generated as
          an ObjectId if you don&apos;t supply one — and a hard size limit of <strong>16 MB</strong>
          . That limit is not an arbitrary cap: a document is the unit of read, write, and
          replication, so an unbounded document means unbounded RAM per fetch, unbounded network
          transfer per replication op, and rewriting megabytes to append one array element. The
          limit exists to stop you before those costs stop you. Design consequence: anything that
          grows forever — logs, messages, notifications — never lives inside a document.
        </p>
      </ConceptBlock>

      <ConceptBlock title="ObjectId — a distributed primary key in 12 bytes">
        <p>
          The default <code>_id</code> deserves a minute, because its structure is a design decision
          you can exploit:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`ObjectId("507f191e810c19729de860ea")
          ├─ 4 bytes ──┤├── 5 bytes ──┤├─ 3 bytes ─┤
            timestamp     random value   incrementing
            (seconds)     (per process)  counter`}</pre>
        <p>
          Two properties fall out of this layout. First, ObjectIds are{' '}
          <strong>roughly time-ordered</strong>: <code>find().sort(&#123; _id: -1 &#125;)</code>{' '}
          gives you newest-first for free, and you can extract a creation timestamp from any
          ObjectId without a separate <code>created_at</code> field (keep an explicit one anyway —
          readability beats cleverness). Second, they&apos;re <strong>generated client-side</strong>{' '}
          by the driver, not by the server. There&apos;s no round trip to ask &quot;what&apos;s the
          next ID?&quot; and no sequence to coordinate — which is exactly what you want in a
          distributed system where ten app servers insert concurrently. The random-value and counter
          bytes make collisions practically impossible without any central authority. Compare that
          with a SQL <code>SERIAL</code>, which is a single point of coordination by design.
        </p>
      </ConceptBlock>

      <ConceptBlock title="WiredTiger in one block — the engine under the documents">
        <p>
          MongoDB&apos;s default storage engine is <strong>WiredTiger</strong>, and three of its
          properties shape how you operate the database. <strong>Document-level concurrency</strong>
          : two writes to different documents in the same collection never block each other —
          locking is per-document, roughly analogous to row-level locking in Postgres.{' '}
          <strong>Compression by default</strong>: collections are compressed with snappy on disk
          (zstd is available and typically ~40% smaller), so on-disk size is usually far below your
          raw data size. <strong>Journal plus checkpoints</strong>: every write hits a write-ahead
          journal for crash recovery, accumulates in the WiredTiger cache (by default 50% of RAM
          minus 1 GB), and is flushed to data files at a checkpoint roughly every 60 seconds. The
          operational rule of thumb: if your working set fits in the WiredTiger cache, reads are
          served from RAM and the database flies; when it doesn&apos;t, you feel it immediately. If
          you&apos;ve done the{' '}
          <Link href="/learn/databases/postgres-architecture" className="text-primary underline">
            Postgres architecture lesson
          </Link>
          , the shape should feel familiar — WAL, buffer cache, checkpoints — the same durability
          machinery, different vocabulary.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`Write path:
client -> mongod -> journal (WAL) -> WiredTiger cache -> data files
                                                          (checkpoint ~60s)`}</pre>
      </ConceptBlock>

      <ConceptBlock title="The golden rule: design for access patterns, not entities">
        <p>
          Here is the single sentence that separates MongoDB schemas that work from ones that
          don&apos;t: <strong>data that is accessed together is stored together.</strong> In the
          relational world (
          <Link href="/learn/databases/schema-design" className="text-primary underline">
            lesson 09 — Schema Design
          </Link>
          ) you normalize first — model the entities, eliminate redundancy, and trust joins to
          reassemble anything any future query needs. MongoDB inverts the order: you list the
          queries <em>first</em>, then design documents so each hot query is satisfied by one
          document fetch. The relational schema is query-agnostic; the MongoDB schema is
          query-shaped. That&apos;s why copying your SQL tables into collections one-for-one is the
          most common way to fail — you get all of MongoDB&apos;s weaknesses (no joins, no FK
          constraints) and none of its strengths (one read returns everything the page needs).
          Before designing anything, answer five questions for each major feature: What queries run
          most often, and what&apos;s the read/write ratio? What data is always fetched together?
          What&apos;s updated independently? How large can each array grow — and is that bound real
          or hopeful? What are the cardinalities — 1:1, 1:few, 1:many, many:many?
        </p>
      </ConceptBlock>

      <ConceptBlock title="The embed-vs-reference decision tree">
        <p>
          Every relationship in your model goes through the same decision. Memorize the tree —
          it&apos;s most of MongoDB schema design:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`Is the data always fetched with the parent?
├── YES → Embed
│         1:1 (user + profile)            → embed as sub-document
│         1:few, bounded (< ~100 items)   → embed as array
│         1:many, unbounded               → reference — the bound is a lie
│
└── NO  → Reference (separate collection + indexed foreign field)
          accessed independently? updated independently? → definitely reference`}</pre>
        <p>
          <strong>1:1 — always embed.</strong> A user and their address are fetched together every
          time; splitting them buys you nothing but a second query:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// users collection
{
  _id: ObjectId("..."),
  name: "Ahmed",
  email: "ahmed@example.com",
  address: {                    // embedded 1:1 — one fetch, done
    street: "123 Main St",
    city: "Dhaka",
    country: "BD"
  }
}`}</pre>
        <p>
          <strong>1:few — embed as an array</strong>, but only when the bound is real. A blog post
          with a handful of tags, or a product with at most a dozen images — a genuinely bounded set
          that&apos;s always displayed with the parent:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// posts collection — comments capped by design (say, 50 max)
{
  _id: ObjectId("..."),
  title: "MongoDB Deep Dive",
  tags: ["mongodb", "database"],
  comments: [
    { author: "user_1", text: "Great post", created_at: ISODate("2026-06-01T09:00:00Z") },
    { author: "user_2", text: "Thanks!",   created_at: ISODate("2026-06-01T10:30:00Z") }
  ]
}`}</pre>
        <p>
          <strong>1:many — reference.</strong> An order can have hundreds of line items; a user can
          have millions of events. Give the many side its own collection with a field pointing back
          at the parent — and <em>index that field</em>, because MongoDB won&apos;t do it for you:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// orders collection
{ _id: ObjectId("aa..."), user_id: "u1", total: 150.00, status: "pending" }

// order_items collection — one doc per item, references the order
{ _id: ObjectId("..."), order_id: ObjectId("aa..."), product_id: "p1", qty: 2, price: 50.00 }
{ _id: ObjectId("..."), order_id: ObjectId("aa..."), product_id: "p2", qty: 1, price: 50.00 }

// non-negotiable — without it every lookup is a collection scan:
db.order_items.createIndex({ order_id: 1 })`}</pre>
        <p>
          <strong>Many:many — reference</strong>, either as an array of IDs on one side (fine when
          the relationship carries no data) or a junction collection when it does:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// Option A: embedded IDs — enough when enrollment is just membership
{ _id: "s1", name: "Ali", enrolled_course_ids: ["c1", "c2", "c3"] }

// Option B: junction collection — when the relationship has its own fields
// enrollments collection
{ student_id: "s1", course_id: "c1", enrolled_at: ISODate("2026-02-01T00:00:00Z"), grade: "A" }

db.enrollments.createIndex({ student_id: 1 })
db.enrollments.createIndex({ course_id: 1 })`}</pre>
      </ConceptBlock>

      <CompareTable
        caption="Embed vs reference — what each choice costs you"
        columns={['Question', 'Embed', 'Reference']}
        rows={[
          [
            'Read cost',
            'One document fetch returns everything — the whole point',
            'Second query (or $lookup) to assemble the full picture',
          ],
          [
            'Write cost',
            'Updating one nested item rewrites within the parent document',
            'Each side updates independently — small, targeted writes',
          ],
          [
            'Growth ceiling',
            'Hard 16 MB per document; arrays slow down as they grow',
            'Unbounded — millions of child documents are fine with an index',
          ],
          [
            'Independent access',
            'Awkward — you always drag the parent along',
            'Natural — query, paginate, and index children on their own',
          ],
          [
            'Consistency',
            'Atomic for free — one document, one write',
            'Multi-document: your app (or a transaction) keeps them in sync',
          ],
        ]}
      />

      <ConceptBlock title="$lookup exists — and heavy use of it is a smell">
        <p>
          When you genuinely need data from two collections in one query, the aggregation pipeline
          has a join:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`db.orders.aggregate([
  { $match: { status: "pending" } },
  { $lookup: {
      from: "order_items",
      localField: "_id",
      foreignField: "order_id",
      as: "items"                 // joined children arrive as an array
  }}
])`}</pre>
        <p>
          Use it — for admin screens, reports, and analytical queries where an extra 50ms is
          invisible. But read your own aggregations honestly: if <code>$lookup</code> appears on
          your hottest read path, or your API can&apos;t render a page without joining three
          collections, your schema is a relational schema wearing a MongoDB costume. The database is
          telling you that data accessed together is <em>not</em> stored together. The fix is
          upstream — embed, or use the extended reference pattern below — not a faster join.
        </p>
      </ConceptBlock>

      <ConceptBlock title="No foreign keys: cascade deletes are your job now">
        <p>
          MongoDB has no <code>ON DELETE CASCADE</code> and no foreign key constraints — nothing
          stops you from deleting a user while a million of their events keep pointing at a ghost.
          Referential integrity moves from the database to your application, and you have to budget
          for it explicitly. Deleting a parent means deleting the children yourself, ideally inside
          a transaction so a crash mid-delete doesn&apos;t strand half the data:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# app-level cascade — delete a user and everything that references them
async def delete_user(user_id: int):
    async with await client.start_session() as session:
        async with session.start_transaction():
            await db.events.delete_many({"user_id": user_id}, session=session)
            await db.streaks.delete_one({"user_id": user_id}, session=session)
            await db.users.delete_one({"_id": user_id}, session=session)`}</pre>
        <p>
          Your defenses, in practice, are layered: <strong>application-level checks</strong> before
          inserts and deletes; <strong>schema validation</strong> (end of this lesson) to enforce
          document shape at write time; <strong>scheduled cleanup jobs</strong> that sweep for
          orphaned documents — because a bug will eventually create some; and{' '}
          <strong>change streams</strong> that react to deletes and cascade asynchronously. Note
          what&apos;s missing from that list: any way to make the database refuse an orphaning write
          outright. That guarantee simply doesn&apos;t exist here, and pretending otherwise is how
          you end up with a support ticket about phantom records six months in.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Patterns catalog 1: bucket, outlier, computed">
        <p>
          Beyond embed-vs-reference, a handful of named patterns solve recurring shapes.{' '}
          <strong>Bucket</strong> — for time-series data, group readings into one document per time
          window instead of one per reading. A sensor logging every minute produces 1,440 documents
          a day; bucketed by hour, it produces 24, each pre-aggregated and better compressed:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// bucket pattern: one doc per sensor per hour, not per reading
{
  sensor_id: "s1",
  hour: ISODate("2026-06-22T10:00:00Z"),
  count: 60,
  sum_temp: 1353.0, min_temp: 22.1, max_temp: 23.2,   // pre-aggregated
  readings: [22.5, 22.7, 22.8 /* ... 60 total, bounded by design */]
}`}</pre>
        <p>
          <strong>Outlier</strong> — when 99% of documents are small but a few are monsters.
          Don&apos;t punish the whole collection for the viral post: embed normally, flag the
          outliers, and spill their excess into an overflow collection the app fetches only when the
          flag is set:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// normal post — likes embedded, cheap
{ _id: "p1", author: "u1", content: "Hello", like_count: 150, has_extra_likes: false }

// viral post — 2M likes would blow past 16 MB
{ _id: "p2", author: "u1", content: "Viral!", like_count: 2000000, has_extra_likes: true }

// overflow collection, paged
{ post_id: "p2", page: 2, likes: [/* ... */] }
{ post_id: "p2", page: 3, likes: [/* ... */] }`}</pre>
        <p>
          <strong>Computed</strong> — pre-compute expensive aggregations at write time so reads are
          O(1). Instead of aggregating a user&apos;s million events on every dashboard load,
          maintain a stats document with atomic operators on each insert:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// on every event insert, update the summary in the same breath:
db.user_stats.updateOne(
  { user_id: 1234 },
  {
    $inc: { total_events: 1, total_seconds: 30 },
    $max: { longest_session: 30 },
    $set: { last_event_at: new Date() }
  },
  { upsert: true }
)

// dashboard read: one find_one, zero aggregation
db.user_stats.findOne({ user_id: 1234 })`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Patterns catalog 2: extended reference, polymorphic">
        <p>
          <strong>Extended reference</strong> — the pragmatic middle ground between embed and
          reference, and probably the pattern you&apos;ll use most. Reference the other document,
          but copy the two or three fields you always display alongside it. An order list shows the
          customer&apos;s name and avatar on every row; it never shows their email. So embed exactly
          the display fields and skip the <code>$lookup</code>:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// users collection — the full source of truth
{ _id: "u1", name: "Ahmed", avatar_url: "...", email: "ahmed@example.com" }

// orders embed only what the order page renders
{
  _id: "o1",
  user: {
    id: "u1",
    name: "Ahmed",          // copied — no lookup to render the order list
    avatar_url: "..."       // copied
  },
  total: 150.00
}
// email deliberately NOT copied — never shown with an order`}</pre>
        <p>
          The trade is explicit: when a user renames themselves, you owe an <code>updateMany</code>{' '}
          across their orders. Acceptable when the copied fields change rarely and the read path is
          hot — which describes most display data. <strong>Polymorphic</strong> — different document
          shapes sharing one collection because they&apos;re queried together. A streaming catalog
          holds movies, episodes, and shorts; searching &quot;all content matching X&quot; wants one
          collection, one index — not three collections and a merge in app code:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// one "content" collection, shape varies by type
{ type: "movie",   title: "...", runtime: 142 }
{ type: "episode", title: "...", season: 1, episode: 3, series_id: "..." }
{ type: "short",   title: "...", runtime: 5 }

// one index serves every shape
db.content.createIndex({ type: 1, title: 1 })`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Anti-patterns: the five ways schemas die in production">
        <p>
          <strong>Unbounded array growth</strong> is the classic. A{' '}
          <code>notifications: [...]</code> array on the user document works in the demo, slows down
          at ten thousand elements, and hits the 16 MB wall at some unpredictable 3 AM. Any array
          without a designed cap — messages, logs, followers, order history — belongs in its own
          collection from day one. The tell in code review: an array field with no comment
          explaining its bound. <strong>Massive collection counts</strong>: one collection per user
          or per day (<code>events_user_1</code>, <code>events_2026_06_30</code>...) turns into
          thousands of collections, metadata overhead, glacial <code>listCollections</code>, and an
          index-management nightmare. One <code>events</code> collection with a <code>user_id</code>{' '}
          field and an index does the same job. <strong>Unindexed references</strong>: MongoDB
          auto-indexes <code>_id</code> and nothing else. Every reference field you query —{' '}
          <code>user_id</code>, <code>order_id</code> — needs an explicit <code>createIndex</code>,
          or every lookup is a full collection scan that works fine at 10k documents and dies at
          10M. <strong>String timestamps</strong>:{' '}
          <code>created_at: &quot;2026-06-30T10:00:00&quot;</code> sorts lexically, breaks range
          queries across formats, and can&apos;t drive a TTL index. Always <code>ISODate</code> — a
          real BSON Date. And{' '}
          <strong>
            <code>$where</code>
          </strong>
          : it executes arbitrary JavaScript per document on the server, bypasses every index, and
          runs ~100× slower than native operators. There is no production query that needs it; treat
          its appearance as a bug.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Schema versioning — evolving documents without ALTER TABLE">
        <p>
          Flexible schema cuts both ways: you can change a document&apos;s shape anytime, and
          nothing forces old documents to follow. Rewriting a 500M-document collection in one
          migration is often not an option, so the standard move is the{' '}
          <strong>schema versioning pattern</strong>: stamp each document with a{' '}
          <code>schema_version</code>, write new documents in the new shape, and teach the read path
          to upgrade old shapes on the fly (optionally writing the upgraded document back — a lazy
          migration that completes itself over time):
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// v2 document — settings grouped into a sub-document
{
  _id: ObjectId("..."),
  schema_version: 2,
  user_id: 1234,
  settings: { theme: "dark", notifications: true }
}

# read path handles both generations
def parse_user(doc):
    version = doc.get("schema_version", 1)   # missing field == v1
    if version == 1:
        return migrate_v1_to_v2(doc)
    return doc`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Schema validation — put a floor under the flexibility">
        <p>
          &quot;Schemaless&quot; should mean <em>flexible</em>, not <em>lawless</em>. MongoDB can
          enforce shape at write time with a <code>$jsonSchema</code> validator — a JSON Schema
          attached to the collection that rejects (or flags) non-conforming writes, the closest
          thing you get to SQL constraints:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`db.createCollection("events", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["user_id", "slug", "value", "created_at"],
      properties: {
        user_id:    { bsonType: "int" },
        slug:       { bsonType: "string", enum: ["page_view", "purchase", "signup"] },
        value:      { bsonType: ["double", "int"], minimum: 0 },
        created_at: { bsonType: "date" },        // rejects string timestamps at the door
        timezone:   { bsonType: "string", pattern: "^[A-Za-z]+/[A-Za-z_]+$" }
      }
    }
  },
  validationLevel: "moderate",   // or "strict"
  validationAction: "error"      // or "warn"
})

// add or change a validator on an existing collection:
db.runCommand({ collMod: "events", validator: { $jsonSchema: { /* ... */ } } })`}</pre>
        <p>
          Two dials control the blast radius. <strong>validationLevel</strong>: <code>strict</code>{' '}
          (the default) validates every insert and update; <code>moderate</code> validates inserts
          and updates to documents that already conform, while leaving legacy documents alone — the
          setting that lets you add validation to an existing collection without breaking every
          touch of old data. <strong>validationAction</strong>: <code>error</code> rejects the
          write; <code>warn</code> lets it through but logs — the rollout mode, so you can watch the
          logs for a week before flipping to <code>error</code>. Know the limits: validators check
          one document&apos;s shape and nothing more. No cross-document reference checks, no
          uniqueness (that&apos;s a unique index), no cascades. They&apos;re a safety net under your
          application-level validation, not a replacement for it — use both.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'A document is the unit of read, write, and replication — that is why the 16 MB limit exists, and why anything that grows unboundedly gets its own collection from day one.',
          'ObjectId = 4-byte timestamp + 5-byte random + 3-byte counter, generated client-side: roughly time-sortable and collision-safe with no central sequence to coordinate.',
          'The golden rule inverts relational design: list your queries first, then store together what is accessed together. Copying SQL tables into collections one-for-one is the classic failure.',
          'The decision tree: 1:1 embed, 1:few (genuinely bounded) embed as array, 1:many reference with an indexed foreign field, M:N reference (junction collection when the relationship has data). $lookup on a hot path means the tree was answered wrong.',
          'No foreign keys means cascade deletes, orphan sweeps, and integrity checks are application code — budget for them explicitly, and wrap multi-collection deletes in a transaction.',
          'Patterns earn their names: bucket for time-series, outlier for viral documents, computed for O(1) dashboards, extended reference to kill hot-path lookups, polymorphic for mixed shapes queried together.',
          'Put a floor under the flexibility: schema_version for evolution, $jsonSchema validators for shape — roll out with warn/moderate, then tighten to error.',
        ]}
      />

      <PracticeLab
        title="MongoDB Schema Design"
        intro="Run these in mongosh against a scratch instance (docker run --rm -p 27017:27017 mongo). The design exercises have no single right answer — compare your reasoning against the solution's, not just the shape."
        exercises={[
          {
            prompt:
              'Design the schema for a blog platform: posts have an author, up to 5 tags, comments (potentially thousands per post), and a like count. For each relationship, decide embed vs reference and justify it with the decision tree. Then write the two mongosh queries that render a post page: the post itself and its 20 newest comments.',
            hint: 'Walk each relationship through the tree: are tags bounded? Are comments? Is the author accessed with the post — and which author fields does the page actually render?',
            solution:
              '// posts — tags embedded (bounded at 5), author as extended reference,\n// like count as a counter (computed), comments referenced (unbounded)\n{\n  _id: ObjectId("..."),\n  title: "...",\n  body: "...",\n  tags: ["mongodb", "schema"],              // 1:few, hard-bounded -> embed\n  author: { id: "u1", name: "Ahmed", avatar_url: "..." },  // extended reference\n  like_count: 150,                           // computed counter, $inc on like\n  comment_count: 3200,\n  created_at: ISODate("2026-06-01T00:00:00Z")\n}\n\n// comments — own collection: unbounded 1:many\n{ _id: ObjectId("..."), post_id: ObjectId("..."),\n  author: { id: "u2", name: "Sara" }, text: "...",\n  created_at: ISODate("2026-06-02T00:00:00Z") }\n\ndb.comments.createIndex({ post_id: 1, created_at: -1 })\n\n// render the page — two indexed queries, no $lookup:\ndb.posts.findOne({ _id: ObjectId("...") })\ndb.comments.find({ post_id: ObjectId("...") })\n  .sort({ created_at: -1 }).limit(20)',
            explanation:
              'Tags pass the embed test (always fetched with the post, bounded at 5). Comments fail it — "potentially thousands" is unbounded, so they get a collection with a compound index matching the exact read pattern (filter by post, sort by recency). The author is an extended reference: the page renders name and avatar, never the email, so copy exactly those two fields and accept the rare rename fan-out. Two indexed point queries beat one $lookup on the hottest page of the app.',
          },
          {
            prompt:
              'This document design ships notifications inside the user document: { _id, name, notifications: [{ text, read, created_at }, ...] }. Users receive ~50 notifications a day. Explain concretely when and how this breaks, then redesign it — including the index the new design needs and the query for "unread notifications, newest first".',
            hint: '50/day compounds. Work out the array size after one year, then remember what unit MongoDB reads, writes, and replicates.',
            solution:
              '// Failure math: 50/day = ~18,000/year. Every notification append\n// rewrites an ever-larger document; every user fetch drags the whole\n// array over the network; eventually the document nears 16 MB and\n// inserts start failing for your most active (= most valuable) users.\n\n// Redesign: own collection, one doc per notification\n{ _id: ObjectId("..."), user_id: 1234, text: "...",\n  read: false, created_at: ISODate("2026-06-30T10:00:00Z") }\n\n// index shaped exactly like the hot query:\ndb.notifications.createIndex({ user_id: 1, read: 1, created_at: -1 })\n\n// unread, newest first:\ndb.notifications.find({ user_id: 1234, read: false })\n  .sort({ created_at: -1 }).limit(20)\n\n// bonus: auto-expire old ones with a TTL index\ndb.notifications.createIndex(\n  { created_at: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 })',
            explanation:
              'Unbounded array growth is the canonical anti-pattern, and the damage starts long before 16 MB: append cost and fetch size grow with the array, so the app slows for exactly the users who use it most. The fix is mechanical — promote the array to a collection, add a compound index matching the query (equality fields first, then the sort field), and note the TTL index only works because created_at is a real BSON Date, not a string.',
          },
          {
            prompt:
              'Write a $jsonSchema validator for an orders collection: user_id (int, required), total (non-negative number, required), status (one of "pending", "paid", "shipped", required), created_at (BSON date, required). Deploy it to an existing collection full of legacy documents without breaking writes to them, in a way that lets you observe violations for a week before enforcing.',
            hint: 'Two dials: validationLevel decides which documents get checked, validationAction decides what happens on failure. One combination gives you observation mode.',
            solution:
              'db.runCommand({\n  collMod: "orders",\n  validator: {\n    $jsonSchema: {\n      bsonType: "object",\n      required: ["user_id", "total", "status", "created_at"],\n      properties: {\n        user_id:    { bsonType: "int" },\n        total:      { bsonType: ["double", "int"], minimum: 0 },\n        status:     { bsonType: "string",\n                      enum: ["pending", "paid", "shipped"] },\n        created_at: { bsonType: "date" }\n      }\n    }\n  },\n  validationLevel: "moderate",   // legacy docs exempt until they conform\n  validationAction: "warn"       // log violations, allow writes — week 1\n})\n\n// after a week of clean logs, enforce:\ndb.runCommand({ collMod: "orders", validationAction: "error" })',
            explanation:
              'moderate + warn is the safe-rollout combination: moderate exempts legacy documents that never conformed, and warn turns violations into log lines instead of failed writes, so you discover which code path still writes string timestamps without an outage. Tightening to error is a one-line collMod once the logs go quiet. strict + error on day one against a legacy collection is how validation rollouts cause incidents.',
          },
          {
            prompt:
              'An IoT fleet of 500 sensors reports a temperature reading every 30 seconds — 2,880 readings per sensor per day, ~1.4M documents a day fleet-wide. Dashboards query hourly min/max/avg per sensor. Apply the bucket pattern: design the bucket document, write the update that a new reading performs, and show why the dashboard query becomes trivial.',
            hint: 'One document per sensor per hour. A single upsert with $inc, $min, $max, and $push can maintain the whole bucket atomically.',
            solution:
              '// one bucket per sensor per hour: 12,000 docs/day instead of 1.4M\n{\n  sensor_id: "s1",\n  hour: ISODate("2026-06-30T10:00:00Z"),\n  count: 120, sum_temp: 2712.0,\n  min_temp: 22.1, max_temp: 23.2,\n  readings: [{ ts: ISODate("..."), temp: 22.5 } /* ... max 120 */]\n}\n\n// each reading is one atomic upsert into its bucket:\ndb.readings.updateOne(\n  { sensor_id: "s1", hour: ISODate("2026-06-30T10:00:00Z") },\n  {\n    $inc:  { count: 1, sum_temp: 22.5 },\n    $min:  { min_temp: 22.5 },\n    $max:  { max_temp: 22.5 },\n    $push: { readings: { ts: new Date(), temp: 22.5 } }\n  },\n  { upsert: true }\n)\n\ndb.readings.createIndex({ sensor_id: 1, hour: 1 })\n\n// dashboard: hourly min/max/avg = ONE indexed document fetch\ndb.readings.findOne({ sensor_id: "s1",\n                      hour: ISODate("2026-06-30T10:00:00Z") })\n// avg = sum_temp / count — no aggregation pipeline at read time',
            explanation:
              'The bucket collapses 120 documents into one, and the readings array is bounded by construction — at most 120 elements per bucket, so the 16 MB limit is never in play. Folding the computed pattern into the same upsert (count, sum, min, max maintained on write) means the dashboard reads a pre-aggregated answer instead of scanning raw readings. This is bucket + computed working together, and it is exactly what MongoDB time-series collections automate under the hood.',
          },
          {
            prompt:
              'Your orders collection references users by user_id, and product listings run db.orders.aggregate with a $lookup into users on every page load just to show the buyer name and avatar. p95 latency is climbing with traffic. Diagnose the smell and refactor to the extended reference pattern — including the write-side code that keeps the copies honest when a user renames.',
            hint: 'Which fields does the page actually render? Copy exactly those. Then find every code path that mutates them.',
            solution:
              '// Before: $lookup on the hottest read path — relational schema in disguise.\n\n// After: copy only the rendered fields into each order at creation:\ndb.orders.insertOne({\n  user: { id: "u1", name: "Ahmed", avatar_url: "https://..." },\n  total: 150.00, status: "pending",\n  created_at: new Date()\n})\n\n// read path: single indexed find, zero joins\ndb.orders.find({ "user.id": "u1" }).sort({ created_at: -1 })\ndb.orders.createIndex({ "user.id": 1, created_at: -1 })\n\n// write side: user rename fans out to their orders\ndb.users.updateOne({ _id: "u1" }, { $set: { name: "Ahmad" } })\ndb.orders.updateMany(\n  { "user.id": "u1" },\n  { $set: { "user.name": "Ahmad" } }\n)',
            explanation:
              'The smell is $lookup on a hot path: the page needs two fields, and the schema forces a join to get them. Extended reference copies exactly the rendered fields — not the email, not the whole user — trading a rare, cheap updateMany (renames are infrequent) for a join on every page view (constant). The discipline that keeps it honest: every code path that mutates name or avatar_url must fan out, so centralize the rename in one function rather than scattering $set calls.',
          },
          {
            prompt:
              'Users can delete their account. Their data spans users, orders, and reviews (both referencing user_id). Write the cascade delete as application code with a transaction, then explain why you would still run a weekly orphan-sweep job even with this code deployed.',
            hint: 'MongoDB gives you no ON DELETE CASCADE. Think about the writes that happened before this code shipped, and about bugs in other code paths.',
            solution:
              '// cascade delete — all-or-nothing inside a transaction\nconst session = db.getMongo().startSession()\nsession.startTransaction()\ntry {\n  const s = session.getDatabase("shop")\n  s.reviews.deleteMany({ user_id: "u1" })\n  s.orders.deleteMany({ user_id: "u1" })\n  s.users.deleteOne({ _id: "u1" })\n  session.commitTransaction()\n} catch (e) {\n  session.abortTransaction()\n  throw e\n} finally {\n  session.endSession()\n}\n\n// weekly orphan sweep — reviews whose user no longer exists\ndb.reviews.aggregate([\n  { $lookup: { from: "users", localField: "user_id",\n               foreignField: "_id", as: "u" } },\n  { $match: { u: { $size: 0 } } },\n  { $project: { _id: 1, user_id: 1 } }\n])',
            explanation:
              'The transaction guarantees this code path never strands half a deletion — but referential integrity in MongoDB is only as good as the union of every code path ever deployed. Deletes that predate this function, admin scripts, a service that forgot one collection: all leave orphans, and no constraint will ever tell you. The sweep is the audit that the database refuses to be — and note that $lookup is exactly right here, because an offline weekly job is the analytical workload it was built for, not a hot path.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You are modeling a chat app. Each conversation has 2–10 participants and an ever-growing message history — busy conversations exceed 100,000 messages. Where do messages live?',
            options: [
              'Embedded array on the conversation document — messages are always read with their conversation',
              'A separate messages collection with an indexed conversation_id, because the history is unbounded and the 16 MB limit plus per-append rewrite cost make embedding a time bomb',
              'One collection per conversation, so each history is isolated',
            ],
            answer: 1,
            explanation:
              '"Always read together" is necessary but not sufficient for embedding — the bound must be real, and 100,000 messages is the definition of unbounded. Embedded, every send rewrites a growing document and the busiest conversations die first at 16 MB. Participants (2–10, genuinely bounded) are fine to embed. One collection per conversation is the massive-collection-count anti-pattern: thousands of collections of metadata overhead to avoid one indexed field.',
          },
          {
            question:
              'An engineer proposes storing order line items in a separate collection "because that is how our Postgres schema does it." Orders average 3 items, max 40 by business rule, and items are only ever displayed with their order. What do you tell them?',
            options: [
              'Agree — 1:many relationships should always be referenced in MongoDB too',
              'Embed the items: they are bounded (max 40), never accessed independently, and embedding makes the order page one document fetch and the order+items write atomic for free',
              'Reference, but add $lookup to the order endpoint to keep the API contract identical',
            ],
            answer: 1,
            explanation:
              'This is the golden rule in miniature: the relational habit says normalize, but the access pattern says items are always fetched with the order and bounded by business rule — textbook 1:few embedding. You also get atomicity for free: order plus items commit in one document write, no transaction needed. Option C imports the join cost onto a hot path to preserve a schema shape nobody queries. Reference is for unbounded or independently accessed children, and this is neither.',
          },
          {
            question:
              'Your API renders a feed of reviews, each showing the reviewer’s name and photo. The endpoint runs a $lookup from reviews into users on every request, and p95 latency degrades as traffic grows. What is the schema-level fix?',
            options: [
              'Extended reference: copy name and photo into each review at write time, index the read path, and fan out an updateMany on the rare occasions a user renames',
              'Add an index on users._id so the $lookup is faster',
              'Cache the $lookup results in Redis with a 60-second TTL',
            ],
            answer: 0,
            explanation:
              'A $lookup on the hottest read path is the smell that data accessed together is not stored together. The extended reference pattern fixes it at the source: copy exactly the displayed fields (not the email, not the whole user) and pay a rare, cheap updateMany on rename instead of a join per request. users._id is already indexed automatically, so option B buys little. Caching can mask the symptom but adds invalidation complexity while the schema keeps generating the problem.',
          },
          {
            question:
              'A weather platform ingests one reading per sensor per minute and dashboards show hourly aggregates. Storage is ballooning and hourly aggregation queries scan millions of tiny documents. Which pattern, and what is the key constraint that makes it safe?',
            options: [
              'Outlier pattern — flag the busiest sensors and give them overflow documents',
              'Computed pattern alone — maintain one all-time stats document per sensor',
              'Bucket pattern — one document per sensor per hour holding that hour’s readings plus pre-computed count/sum/min/max; safe because the array is bounded by construction at 60 elements',
            ],
            answer: 2,
            explanation:
              'Time-series with fixed-window aggregate reads is exactly what the bucket pattern is for: 60× fewer documents, better compression, and the dashboard becomes a single document fetch when you fold in computed fields. The load-bearing detail is the bound: a bucket can only ever hold 60 readings, so the embedded array can never creep toward 16 MB — unlike a generic embedded array. Outlier solves skew between documents, not volume; a single all-time stats doc loses the per-hour granularity the dashboard needs.',
          },
          {
            question:
              'A user deleted their account last month, but their reviews still appear in product listings with a broken avatar. The delete endpoint has correct cascade code and passes its tests. What is the most likely explanation?',
            options: [
              'MongoDB’s foreign key checks were disabled on the reviews collection',
              'Some other write path — an older endpoint, an admin script, a bulk job — deleted users without cascading; with no FK constraints the database cannot refuse orphaning writes, which is why orphan-sweep jobs exist',
              'Replication lag: the deletes have not reached the secondary serving the listings',
            ],
            answer: 1,
            explanation:
              'There are no foreign key checks to disable — that is the point. In MongoDB, referential integrity is only as strong as the union of every code path that ever wrote data, and one correct endpoint does not retroactively fix pre-existing orphans or protect against the admin script that forgot a collection. Replication lag is measured in seconds, not a month. The structural answer: application-level cascades where you control the path, plus scheduled orphan sweeps as the audit for everywhere you do not.',
          },
          {
            question:
              'You need to add a validator to a 200M-document orders collection where roughly 5% of legacy documents predate the current shape. The team wants writes protected without an incident. What is the right rollout?',
            options: [
              'validationLevel: strict, validationAction: error — protection means enforcement from day one',
              'validationLevel: moderate, validationAction: warn — observe violations in logs, fix the offending writers, then collMod to error; moderate keeps legacy documents writable throughout',
              'Skip validators and rewrite all 200M documents to the new shape first',
            ],
            answer: 1,
            explanation:
              'strict + error would validate updates to the 10M legacy documents against a schema they never met — routine writes start failing immediately, which is the incident. moderate exempts documents that do not currently conform, and warn converts violations into log lines so you can find the code path still writing bad shapes before enforcement. Rewriting 200M documents up front inverts the risk: a massive migration to avoid a two-line collMod. Lazy migration via schema_version pairs naturally with this rollout.',
          },
          {
            question:
              'Two designs for "users follow users": (A) a followers array of user IDs embedded on each user document; (B) a follows collection with { follower_id, followee_id, created_at } and indexes on both IDs. The product has a handful of celebrity accounts with millions of followers. Which design, and why?',
            options: [
              'A — follower lists are always displayed on the profile, so embed what is accessed together',
              'A, but with the outlier pattern bolted on for celebrity accounts',
              'B — M:N with unbounded, heavily skewed cardinality is exactly what a junction collection is for: no 16 MB ceiling, pagination and counts are indexed queries, and the relationship can carry metadata like created_at',
            ],
            answer: 2,
            explanation:
              'Follows are many-to-many and unbounded — a celebrity with 2M followers makes the embedded array physically impossible (2M ObjectIds ≈ 24 MB, past the limit before you store anything else). The junction collection handles skew natively: both directions are indexed queries, follower counts are computed-pattern counters, and created_at rides along free. Option B-with-outlier can be made to work but hand-rolls pagination across overflow documents to preserve an embedding that buys nothing — the profile page shows a paginated list, which is an indexed query either way.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
