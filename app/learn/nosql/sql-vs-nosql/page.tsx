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
  title: 'SQL vs NoSQL: When to Use What',
  description:
    'What NoSQL actually solves (and the "faster" myth), CAP and BASE without the hand-waving, the four NoSQL families, and real case studies — Discord, Netflix, Slack, ClickUp — that show how production teams actually choose.',
};

export default function SqlVsNosqlPage() {
  return (
    <article>
      <LessonHeader
        section="NoSQL & MongoDB · 01"
        title="SQL vs NoSQL: When to Use What"
        intro="Somewhere right now a team is migrating from Postgres to MongoDB because someone read that NoSQL is faster. Somewhere else a team is forcing a social graph into MySQL join tables because SQL is what they know. Both are about to have a bad year. This lesson gives you the actual decision framework — what problem each family of databases was built to solve — and then walks through five real systems (Discord, Netflix, Slack, ClickUp, and a Quran reading app) to show how the choice plays out when the workload is real."
      />

      <ConceptBlock title="What problem NoSQL actually solves">
        <p>
          Relational databases make three assumptions: your data has a fixed schema, it fits neatly
          into rows and columns, and every read needs the latest write. For decades those held. Then
          three pressures broke them. <strong>Volume</strong>: when one table needs more machine
          than exists, SQL&apos;s answer — a bigger server — runs out; you learned in{' '}
          <Link href="/learn/databases/scaling" className="text-primary underline">
            the scaling lesson
          </Link>{' '}
          that sharding Postgres is possible but permanently expensive. NoSQL stores were designed
          shard-first: horizontal scale across commodity boxes is the default mode, not the last
          resort. <strong>Velocity</strong>: when a mobile app ships new event types every sprint,
          every new field is an <code>ALTER TABLE</code> and a coordinated deploy; a schema-flexible
          store lets version 12 of the app write fields version 8 never heard of.{' '}
          <strong>Variety</strong>: when your data is naturally a nested object — a user profile
          with preferences, addresses, and history — relational storage shreds it across five tables
          and reassembles it with joins on every read. A document store keeps the object whole and
          stores data <strong>in the shape you access it</strong>.
        </p>
        <p>
          Now the myth. <strong>NoSQL is not &quot;faster.&quot;</strong> A single-row primary-key
          lookup in Postgres and a single-document <code>_id</code> fetch in MongoDB are both
          sub-millisecond B-tree reads — the engines are more alike than the marketing admits. When
          teams see MongoDB &quot;beat&quot; Postgres, it&apos;s almost always because the document
          model eliminated five joins, or because writes were configured with a weaker durability
          guarantee, or because the data was pre-shaped for the query. Those are modeling wins, not
          engine magic — and a well-indexed Postgres with a JSONB column often matches them. Choose
          NoSQL for <em>scale-out, schema flexibility, or access-pattern fit</em>. If you choose it
          for raw speed, you&apos;ll pay the consistency and query-power costs and collect nothing.
        </p>
      </ConceptBlock>

      <ConceptBlock title="CAP: the theorem you only meet during an outage">
        <p>
          CAP sounds academic until the first network partition. The statement: in a distributed
          system, when the network splits, you can keep at most two of <strong>Consistency</strong>{' '}
          (every read sees the latest write), <strong>Availability</strong> (every request gets an
          answer), and <strong>Partition tolerance</strong> (the system survives the split). Since
          real networks <em>do</em> split — a fiber cut, a bad router, an AZ outage — partition
          tolerance isn&apos;t optional. The real choice is C vs A <em>during the partition</em>.
          Watch it happen: two datacenters replicating a user&apos;s cart, and the link between them
          dies.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Network partition: the moment CP and AP diverge"
        leftActor="Node A (Virginia)"
        rightActor="Node B (Frankfurt)"
        steps={[
          {
            from: 'left',
            label: 'Normal operation: write replicates',
            detail:
              'A user adds an item to their cart via Node A. A commits the write and streams it to B. Both nodes agree within milliseconds. Life is good.',
          },
          {
            from: 'right',
            label: 'ACK — replicas in sync',
            detail: 'B confirms. Any read, on either side of the Atlantic, sees the same cart.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'PARTITION — transatlantic link drops',
            detail:
              'A router failure severs A from B. Both nodes are healthy and reachable by their local users — they just cannot see each other. This is the moment CAP is about.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'Write arrives at A: user adds another item',
            detail:
              'A cannot replicate to B. Now the system must choose. CP choice: A refuses (or blocks) the write until it can confirm with a quorum — the user in Virginia sees an error, but no node ever serves stale data. This is Postgres with sync replication, or MongoDB writing with majority write concern.',
            tone: 'warn',
          },
          {
            from: 'right',
            label: 'Read arrives at B: what does Frankfurt say?',
            detail:
              'CP choice: B knows it may be stale, so it refuses reads (or steps down) — users near B get 503s until the partition heals. AP choice: B answers with the cart it has — possibly missing the last item — and stays available. This is Cassandra or DynamoDB territory.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'Partition heals — reconciliation',
            detail:
              'The link returns. CP systems simply catch the lagging node up; nothing conflicting was ever accepted. AP systems may have accepted conflicting writes on both sides and must merge them — last-write-wins, vector clocks, or application logic. Eventual consistency means "eventually, after this cleanup."',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Picking a side: 503s or stale reads?">
        <p>
          Every distributed store has picked a default. <strong>PostgreSQL and MySQL</strong> with
          replication behave CP: one primary owns the truth, and if it&apos;s unreachable you wait.{' '}
          <strong>MongoDB&apos;s default is CP</strong> too — a replica set elects a single primary,
          and during a partition the minority side stops accepting writes.{' '}
          <strong>Cassandra and DynamoDB choose AP</strong>: every node keeps answering, and the
          system reconciles later. Neither is &quot;better&quot; — they answer different failure
          questions. A payment ledger cannot tolerate two nodes both believing they debited the
          account, so it must be CP and eat the downtime. A shopping cart or a like counter can
          tolerate a few seconds of staleness far better than it can tolerate refusing customers, so
          AP wins. The one-sentence interview answer:{' '}
          <em>
            &quot;Can I tolerate stale reads, or can I tolerate 503s? Pick the failure you can live
            with.&quot;
          </em>
        </p>
      </ConceptBlock>

      <CompareTable
        caption="ACID vs BASE — who is responsible for correctness?"
        columns={['Guarantee', 'ACID (relational)', 'BASE (typical NoSQL)']}
        rows={[
          [
            'Atomicity',
            'A transaction is all-or-nothing — transfer money and both rows change or neither does',
            'Best effort; a failed multi-record operation may need compensating writes you build yourself',
          ],
          [
            'Consistency (rules)',
            'Constraints, foreign keys, and CHECKs enforced by the database at commit',
            'The application is responsible for invariants — nothing stops an orphaned reference',
          ],
          [
            'Isolation',
            "Concurrent transactions do not see each other's half-finished work",
            'Eventual consistency is typical — readers may see intermediate or stale states',
          ],
          [
            'Durability',
            'Committed means fsynced — a crash does not lose acknowledged writes',
            'Configurable: write concerns / consistency levels trade durability for latency',
          ],
          [
            'Where the burden lives',
            'In the database — you declare rules once, the engine enforces them forever',
            'In your code — every service that writes must uphold every invariant, every time',
          ],
        ]}
      />

      <ConceptBlock title="BASE is a trade, not a downgrade">
        <p>
          The table&apos;s last row is the one that matters. ACID puts correctness in the database;
          BASE (Basically Available, Soft state, Eventually consistent) moves it into your
          application code — which means it&apos;s now distributed across every service, every
          version, every intern&apos;s PR. That&apos;s a real cost, and it&apos;s why financial
          systems stay relational. But note the nuance:{' '}
          <strong>MongoDB single-document writes are fully atomic</strong>, and since a well-modeled
          document holds what a SQL transaction would span five tables to update, most operations
          never need more. MongoDB 4.0+ even offers multi-document ACID transactions when you do.
          The BASE/ACID line is blurrier than the acronyms suggest — what never blurs is{' '}
          <em>who enforces your invariants</em>.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The four NoSQL families">
        <p>
          &quot;NoSQL&quot; is a negation, not a category — the four families under the umbrella
          have less in common with each other than some of them have with Postgres. What actually
          distinguishes them is the <strong>shape of the access pattern each was built for</strong>:
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The four NoSQL types — one canonical product and the workload it exists for"
        columns={['Family', 'Canonical products', 'Built for this workload']}
        rows={[
          [
            'Document',
            'MongoDB · Firestore · CouchDB',
            'Hierarchical objects fetched as a unit — API backends, content, user profiles. "Give me the whole task with its subtasks in one read."',
          ],
          [
            'Key-value',
            'Redis · DynamoDB',
            'Blazing lookups by exact key — sessions, caches, rate limiters, leaderboards. No queries, no scans: GET key, sub-millisecond.',
          ],
          [
            'Wide-column',
            'Cassandra · HBase · Bigtable',
            'Massive write throughput on time-ordered data — chat messages, sensor readings, event logs. One query shape, planned up front, served at any scale.',
          ],
          [
            'Graph',
            'Neo4j · Amazon Neptune',
            'Traversing relationships is the query — friends-of-friends, fraud rings, recommendations. Where SQL needs N self-joins, a graph walks edges natively.',
          ],
        ]}
      />

      <ConceptBlock title="Reading the table like an engineer">
        <p>
          Two adjacent families round out the map — <strong>time-series stores</strong> (InfluxDB,
          TimescaleDB) for metrics and IoT, and <strong>search engines</strong> (Elasticsearch) for
          full-text and faceted queries — but the four above cover the decisions you&apos;ll
          actually face. Notice the trade running through the table: as you move from document
          toward key-value and wide-column,{' '}
          <strong>query flexibility drops and throughput rises</strong>. Redis will not let you ask
          &quot;which sessions belong to users in Dhaka&quot; — it will let you fetch a million
          sessions per second by key. Cassandra demands you know your query shape at table-design
          time; in exchange it ingests writes at rates that would melt a single Postgres primary.
          The family you pick is a bet on your access pattern staying roughly the shape it is today.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The decision framework — and why the real answer is usually 'both'">
        <p>
          <strong>Reach for SQL when</strong>: the workload is join-heavy across normalized entities
          (inventory, ledgers, anything with many-to-many pivot tables); ACID is non-negotiable
          (payments, medical records); you need ad-hoc reporting — GROUP BY, window functions,
          questions nobody predicted at design time; or compliance demands enforced schema (PCI-DSS,
          HIPAA). <strong>Reach for NoSQL when</strong>: the schema genuinely evolves every sprint;
          the data is naturally a nested document you always fetch whole; write throughput is
          extreme (event ingestion at 100k+ writes/sec); or the data must exceed one machine and you
          want sharding to be table stakes rather than a migration project. And the default that
          beats both: <strong>start with Postgres</strong>. It handles semi-structured data (JSONB),
          full-text search, and hundreds of millions of rows — you&apos;ll know from measurement,
          not vibes, when a workload has outgrown it.
        </p>
        <p>
          Because here is what every real production system converges on:{' '}
          <strong>polyglot persistence</strong> — each workload on the store shaped like it. Not a
          compromise; the actual end state:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# One backend, four stores — each doing the one thing it's best at

Orders, payments, users     →  PostgreSQL     # ACID, joins, constraints
Session cache, rate limits  →  Redis          # TTL keys, sub-ms reads
Activity events, analytics  →  MongoDB        # high write volume, flexible shape
Full-text product search    →  Elasticsearch  # relevance ranking, facets

# The pattern: the relational core holds the money and the truth;
# specialized stores absorb the workloads that would hurt it.`}</pre>
        <p>
          The skill this lesson is really teaching is not &quot;SQL or NoSQL&quot; — it&apos;s{' '}
          <strong>decomposing a system into workloads</strong> and matching each to a store. The
          five case studies below are that skill demonstrated by teams at scale. For each, watch the
          same three beats: the shape of the workload, why relational hurt (or didn&apos;t), and
          what they chose.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Case study 1: Discord — messages at scale">
        <p>
          <strong>The workload</strong>: 100M+ messages per day, and essentially one query shape —{' '}
          <em>&quot;give me the recent messages for this channel, newest first.&quot;</em> Nobody
          joins messages against anything; they scroll them. <strong>Why relational hurt</strong>:
          Discord started on Postgres, and a single messages table buckled under the combined
          read/write load — this is the write-volume wall from the scaling lesson, where replicas
          don&apos;t help because every replica replays every write.{' '}
          <strong>What they chose</strong>: Cassandra, a wide-column store, with each message keyed
          by <code>(channel_id, message_id)</code> — the partition key puts all of a channel&apos;s
          messages together, and Snowflake message IDs encode time so &quot;newest first&quot; is
          the natural sort order. Cassandra&apos;s AP posture fits too: a chat message arriving
          200ms stale on one replica is invisible; the app being down is not. (They later moved hot
          data to ScyllaDB — same model, different engine.) <strong>The transferable lesson</strong>
          : when the access pattern is a single composite-key lookup at brutal write volume,
          wide-column is the purpose-built answer. The same design in MongoDB — a compound index on{' '}
          <code>{'{ channel_id: 1, _id: -1 }'}</code> — works fine into the hundreds of millions of
          documents; Discord&apos;s scale is where it stops being fine.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Case study 2: Netflix — content metadata">
        <p>
          <strong>The workload</strong>: hundreds of content types — movies, episodes, trailers,
          documentaries — each with different fields, read enormously more than written, and always
          fetched as a complete card. <strong>Why relational hurt</strong>: modeling &quot;every
          type has different fields&quot; relationally meant 50+ tables, and rendering one content
          card meant joining a fistful of them — availability windows per region, translations per
          locale, type-specific attributes. <strong>What they chose</strong>: a document store with{' '}
          <strong>polymorphic documents</strong> — shared base fields, type-specific fields nested,
          availability and translations embedded right in the document:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// One self-contained document — rendering a card is one read, zero joins
{
  _id: "tt1234567",
  type: "movie",                    // or "episode", "short", "documentary"
  title: "Stranger Things",
  genres: ["drama", "sci-fi"],
  runtime_minutes: 142,             // movie-specific; episodes carry season/episode instead

  availability: [                   // replaces a whole join table
    { region: "US", available_from: ISODate("2022-01-01"), quality: ["4K", "HDR"] },
    { region: "UK", available_from: ISODate("2022-02-01"), quality: ["HD"] }
  ],
  translations: {                   // replaces the i18n join table
    es: { title: "...", description: "..." },
    de: { title: "...", description: "..." }
  }
}`}</pre>
        <p>
          The read path collapses to <code>find_one</code> by <code>_id</code>. This works because
          the workload is read-dominated and the embedded data is <em>bounded</em> — a title has
          dozens of regions and locales, not millions. <strong>The transferable lesson</strong>, and
          it&apos;s the golden rule of document modeling:{' '}
          <strong>
            embed what you always read together; separate what grows without bound or changes
            independently.
          </strong>{' '}
          You&apos;ll meet its relational cousin in{' '}
          <Link href="/learn/databases/schema-design" className="text-primary underline">
            the schema design lesson
          </Link>{' '}
          — same trade, different default.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Case study 3: Slack — the case where relational won">
        <p>
          <strong>The workload</strong>: ~750k organizations, each a sealed world — one
          workspace&apos;s channels, members, and messages never join against another&apos;s. But{' '}
          <em>inside</em> a workspace, the data is deeply relational: users belong to channels,
          messages thread, permissions cascade. <strong>Why relational didn&apos;t hurt</strong>:
          that inner relational richness is exactly what SQL is for — so Slack kept it.{' '}
          <strong>What they chose</strong>: PostgreSQL/MySQL <em>sharded by workspace ID</em>, with
          Redis for real-time presence and Elasticsearch for search. The tenant boundary makes
          sharding almost free: every query carries the workspace ID, so it routes to exactly one
          shard, and the dreaded cross-shard join simply never comes up. Slack is your reminder that
          this lesson&apos;s title is a real question — sometimes the answer is SQL, sharded along a
          natural seam. <strong>The transferable lesson</strong>: when data partitions naturally by
          tenant, the tenant ID is your shard key in <em>any</em> store — and one more modeling rule
          while we&apos;re here: never model membership as an unbounded array on the channel
          document (<code>members: [10,000 IDs]</code>); use a separate membership collection with
          compound indexes both directions, exactly like a SQL junction table.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Case study 4: ClickUp — the flexible-schema poster child">
        <p>
          <strong>The workload</strong>: a task has 50+ optional fields, nested subtasks, threaded
          comments — and the killer: <strong>custom fields defined per workspace</strong>. One
          customer adds a &quot;story points&quot; number, another adds a &quot;client name&quot;
          string and a &quot;billable&quot; flag. The schema is literally decided by users at
          runtime. <strong>Why relational hurt</strong>: SQL&apos;s only honest answer to
          user-defined fields is the EAV (entity–attribute–value) pattern — a three-column{' '}
          <code>field_name / field_type / field_value</code> table that turns every task load into a
          pivot, defeats the type system, and is notoriously slow at scale.{' '}
          <strong>What they chose</strong>: documents, where a task carries its own field bag:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`{
  _id: ObjectId("..."),
  workspace_id: "ws_001",
  title: "Implement dark mode",
  status: { name: "In Progress", color: "#FF6B35" },
  assignees: ["user_1", "user_2"],

  custom_fields: {                  // shaped per-workspace, at runtime
    story_points: 5,
    sprint: "Sprint 22",
    client_name: "Acme Corp",
    billable: true
  },

  subtasks: [                       // bounded — safe to embed
    { title: "Design mockup", status: "done" },
    { title: "Write CSS", status: "in_progress" }
  ]
}

// And it stays queryable — a wildcard index covers every custom subfield:
db.tasks.createIndex({ "custom_fields.$**": 1 })`}</pre>
        <p>
          <strong>The transferable lesson</strong>: &quot;schema flexibility&quot; isn&apos;t about
          developer laziness — it&apos;s for when the schema is genuinely unknowable at design time
          because your <em>users</em> define it. That&apos;s the one requirement where the document
          model isn&apos;t just convenient but categorically better than the relational workaround.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Case study 5: a Quran reading app — events and streaks">
        <p>
          A scale you can actually picture: a Quran reading app tracking user activity —{' '}
          <em>&quot;user 1234 spent 300 seconds reading&quot;</em> — and computing daily streaks
          from it. <strong>The workload</strong>: events are write-heavy (a batch per user per
          session), each is a small self-contained record with a slug, a value, a timestamp, and a
          timezone, and they&apos;re never joined against anything — they&apos;re aggregated per
          user. The streak is one small document per user (current streak, longest streak), fetched
          and rewritten as a unit. <strong>Why the choice tilted NoSQL</strong>: event types kept
          multiplying as the app evolved — new slugs, new optional fields, shipped without a single
          migration — and the access pattern is purely document-centric:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`// events — append-heavy, flexible shape, aggregated per user
{ user_id: 1234, slug: "seconds_spent_reading_the_quran",
  value: 300.0, timestamp: 1714000000, timezone: "Asia/Dhaka" }

// streaks — one doc per user, read and rewritten as a unit
{ user_id: 1234, current_streak: 7, longest_streak: 30 }`}</pre>
        <p>
          But notice what the same backend did <em>not</em> move: announcements and admin actions —
          structured, relational, low-volume — stayed in PostgreSQL. That&apos;s polyglot
          persistence at ordinary scale: not a Netflix luxury, just a team routing two different
          workload shapes to two different stores. <strong>The transferable lesson</strong>: the
          framework applies at 10k users the same as at 100M — classify the workload, not the
          company size.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The pattern across all five">
        <p>
          Line the case studies up and the framework writes itself. Discord: one query shape,
          extreme writes → wide-column. Netflix: polymorphic, read-heavy, fetched whole → documents.
          Slack: relational inside a natural tenant boundary → sharded SQL. ClickUp: user-defined
          schema → documents. The Quran app: flexible events beside relational records → both.
          Nobody asked &quot;is NoSQL better?&quot; — they asked{' '}
          <strong>&quot;what shape is this workload, and which store is that shape?&quot;</strong>{' '}
          That question, asked per-workload rather than per-company, is the entire lesson.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'NoSQL solves three specific problems — horizontal scale-out, schema flexibility, and storing data in the shape you access it. It is not generically "faster"; apparent speed wins are modeling wins (fewer joins) or relaxed durability, not engine magic.',
          'CAP in practice: partitions happen, so during one you choose consistency (refuse/block — CP: Postgres, MongoDB default) or availability (answer possibly-stale — AP: Cassandra, DynamoDB). Ask: can I tolerate stale reads, or can I tolerate 503s?',
          'ACID keeps invariants in the database; BASE moves them into your application code. MongoDB blurs the line — single-document writes are atomic, and 4.0+ has multi-document transactions — but who enforces correctness never blurs.',
          'Four families, four shapes: document (MongoDB — hierarchical objects read whole), key-value (Redis — exact-key lookups), wide-column (Cassandra — one query shape at extreme write volume), graph (Neo4j — relationship traversal as the query).',
          'Default to Postgres; move a workload only when measurement shows it has outgrown it. Real systems end up polyglot — Postgres for orders, Redis for cache, Mongo for events — matching each workload to the store shaped like it.',
          'The case-study skill: classify the workload shape, not the company. Discord (wide-column), Netflix (documents), Slack (sharded SQL!), ClickUp (documents for user-defined fields), and a Quran app running Mongo and Postgres side by side all applied the same framework.',
        ]}
      />

      <PracticeLab
        title="SQL vs NoSQL"
        intro="No database needed — these are architecture exercises. Write your answer before opening the solution; the reasoning is the deliverable, exactly as it would be in a design review."
        exercises={[
          {
            prompt:
              'A fitness app ingests workout events: 40k writes/sec at peak, each event is { user_id, exercise_slug, value, timestamp }, new exercise types ship monthly, and the only queries are "events for user X in date range" and per-user aggregates. Pick a store and justify it in three sentences: workload shape, why relational would hurt, why your pick fits.',
            hint: 'Match it to a case study. Is the query shape known up front? Is anything ever joined?',
            solution:
              'Workload shape: append-heavy, self-contained events, no joins, one\nquery shape (by user + time), schema drifting monthly.\n\nWhy relational hurts: 40k writes/sec pushes a single Postgres primary\nhard, and every new event field is an ALTER TABLE + deploy.\n\nPick: a document store (MongoDB) with a compound index\n{ user_id: 1, timestamp: -1 } — this is the Quran-app events workload\nalmost exactly. At Discord-scale write volume (10x this), wide-column\n(Cassandra) keyed by (user_id, timestamp) becomes the stronger answer.\n\nAlso defensible: Postgres with a JSONB payload column and monthly\npartitions — IF 40k/sec is peak-burst, not sustained.',
            explanation:
              'The point is the classification, not the brand name. Append-heavy + no joins + evolving shape + known query pattern is the event-ingestion profile, and it maps to document or wide-column depending on volume. If you reached for a graph store or normalized SQL tables, re-read the four-families table: nothing here traverses relationships or joins entities.',
          },
          {
            prompt:
              'An e-commerce startup asks you to sketch a polyglot architecture for: (a) orders and payments, (b) user sessions and per-IP rate limiting, (c) clickstream events for the analytics team, (d) product full-text search. Assign each workload a store and give a one-line reason per assignment.',
            hint: 'One of these four involves money. Start there — that assignment is non-negotiable — then match the other three to the family table.',
            solution:
              '(a) Orders & payments  → PostgreSQL\n    ACID transactions and foreign keys; money moves all-or-nothing,\n    and the database — not app code — must enforce that.\n\n(b) Sessions & rate limits → Redis\n    Exact-key lookups with TTL; sessions expire themselves, and\n    INCR + EXPIRE is a rate limiter in two commands.\n\n(c) Clickstream events → MongoDB (or Cassandra at higher volume)\n    High write volume, flexible event shape, never joined —\n    keep this load off the Postgres primary entirely.\n\n(d) Product search → Elasticsearch\n    Relevance ranking, typo tolerance, and facets are a search\n    engine’s job; Postgres full-text is the "good enough" fallback.',
            explanation:
              'This is the polyglot sketch from the lesson applied cold: the relational core holds the money and the truth, and each specialized store absorbs a workload that would hurt it. The common junior mistake is one database for everything — either Postgres groaning under clickstream writes, or (worse) orders in a store with app-enforced invariants.',
          },
          {
            prompt:
              'Blind-match each scenario to the case study it rhymes with, and name the store family: (1) an IoT platform ingesting 200k sensor readings/sec, always queried as "readings for device D, latest first"; (2) a CMS where every article type has different fields and editors invent new types quarterly; (3) a B2B invoicing SaaS where each customer’s data is fully isolated but internally relational; (4) a project tool where every customer defines their own task fields.',
            hint: 'One of these should NOT leave SQL.',
            solution:
              '(1) → Discord. One composite-key query shape at extreme write\n    volume → wide-column (Cassandra), keyed (device_id, timestamp).\n\n(2) → Netflix. Polymorphic content, read-heavy, fetched whole →\n    document store with shared base fields + type-specific nesting.\n\n(3) → Slack. Relational inside a natural tenant seam → SQL,\n    sharded by customer_id. Invoicing also wants ACID — double\n    reason to stay relational.\n\n(4) → ClickUp. User-defined schema is the one thing SQL cannot\n    model without EAV → document store with a custom-field bag\n    and a wildcard index.',
            explanation:
              'If you matched (3) to a NoSQL store, note the two independent signals pointing at SQL: rich internal relations (the Slack signal) and financial records needing ACID (the framework signal). Case-study pattern-matching is how these decisions actually get made in design reviews — few workloads are novel.',
          },
          {
            prompt:
              'A teammate proposes migrating your order system from Postgres to MongoDB "because NoSQL scales better and we’ll need it eventually." Current load: 2M orders total, ~50 writes/sec, and the finance team runs ad-hoc revenue reports weekly. Write the 4–5 sentence design-review response.',
            hint: 'Three separate flaws: the workload classification, the "eventually" argument, and what happens to the finance team’s reports.',
            solution:
              'Orders are the canonical ACID workload — multi-row invariants\n(order + payment + inventory) that the database should enforce, not\napplication code. At 50 writes/sec and 2M rows we are at roughly\n1/1000th of a single tuned Postgres’s capacity — there is no scaling\nproblem to solve, and "eventually" is answered by the escalation\nladder (indexes, caching, replicas) long before a store migration.\nThe finance team’s ad-hoc reports are exactly the GROUP BY /\nwindow-function workload SQL is best at and document stores are\nweakest at. If a specific workload later outgrows Postgres — say\norder-event history at high volume — we move THAT workload, not the\nsystem of record. Recommend: no migration; revisit when a measured\nbottleneck exists.',
            explanation:
              'This exercise is the "faster/scales better" myth in its natural habitat. The response demonstrates all three lesson tools: workload classification (orders = ACID + reporting = SQL), the measure-first discipline from the scaling lesson, and polyglot thinking (migrate a workload, never "the database").',
          },
          {
            prompt:
              'Your AP key-value store (Dynamo-style) served a shopping cart during a network partition: node A accepted "add headphones" while node B accepted "remove laptop" for the same cart. The partition heals. Describe what the system must now do, what last-write-wins would do here and why that’s wrong, and name one workload from this lesson where you would genuinely accept this mess as the cost of availability.',
            hint: 'Both writes are legitimate. Which reconciliation strategy keeps both?',
            solution:
              'On heal, the system detects two divergent versions of the cart and\nmust reconcile. Last-write-wins keeps only the later timestamp’s\nversion — so either the added headphones or the laptop removal is\nsilently discarded, even though both were real user intents. Better:\nmerge with domain logic (union of adds, honor removals — the classic\nDynamo shopping-cart merge) or surface both versions to the app.\n\nWorth it for: Discord-style chat messages — a message appearing\n200ms late or briefly out of order on one replica is invisible,\nwhile refusing writes during a partition (the CP choice) means the\napp is DOWN. Availability wins; reconciliation is cheap.\n\nNever worth it for: payments — two sides both debiting an account\nis not "reconciled" later, which is why ledgers are CP.',
            explanation:
              'This is CAP after the outage: AP systems do not avoid the consistency problem, they defer it to reconciliation time, and last-write-wins is the default that quietly loses data. The engineering judgment is knowing which workloads have cheap merges (carts, messages, counters) and which have none (money) — that boundary decides CP vs AP long before any vendor comparison.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A logistics company tracks 50k delivery vehicles reporting GPS position every 2 seconds (~25k writes/sec sustained). The only query: "positions for vehicle V over time range T, newest first." Which store fits best?',
            options: [
              'PostgreSQL with a normalized positions table and a B-tree index on vehicle_id',
              'A wide-column store (Cassandra) keyed by (vehicle_id, timestamp) — one known query shape at extreme sustained write volume',
              'A graph database, since vehicles and routes form a network',
            ],
            answer: 1,
            explanation:
              'This is the Discord profile transplanted: brutal sustained writes, zero joins, one composite-key access pattern known at design time — exactly what wide-column stores are built for. A single Postgres primary strains under 25k sustained writes/sec (replicas do not help writes), and the "vehicles form a network" framing is a trap: no query traverses relationships, so graph buys nothing.',
          },
          {
            question:
              'Your SaaS lets every customer define custom fields on their records — one adds "contract value" (number), another "region" (dropdown). A teammate proposes an SQL entity-attribute-value table: (record_id, field_name, field_value). What is the strongest argument for a document store instead?',
            options: [
              'EAV cannot store more than a few hundred distinct field names',
              'EAV turns every record load into a pivot across untyped rows and is notoriously slow, while a document store models per-record field bags natively — and a wildcard index keeps them queryable',
              'SQL cannot index text columns like field_value',
            ],
            answer: 1,
            explanation:
              'This is the ClickUp case study. EAV "works" but defeats the type system, makes every read a pivot, and degrades badly at scale — it is SQL contorting to fake schema flexibility. User-defined schema is the one requirement where documents are categorically better, not just convenient. The other options are simply false: EAV has no field-name cap, and SQL indexes text fine.',
          },
          {
            question:
              'During a network partition, your MongoDB replica set’s minority-side node stops accepting writes, and users routed to it get errors until the partition heals. In CAP terms, what is this?',
            options: [
              'A bug — a healthy node should always accept writes',
              'The CP choice: the system sacrifices availability during the partition so no node ever diverges from the true state',
              'The AP choice: the system stays available and reconciles conflicting writes later',
            ],
            answer: 1,
            explanation:
              'Working as designed. MongoDB’s default posture is CP: a single elected primary owns writes, and a node that cannot reach a majority steps down rather than risk accepting writes the other side does not know about. The AP alternative (option 3) is what Cassandra or DynamoDB would do — keep answering and merge conflicts after the heal. Neither is a bug; they are opposite answers to "stale reads or 503s?"',
          },
          {
            question:
              'A multi-tenant HR platform: each company’s data is completely isolated, but within a company, employees, departments, reviews, and payroll are heavily relational — and payroll needs ACID. The founder wants MongoDB "for scale." What does the Slack case study suggest?',
            options: [
              'MongoDB with one collection per company',
              'Sharded SQL with company_id as the shard key: the tenant boundary makes sharding cheap (every query routes to one shard), keeping ACID and joins where the workload needs them',
              'Cassandra keyed by company_id for maximum write throughput',
            ],
            answer: 1,
            explanation:
              'This is Slack’s shape exactly: relational richness inside a natural tenant seam. The tenant ID as shard key means cross-shard joins never happen, so SQL’s scaling weakness is neutralized while its strengths — ACID for payroll, joins for org structure — stay. The lesson’s recurring trap is assuming "scale" requires leaving SQL; Slack runs ~750k orgs on sharded relational databases.',
          },
          {
            question:
              'You need to store user sessions: lookup by exact session token on every request, ~1ms budget, sessions expire after 30 minutes, no query ever filters or joins them. Which store, and why?',
            options: [
              'Redis — exact-key reads at sub-millisecond latency with native TTL expiry; you need zero query flexibility, so pay for none',
              'MongoDB — sessions are documents, and flexibility helps later',
              'PostgreSQL — sessions relate to users, so keep them near the users table',
            ],
            answer: 0,
            explanation:
              'Pure key-value shape: exact-key access, latency-critical, self-expiring, never queried. Redis’s TTL handles expiry with no cleanup job. The "flexibility helps later" instinct is how teams pick a heavier store than the workload needs — remember the trade in the families table: as query flexibility drops, throughput rises. Buy only the flexibility the access pattern uses.',
          },
          {
            question:
              'A streaming service renders title cards from metadata: dozens of content types with different fields, availability windows per region, translations per locale — read 10,000× more than written, always fetched as a whole card. The current SQL version joins 9 tables per card. Best move?',
            options: [
              'Add a covering index to each of the 9 tables',
              'Precompute cards into a Redis hash per title',
              'Model each title as a self-contained polymorphic document — embedded availability and translations, one read per card, no joins — because the data is read-dominated and the embedded lists are bounded',
            ],
            answer: 2,
            explanation:
              'The Netflix case study verbatim. The embedding rule holds: embed what you always read together (availability, translations — bounded lists), separate what grows unboundedly. Indexes make each of 9 joins faster but you still pay 9 joins; Redis precomputation can layer on top but is a cache, not a data model — something must still own the queryable truth, and a polymorphic document does that in one read.',
          },
          {
            question:
              'A Quran reading app stores reading events (write-heavy, evolving fields, aggregated per user) in MongoDB and admin announcements (structured, low-volume, relational) in PostgreSQL. A new engineer calls this "inconsistent" and wants everything in one database. What is the correct defense?',
            options: [
              'Agree — one database is always simpler to operate',
              'This is polyglot persistence: the two workloads have opposite shapes, and each sits in the store shaped like it; consolidating means one workload runs on the wrong store',
              'Move both to MongoDB, since it now supports multi-document transactions',
            ],
            answer: 1,
            explanation:
              'Two stores is real operational cost — but the workloads genuinely diverge: append-heavy flexible events versus structured relational records. Consolidating to Postgres puts high-volume event writes on the primary serving admin data; consolidating to Mongo gives up enforced schema and relational queries for the structured side. Polyglot persistence is not architecture astronautics at small scale — it is the framework applied per-workload, which is the entire lesson.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
