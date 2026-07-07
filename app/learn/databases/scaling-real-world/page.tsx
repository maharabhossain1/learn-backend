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
  title: 'Scaling in the Real World',
  description:
    'Six real scaling war stories — Instagram, Notion, Shopify, Discord, Figma, and a small Quran app — mapped onto the 7-rung escalation ladder, so you can recognize which story is yours before you copy the wrong one.',
};

export default function ScalingRealWorldPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 11"
        title="Scaling in the Real World"
        intro="The previous lesson gave you the 7-rung escalation ladder: indexing, caching, pooling, denormalization, partitioning, read replicas, sharding. This lesson is the evidence. Six engineering teams — five famous, one deliberately small — hit a real wall, published what happened, and every one of their solutions is a rung you already know. Read these as pattern-matching material: when your database starts hurting, the fastest diagnosis is recognizing whose story you're living."
      />

      <ConceptBlock title="Instagram: sharding Postgres with three engineers">
        <p>
          Early Instagram ran on Django and Postgres with a famously tiny team, and by 2011–2012
          they were storing tens of millions of photos and the likes, comments, and relationships
          around them. The bottleneck was the classic rung-7 trigger from{' '}
          <Link href="/learn/databases/scaling" className="text-primary underline">
            lesson 10 — Scaling Databases
          </Link>
          : write volume and total data size beyond what one primary could hold. What makes their
          story worth studying is <em>how cheaply</em> they sharded. Instead of buying thousands of
          machines, they created <strong>thousands of logical shards</strong> — implemented as
          Postgres <em>schemas</em>, several thousand of them — and mapped those onto a small number
          of physical servers. A shard is just a schema like <code>shard0.photos</code>; a config
          table maps logical shard → physical machine. When one machine fills up, you move some
          schemas to a new box and update the map — no rehashing, no rewriting every row&apos;s
          shard assignment.
        </p>
        <p>
          The second famous piece is <strong>ID generation</strong>. In a sharded world you
          can&apos;t use a single <code>bigserial</code> — there&apos;s no single database to hand
          out IDs. Instagram published a PL/pgSQL function that packs a snowflake-style 64-bit ID:
          41 bits of milliseconds-since-epoch, 13 bits of logical shard ID, 10 bits of a per-shard
          sequence. The result: IDs are roughly time-sortable (feeds sort by ID), globally unique,
          and — crucially — <strong>the shard is embedded in the ID</strong>, so given any photo ID
          you know exactly which shard holds it without a lookup.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Instagram-style 64-bit ID (published version, simplified)
-- | 41 bits: ms since custom epoch | 13 bits: shard id | 10 bits: sequence |

CREATE OR REPLACE FUNCTION shard_5.next_id() RETURNS bigint AS $$
DECLARE
    our_epoch  bigint := 1314220021721;
    seq_id     bigint;
    now_ms     bigint;
    shard_id   int    := 5;
BEGIN
    SELECT nextval('shard_5.table_id_seq') % 1024 INTO seq_id;
    SELECT FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000) INTO now_ms;
    RETURN ((now_ms - our_epoch) << 23) | (shard_id << 10) | seq_id;
END;
$$ LANGUAGE plpgsql;`}</pre>
        <p>
          Later, feed and activity fan-out — write-heavy, append-only, no joins — moved to
          Cassandra, which is a preview of Discord&apos;s story below. But the core lesson is the
          rung-7 move done frugally:{' '}
          <strong>logical shards decouple the sharding decision from the hardware decision</strong>.
          You commit to the key and the routing once; capacity becomes an ops task, not a rewrite.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Notion: 480 logical shards and the block that ate Postgres">
        <p>
          Everything in Notion — every paragraph, to-do, image, page — is a row in one table:{' '}
          <code>blocks</code>. By 2021 that monolithic Postgres was past terabytes, and the symptom
          that forced action was operational, not query speed:{' '}
          <strong>VACUUM could no longer keep up</strong>, and the transaction-ID wraparound clock
          was ticking — the failure mode where Postgres stops accepting writes entirely to protect
          itself. That is rung 7 territory by the book: they had already indexed, cached, and added
          replicas; the single primary itself was the wall.
        </p>
        <p>
          Their design echoes Instagram&apos;s: <strong>480 logical shards</strong> (Postgres
          schemas) spread across <strong>32 physical instances</strong>, 15 schemas per box. The
          part worth memorizing is the shard-key reasoning. They chose <code>workspace_id</code>{' '}
          (the team), not <code>block_id</code> or <code>user_id</code>, because in Notion{' '}
          <em>every request is scoped to one workspace</em>: rendering a page fetches blocks of that
          workspace, permissions resolve within a workspace, search runs within a workspace. Hash on{' '}
          <code>workspace_id</code> and virtually every query is single-shard. Hash on{' '}
          <code>block_id</code> and rendering one page becomes a scatter-gather across 480 shards.{' '}
          <strong>The right shard key is the one that appears in every hot query</strong> — the rule
          from lesson 10, demonstrated at terabyte scale.
        </p>
        <p>
          Then in 2023 they did it <em>again</em> — the double resharding. The 32 machines were
          running hot (some over 90% CPU during migrations), so they spread the same 480 logical
          shards across <strong>96 physical instances</strong>, 5 per box, using Postgres logical
          replication to sync data to the new fleet and dark reads (issuing the same query against
          old and new, comparing results) to verify correctness before the cutover. Because the 480
          logical shards never changed, no row&apos;s shard assignment moved — only which machine
          hosted which schema. That is the payoff of over-provisioning logical shards on day one:
          resharding became a hosting reshuffle instead of a re-partitioning of every row.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Shopify: pods — sharding as isolation, not just capacity">
        <p>
          Shopify runs on MySQL (Rails, Vitess-adjacent tooling of their own) and their unit of
          sharding is the <strong>pod</strong>: not just a database shard but a{' '}
          <em>full vertical slice</em> — MySQL, Redis, memcached, workers — serving one group of
          shops. The shard key is the obvious one, <code>shop_id</code>: a storefront request
          touches exactly one shop&apos;s products, orders, and inventory, so shop is the natural
          isolation boundary, the multi-tenant analogue of Notion&apos;s <code>workspace_id</code>.
        </p>
        <p>
          What&apos;s distinctive is <em>why</em> they shard this way. Shopify&apos;s nightmare
          scenario is a flash sale — one celebrity merchant dropping merch can generate more
          checkout traffic than thousands of ordinary stores combined. Pods turn that from a
          platform outage into a local event:{' '}
          <strong>a flash sale can only saturate its own pod</strong>, and every other
          merchant&apos;s checkout keeps working. Sharding here buys{' '}
          <strong>blast-radius control</strong>, not just capacity. The supporting machinery is a
          pod <em>balancer</em> that moves shops between pods — a shop is copied to the target pod,
          traffic is paused for seconds, the routing table is flipped — so a merchant that outgrows
          its neighbors can be rebalanced without a migration project. Rung 7 again, but the
          motivation is failure isolation, a dimension the ladder&apos;s &quot;capacity&quot;
          framing understates: sometimes you shard so that one tenant&apos;s worst day can&apos;t
          become everyone&apos;s.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Discord: MongoDB → Cassandra → ScyllaDB — when the workload outgrows the data model">
        <p>
          Discord&apos;s messages store is the canonical &quot;change the database&quot; story — the
          move lesson 10 calls the last resort beyond even sharding. In 2015 they launched on a
          single MongoDB replica set. By the time they passed ~100 million messages, the working set
          of data plus indexes no longer fit in RAM, and latencies became unpredictable — a
          rung-1-through-3 exhaustion at high speed. In 2017, at billions of messages, they migrated
          to <strong>Cassandra</strong>: messages are append-heavy, read by recency, never joined —
          a workload that fits a partitioned wide-column log far better than a general-purpose
          document store. They partitioned by <code>(channel_id, bucket)</code>, where a bucket is a
          time window, so one channel&apos;s history is a sequence of bounded partitions.
        </p>
        <p>
          Cassandra then produced its own war stories. <strong>Hot partitions</strong>: a huge
          server&apos;s single busy channel concentrates reads and writes on one partition, and
          reads of old history drag cold data through the cache, causing cascading latency for every
          channel sharing those nodes. Plus JVM garbage-collection pauses and a cluster that grew to
          177 nodes with mounting maintenance pain. In 2023, at{' '}
          <strong>trillions of messages</strong>, they migrated to <strong>ScyllaDB</strong> —
          Cassandra-compatible, C++, no GC — cutting the cluster to 72 nodes. The equally important
          half of the fix was architectural: Rust <em>data services</em> in front of the database
          that coalesce identical concurrent reads (a thousand clients asking for the same hot
          channel produce one database query) — recognize that? It&apos;s the cache-stampede
          mitigation from lesson 10&apos;s rung 2, applied in front of a NoSQL store.
        </p>
        <p>
          The mapping: Discord didn&apos;t skip rungs — they exhausted them, twice, and the honest
          conclusion each time was that the <em>data model</em>, not the tuning, was the mismatch.
          Changing databases is the most expensive move on the board (double writes, historical
          migration under live traffic, months of validation). It was right for a chat-log workload
          at trillions of rows. It is almost certainly not right for your CRUD app at rung 3.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Figma: climbing the ladder in public, one rung at a time">
        <p>
          Figma&apos;s 2020–2024 arc is the cleanest published example of climbing the ladder{' '}
          <em>in order</em>. In 2020 they ran one Postgres instance on the largest hardware AWS
          sold. First response: rung-3 material — tuning, PgBouncer connection pooling, upgrading
          hardware — plus read replicas (rung 6). When CPU kept trending toward 100%, the next move
          was <strong>vertical partitioning</strong>: splitting groups of related tables (
          <code>figma_files</code>, <code>organizations</code>, etc.) out of the monolith into their
          own databases. That is denormalization&apos;s cousin on the ladder — restructuring what
          lives where before splitting rows — and it bought them years, because moving a whole table
          keeps every query on that table intact.
        </p>
        <p>
          Only when individual tables themselves became too large and write-hot did they go
          horizontal (2023–24). Their sharding design has two ideas worth stealing. First,{' '}
          <strong>colos</strong> (colocations): groups of tables that are sharded together under the
          same shard key, so joins <em>within a colo</em> still work on a single shard — you give up
          cross-shard joins, but you choose the boundaries deliberately instead of losing all joins
          at once. Second, <strong>DBProxy</strong>: a query-routing service that understands the
          shard topology, routes single-shard queries, and scatter-gathers the rare cross-shard
          ones, so application code doesn&apos;t hand-roll routing. They also separated{' '}
          <em>logical sharding</em> (the application believes data is sharded, verified with dark
          reads) from <em>physical sharding</em> (data actually moves) — shipping the risky software
          change before the risky data change. Figma is the story to tell your team when someone
          proposes jumping to rung 7 first: one of the most demanding products on Postgres got a
          decade of runway from rungs 3, 4, and 6 before sharding a single table.
        </p>
      </ConceptBlock>

      <ConceptBlock title="A Quran reading app: 100M rows and the rungs nobody tweets about">
        <p>
          Now the story closest to the database you actually operate. A Quran reading app logs a{' '}
          <code>reading_events</code> row per ayah read — tens of thousands of daily users, three
          years of history, <strong>100 million rows</strong> on one modest Postgres (the same story
          plays out identically on one MongoDB instance). Symptoms: the &quot;reading history&quot;
          screen takes 4 seconds, nightly streak computation scans the whole table, storage costs
          creep. Someone says the word &quot;sharding.&quot; It is not sharding. Look at the access
          pattern first: <strong>99% of queries touch the last 90 days</strong> — streaks, recent
          history, this month&apos;s stats. Data from 2023 is read almost never. That shape has a
          rung-5 name: partition, then tier.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`-- Rung 5: monthly range partitions (pg_partman automates the lifecycle)
CREATE TABLE reading_events (
    id         bigint GENERATED ALWAYS AS IDENTITY,
    user_id    bigint      NOT NULL,
    surah      smallint    NOT NULL,
    ayah       smallint    NOT NULL,
    read_at    timestamptz NOT NULL
) PARTITION BY RANGE (read_at);

-- Hot tier: last ~3 months attached and fully indexed (user_id, read_at)
-- Warm tier: older months — detached monthly, archived to cheap storage
ALTER TABLE reading_events DETACH PARTITION reading_events_2023_06 CONCURRENTLY;

-- Keyset pagination for the history screen — no OFFSET ever:
SELECT surah, ayah, read_at
FROM reading_events
WHERE user_id = $1 AND (read_at, id) < ($2, $3)   -- cursor from last row
ORDER BY read_at DESC, id DESC
LIMIT 50;`}</pre>
        <p>
          Three rungs, no new machines. <strong>Partitioning</strong> by month means streak queries
          prune to 2–3 small partitions instead of scanning 100M rows, and archival is a{' '}
          <code>DETACH</code>, not a week-long <code>DELETE</code>.{' '}
          <strong>Hot/warm tiering</strong> keeps ~8M recent rows on the fast path with full
          indexes, while cold months live minimally indexed on cheap storage (in MongoDB: a hot
          collection plus an archive collection, or Atlas Online Archive moving 90-day-old documents
          to S3-backed queryable storage). <strong>Keyset pagination</strong> fixes the history
          screen: <code>OFFSET 5000</code> reads and discards 5,000 rows; the keyset cursor seeks
          straight to the page via the index. Result: p95 under 50ms on one instance, with headroom
          for 10× growth. This is the story most databases are living. You are probably not Discord
          — <strong>the early rungs go very, very far</strong>.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Six scaling stories at a glance"
        columns={['Company', 'Breaking point', 'What fixed it']}
        rows={[
          [
            'Instagram',
            'Photos/likes write volume beyond one Postgres primary, tiny team',
            'Rung 7 done cheap: thousands of logical shards (schemas) on few machines + snowflake IDs embedding the shard; later Cassandra for feed fan-out',
          ],
          [
            'Notion',
            'Monolithic blocks table past TB scale; VACUUM/TXID wraparound risk',
            'Rung 7: hash(workspace_id) → 480 logical shards on 32 instances; 2023 re-spread to 96 instances via logical replication + dark reads',
          ],
          [
            'Shopify',
            'One merchant’s flash sale could take down every other store',
            'Rung 7 as isolation: MySQL pods — full vertical slice per shop group keyed on shop_id, with a balancer moving shops between pods',
          ],
          [
            'Discord',
            'Chat-log workload broke each store in turn: RAM (Mongo), hot partitions + GC (Cassandra)',
            'The last resort: change the database — Cassandra (2017, billions) then ScyllaDB (2023, trillions) + Rust data services coalescing reads',
          ],
          [
            'Figma',
            'Single Postgres at max AWS hardware trending to 100% CPU',
            'The ladder in order: tuning + pooling + replicas → vertical partitioning by table group → horizontal sharding with colos + DBProxy',
          ],
          [
            'Quran app',
            '100M reading-event rows on one instance; 4s history screen, full-table streak scans',
            'Rungs 1–5, no new machines: monthly partitioning, hot/warm tiering, keyset pagination — p95 < 50ms with 10× headroom',
          ],
        ]}
      />

      <ConceptBlock title="Which story is yours?">
        <p>
          When your database hurts, match the signal before you copy anyone&apos;s solution.{' '}
          <strong>One query or screen is slow, everything else is fine?</strong> That&apos;s the
          Quran app — check indexes, pagination, and whether old data is polluting the hot path
          (rungs 1, 2, 5).{' '}
          <strong>Append-mostly time-series where 99% of reads hit recent data?</strong> Also the
          Quran app: partition by time and tier before anything distributed.{' '}
          <strong>
            Multi-tenant SaaS where every request is scoped to one tenant, and the primary itself
            (writes, VACUUM, storage) is the wall?
          </strong>{' '}
          You&apos;re Notion — shard on the tenant key, over-provision logical shards from day one.{' '}
          <strong>Multi-tenant where one tenant&apos;s traffic spike hurts everyone else?</strong>{' '}
          That&apos;s Shopify — you may want pods for isolation even before raw capacity demands it.{' '}
          <strong>Monolith with many table groups, some hot, some huge?</strong> Figma — split
          vertically by table group first; it&apos;s reversible and keeps your queries intact.{' '}
          <strong>
            A write-heavy, join-free log measured in billions where even a well-run cluster shows
            hot partitions?
          </strong>{' '}
          Only then are you Discord, and the conversation is about a purpose-built store. And notice
          the fine print in every published post: Instagram had memcached everywhere, Notion and
          Figma had tuned and replicated Postgres, Discord coalesces reads like a cache.{' '}
          <strong>Every one of these stories started with indexing and caching</strong> — the famous
          rung-7 move is what they wrote the blog post about, not where they started.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Logical shards decouple sharding from hardware: Instagram (thousands of schemas, few machines) and Notion (480 logical / 32→96 physical) both resharded by moving schemas, not rows — over-provision logical shards on day one.',
          'The right shard key is the one in every hot query: workspace_id for Notion, shop_id for Shopify. A key that forces scatter-gather on your main read path is the wrong key, whatever its distribution looks like.',
          'Sharding can buy isolation, not just capacity — Shopify’s pods exist so one merchant’s flash sale can’t take down every other store.',
          'Changing databases is the rung past sharding: Discord did it twice (Mongo → Cassandra → ScyllaDB) because the workload — a trillions-row append-only chat log — genuinely mismatched the data model. Most workloads never qualify.',
          'Figma climbed the ladder in order — tuning, pooling, replicas, vertical partitioning by table group, then sharding with colos + DBProxy — and separated logical sharding from physical data movement to de-risk the cutover.',
          'You are probably the Quran app, not Discord: partitioning + hot/warm tiering + keyset pagination took 100M rows from 4s to <50ms on one instance. Every famous story started with indexing and caching.',
        ]}
      />

      <PracticeLab
        title="Scaling in the Real World"
        intro="Paper exercises — no database needed. For each scenario, commit to an answer (rung number, case study, shard key) before opening the solution. The value is in arguing your position, not guessing the label."
        exercises={[
          {
            prompt:
              'A B2B analytics SaaS: every dashboard request is scoped to one customer account. The single Postgres primary is at 85% storage, autovacuum falls behind weekly, and write TPS is climbing 15% a month. Reads are fine. Name the rung, the case study that matches, and justify in 2–3 sentences.',
            hint: 'Which resource is actually exhausted — read capacity, or the primary itself? And which published story had exactly that symptom set?',
            solution:
              'Rung 7 (sharding). Case study: Notion.\n\nJustification: the wall is the primary itself — storage, vacuum debt,\nand write growth — which replicas (rung 6) cannot fix, since every\nreplica replays every write. The workload is tenant-scoped like\nNotion’s blocks table, so hash(account_id) makes nearly every query\nsingle-shard. Copy the Notion playbook: many logical shards (e.g. 480\nschemas) over few physical instances, so future resharding moves\nschemas, not rows.',
            explanation:
              'The tell that separates rung 6 from rung 7 is which side of the read/write split is saturated. "Reads are fine" plus vacuum/storage/write pressure is the Notion signature. If the question had said "reads saturate the primary but writes are flat," the answer would have been rung 6 and no case study on this list would have needed sharding.',
          },
          {
            prompt:
              'Design the shard key for a multi-tenant project-management SaaS (tenants = companies, from 3-person startups to 40,000-employee enterprises). Candidate keys: task_id, user_id, tenant_id. Pick one, state the routing rule, and name the biggest risk of your choice plus the mitigation the case studies suggest.',
            hint: 'Which key appears in every hot query? And what happens when one tenant is 1000× the size of the median — which company solved that?',
            solution:
              'Key: tenant_id. Routing: shard = hash(tenant_id) % N_LOGICAL, with a\nlookup table mapping logical shard → physical instance (Instagram /\nNotion pattern).\n\nWhy not the others:\n- task_id: rendering one project board becomes a scatter-gather\n  across every shard — the Notion anti-example (block_id).\n- user_id: tasks are shared across users in a tenant, so most queries\n  would still cross shards.\n\nBiggest risk: tenant skew — the 40,000-employee enterprise becomes a\nhot shard. Mitigations: (a) the routing table lets you assign a whale\ntenant a dedicated physical instance (Shopify’s pod-balancing move);\n(b) monitor per-shard load and rebalance schemas, not rows.',
            explanation:
              'Shard-key design is query-pattern design. tenant_id wins because permissions, boards, search, and reporting are all tenant-scoped — the Notion argument. The skew problem is why the logical/physical split matters: with hash-only routing a whale tenant is stuck; with a routing table, isolating one tenant is an ops change, which is exactly what Shopify’s pod balancer does with shops.',
          },
          {
            prompt:
              'An IoT platform stores sensor readings: 40M new rows/day, dashboards query the last 24 hours, compliance requires 2 years of retention, and a monthly report scans one full month. The team is split between "add two read replicas" and "partition by day." Decide, and say what each option would and wouldn’t fix.',
            hint: 'Replicas copy ALL data to more machines and every replica replays every write. What is the actual pain: read concurrency, or the size of the table each query wades through?',
            solution:
              'Partition by time (daily or monthly), not replicas.\n\nWhat partitioning fixes: dashboard queries prune to 1–2 partitions\ninstead of a 2-year table; the monthly report scans ~30 partitions\nsequentially without touching the rest; retention becomes DETACH/DROP\ninstead of a giant DELETE; per-partition VACUUM keeps up with 40M\nrows/day.\n\nWhat replicas would NOT fix: each replica holds the same bloated\n2-year table and replays all 40M daily inserts, so every query is\nslow everywhere — you’d pay 3× hardware to run the same bad scans\nconcurrently. Replicas become worth adding later IF dashboard read\nconcurrency saturates the (now well-partitioned) primary.',
            explanation:
              'This is the Quran-app story at industrial volume: time-skewed access over append-only data is rung 5’s home turf. Replicas scale the number of simultaneous readers, not the cost of each read. The order matters — partition first, and you may find one machine handles the read load fine; replicate first, and you’ve tripled the cost of the unsolved problem.',
          },
          {
            prompt:
              'A gaming chat product stores 8 billion messages in a well-tuned, well-indexed Cassandra cluster. A handful of giant guilds cause hot partitions: their channels’ latency spikes drag down unrelated channels on the same nodes. An engineer proposes migrating to ScyllaDB "like Discord." Is the database swap the whole fix? Name what Discord actually shipped, and what this team should try first.',
            hint: 'Reread the Discord story: the 2023 fix had two halves, and only one of them was ScyllaDB.',
            solution:
              'No — the swap is at most half of Discord’s fix.\n\nDiscord shipped: (1) ScyllaDB, removing JVM GC pauses and shrinking\nthe cluster, AND (2) Rust data services in front of the database that\ncoalesce concurrent identical reads — a thousand clients opening the\nsame hot channel produce one query. Hot partitions are a data-model +\naccess-pattern problem; a faster engine raises the ceiling but the\nskew remains.\n\nTry first: request coalescing / caching in front of the hot\npartitions (rung 2 thinking), and check the partition scheme —\nDiscord bounded partitions as (channel_id, time_bucket) so one giant\nchannel is many bounded partitions, not one unbounded one. If p99\nstill fails after that, the engine swap is a justified last resort.',
            explanation:
              'The most-copied war story is also the most-misread one. Discord’s own account credits the data services and bucketing as much as the engine. Teams that copy only the migration inherit the same hot partitions on a faster database — an expensive way to rediscover rung 2.',
          },
          {
            prompt:
              'Your Django monolith’s Postgres holds 60 tables. Three groups emerge: auth/users (small, hot), documents + revisions (huge, write-heavy, growing 20%/month), and billing (small, bursty at month-end). CPU is trending toward saturation. Sharding the whole database is on the table. Using Figma’s playbook, propose the next two moves — in order — and say why full sharding is premature.',
            hint: 'Figma had exactly this shape in 2021. What did they do before any row-level sharding — and what did it preserve?',
            solution:
              'Move 1 — vertical partitioning by table group (Figma 2021): split\ndocuments+revisions into their own Postgres instance; optionally\nbilling too. Joins within each group survive; app changes are limited\nto connection routing (Django DATABASES + a router per app/table\ngroup). This immediately isolates the noisy write-heavy group from\nauth and billing.\n\nMove 2 — only if the documents DB alone later hits its ceiling:\nhorizontally shard just that group, Figma-style — tables that join\ntogether stay in one "colo" under one shard key (document_id or\nowner/org id), with a routing layer (their DBProxy) so app code\ndoesn’t hand-roll shard logic.\n\nWhy full sharding now is premature: 2 of 3 groups are small and would\ninherit all of sharding’s permanent costs (shard-key discipline, no\ncross-shard joins/transactions) for zero benefit. Vertical splits are\ncheap, reversible, and buy years — Figma got ~3 years from this move.',
            explanation:
              'The ladder isn’t only 7 rungs of the same database — Figma shows there’s a reversible restructuring step between "one box" and "sharded rows." Vertical partitioning keeps every query intact (each table still lives whole in exactly one place), which is why it belongs before horizontal sharding, where queries change forever.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A multi-tenant CRM is sharding. 95% of queries filter by tenant, but the data team wants hash(record_id) as the shard key because it distributes perfectly evenly. Based on Notion’s experience, what is wrong with the even-distribution argument?',
            options: [
              'Nothing — even distribution is the primary goal of a shard key, and skew is worse than scatter-gather',
              'Perfect distribution of storage is worthless if the hot queries can’t route: with hash(record_id), every tenant-scoped query becomes a scatter-gather across all shards, while hash(tenant_id) makes 95% of queries single-shard',
              'record_id keys are invalid because records can move between tenants',
            ],
            answer: 1,
            explanation:
              'This is exactly the workspace_id-vs-block_id decision Notion published. A shard key optimizes query routing first and distribution second: a slightly skewed key that keeps hot queries on one shard beats a perfectly even key that fans every request out to N shards. Skew from whale tenants is real but manageable (routing tables, dedicated instances — the Shopify move); universal scatter-gather is not.',
          },
          {
            question:
              'Notion’s 2023 resharding moved from 32 to 96 physical instances without changing any row’s shard assignment. What design decision from 2021 made that possible?',
            options: [
              'They used Citus, which reshards automatically',
              'They over-provisioned logical shards from the start — 480 schemas mapped onto 32 machines — so scaling out meant re-spreading existing schemas across more machines (via logical replication), not re-hashing rows into new shards',
              'They kept all data in one primary and only added replicas, so there was nothing to move',
            ],
            answer: 1,
            explanation:
              'The logical/physical split is the single most reusable idea in these stories — Instagram did the same with thousands of schemas years earlier. hash(workspace_id) % 480 never changed; only the schema→machine map did. If they had sharded directly to 32 physical shards (hash % 32), going to 96 would have re-assigned two-thirds of all rows — a vastly riskier migration under live traffic.',
          },
          {
            question:
              'Your platform hosts thousands of small shops, and one merchant’s viral drop just saturated the shared database, taking every other store’s checkout down with it. Capacity-wise the database is fine on an average day. Which case study speaks to this, and what does it say sharding is for here?',
            options: [
              'Discord — switch to a database engine that handles hot partitions natively',
              'Figma — vertically partition the merchant’s tables into their own database',
              'Shopify — shard into pods (full vertical slices keyed on shop_id) so a flash sale can only saturate its own pod: sharding as blast-radius isolation, justified even when average capacity is adequate',
            ],
            answer: 2,
            explanation:
              'Shopify’s pods exist precisely because their peak problem is one tenant’s spike, not aggregate load. Isolation is a legitimate reason to shard that the capacity-focused framing of the ladder understates. Discord’s engine swap addresses a different shape (uniform massive scale of one workload), and Figma’s vertical split separates table groups, not tenants — it wouldn’t stop one shop from saturating the shared orders table.',
          },
          {
            question:
              'A startup with 40M rows and 200 QPS reads Discord’s ScyllaDB post and proposes migrating off Postgres because "we’ll hit the same wall eventually." What does the full set of case studies say?',
            options: [
              'Migrate now — changing databases gets more expensive the longer you wait, and Discord regretted not starting on ScyllaDB',
              'They are ~5 orders of magnitude from Discord’s problem: Discord changed databases only after exhausting tuning on a purpose-fit store at billions-to-trillions of append-only rows, while 40M rows is territory where indexing, caching, and partitioning (the Quran-app story) leave massive headroom on Postgres',
              'They should skip ScyllaDB and go straight to Cassandra, since Discord proved Cassandra handles billions of messages',
            ],
            answer: 1,
            explanation:
              'Discord’s migrations were justified by a workload (append-only chat log, no joins, read-by-recency) that structurally mismatched general-purpose stores at a scale measured in trillions. A 40M-row relational workload has none of those properties, and swapping databases costs months of double-writes and validation while fixing nothing a proper index wouldn’t. Every story in this lesson started with the early rungs; the migration posts are the endgame, not the opening.',
          },
          {
            question:
              'Figma sharded in two distinct phases: first "logical sharding," where the application treated data as sharded (verified with dark reads) while data stayed put, then "physical sharding," where data actually moved. Why split it that way?',
            options: [
              'Logical sharding was a compliance requirement before data could move regions',
              'It separates the two risks: the software change (routing, query rewrites, colo boundaries) is validated against production traffic while rollback is still trivial — before the expensive, hard-to-reverse data movement happens. Notion’s dark reads during resharding served the same purpose',
              'It let them skip building DBProxy until after the migration finished',
            ],
            answer: 1,
            explanation:
              'Bundling the software cutover and the data migration into one event means any bug forces you to unwind both at once. De-risking by staging — prove the new read/write paths give identical answers (dark reads) while the old system remains authoritative, then move data — appears in Figma’s and Notion’s accounts almost verbatim. It is the sharding-era version of "measure, then escalate."',
          },
          {
            question:
              'A prayer-times + Quran app logs 300K reading events/day; at 100M total rows the history screen (OFFSET pagination) takes 4s and streak jobs scan the full table, but 99% of reads touch the last 90 days. The senior engineer proposes sharding by user_id across 4 machines. What do the case studies recommend instead?',
            options: [
              'Proceed with sharding — 100M rows is beyond single-instance territory, as Instagram showed',
              'Add three read replicas so the streak jobs and history reads spread across machines',
              'Stay on one instance: range-partition by month so hot queries prune to 2–3 partitions, tier old months to cheap storage (detach/archive), and replace OFFSET with keyset pagination — the Quran-app pattern that fits time-skewed access at this scale',
            ],
            answer: 2,
            explanation:
              'The 99%-recent access pattern is the giveaway: partitioning + tiering shrinks the working set to a few million hot rows, and keyset pagination fixes the 4s screen regardless of table size. Sharding by user_id would put 4 machines’ operational cost behind queries that would still scan years of cold data per user, and 100M rows is the ladder’s partitioning threshold, not its sharding threshold. Replicas would replay every write to three more copies of the same bloated table. You are probably not Discord — and this app definitely isn’t.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
