import type { Metadata } from 'next';
import Link from 'next/link';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Schema Design',
  description:
    'From requirements to production DDL: normalization by example, key and data-type choices, relationship patterns, and denormalization done deliberately.',
};

export default function SchemaDesignPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 09"
        title="Schema Design"
        intro="Every schema decision you make on day one — keys, types, how far to normalize — you will live with for years, because changing a table with 100 million rows is a project, not an edit. This lesson is the full pipeline: requirements to entities to normalized tables to the deliberate, measured denormalizations that make it fast."
      />

      <ConceptBlock title="The design pipeline: requirements → entities → logical → physical">
        <p>
          Good schemas are not invented at the CREATE TABLE prompt. The process has four stages, and
          skipping the first two is how god tables are born. <strong>Requirements</strong>: what
          data exists, what questions will be asked of it, how big will it get, what are the read
          and write rates — <em>per table</em>, because reference content and user activity in the
          same app can sit at opposite extremes. Three more questions are cheap now and painful
          later: <strong>how stale may each piece of data be</strong> (a balance must be exact; a
          view count can lag by seconds — this decides trigger vs async job),{' '}
          <strong>how long must it be kept</strong> (retention drives partitioning and archival),
          and <strong>is it scoped per tenant</strong> (a <code>tenant_id</code> on every table is
          trivial on day one and a migration project on day 500). <strong>Conceptual design</strong>
          : identify entities (users, products, orders), the relationships between them (a customer{' '}
          <em>places many</em> orders; an order <em>contains many</em> products — that last one is
          many-to-many, which already tells you a junction table is coming), and the attributes each
          entity owns. <strong>Logical design</strong>: normalize — split the entities into tables
          so every fact lives in exactly one place. <strong>Physical design</strong>: pick data
          types, add constraints and indexes, consider partitioning. Then iterate: measure real
          query patterns and denormalize selectively where measurement says so — never before.
        </p>
        <p>
          One habit separates schemas that age well from ones that don&apos;t:{' '}
          <strong>list your top 10 queries before designing tables</strong>. &quot;Get a user&apos;s
          order history newest-first&quot;, &quot;product search within a category&quot;,
          &quot;order items with the product details as sold&quot;. Each frequent query earns an
          index, and sometimes a column: query-driven design is why <code>orders</code> gets{' '}
          <code>idx_orders_user_date (user_id, created_at DESC)</code> on day one, and why{' '}
          <code>order_items</code> carries a snapshot of the product name (more on that below). The
          schema serves the queries — not an abstract idea of purity.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Normalization: fixing a mess one normal form at a time">
        <p>
          Normalization has one goal: <strong>every fact stored exactly once</strong>, so an update
          happens in one place and can never leave two copies disagreeing. The normal forms are just
          a checklist of redundancy smells. Start with a genuinely bad table — a course platform
          where someone exported a spreadsheet into Postgres:
        </p>
        <CodeBlock
          code={`CREATE TABLE courses_bad (
    id INTEGER PRIMARY KEY,
    title VARCHAR(200),
    instructor_name VARCHAR(100),
    instructor_email VARCHAR(100),
    instructor_bio TEXT,
    category_name VARCHAR(100),
    category_description TEXT,
    students TEXT,   -- '104, 205, 317' — comma-separated IDs
    prices TEXT      -- 'BD:500, US:49.99' — per-country prices
);`}
          language="sql"
          className="mt-3"
        />
        <p>
          Changing an instructor&apos;s email means updating every course they teach. Finding
          &quot;all courses student 205 is enrolled in&quot; means string-parsing. Each normal form
          removes one specific class of problem.
        </p>
      </ConceptBlock>

      <ConceptBlock title="1NF — atomic values: kill the lists-in-a-column">
        <p>
          <strong>Rule: every column holds one indivisible value of one type.</strong>{' '}
          <code>students TEXT</code> holding &quot;104, 205, 317&quot; violates it: you can&apos;t
          index it, JOIN on it, count it, or enforce that the IDs exist. The fix is always the same
          — a list inside a row becomes rows in another table:
        </p>
        <CodeBlock
          code={`-- students list  →  one row per enrollment
CREATE TABLE enrollments (
    course_id  INTEGER NOT NULL REFERENCES courses(id),
    student_id INTEGER NOT NULL REFERENCES users(id),
    enrolled_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (course_id, student_id)
);

-- prices list  →  one row per country
CREATE TABLE course_pricing (
    course_id    INTEGER NOT NULL REFERENCES courses(id),
    country_code CHAR(2) NOT NULL,
    price        NUMERIC(10,2) NOT NULL,
    UNIQUE (course_id, country_code)
);`}
          language="sql"
          className="mt-3"
        />
        <p>
          What 1NF removed: <strong>unqueryable multi-values</strong>. Now &quot;courses for student
          205&quot; is an indexed JOIN, and the database itself guarantees no student enrolls in the
          same course twice.
        </p>
      </ConceptBlock>

      <ConceptBlock title="2NF — no partial dependencies: facts about part of the key move out">
        <p>
          <strong>
            Rule: with a composite primary key, every non-key column must depend on the whole key,
            not a part of it.
          </strong>{' '}
          The classic offender is an order-items table keyed on <code>(order_id, product_id)</code>{' '}
          that also carries product details:
        </p>
        <CodeBlock
          code={`-- Violates 2NF: name and category depend on product_id ALONE,
-- not on the (order_id, product_id) pair
CREATE TABLE order_items_bad (
    order_id   INTEGER,
    product_id INTEGER,
    quantity   INTEGER,
    product_name     VARCHAR(100),  -- fact about the product
    product_category VARCHAR(50),   -- fact about the product
    PRIMARY KEY (order_id, product_id)
);

-- 2NF: product facts live with the product
CREATE TABLE products (
    id       INTEGER PRIMARY KEY,
    name     VARCHAR(100),
    category VARCHAR(50)
);

CREATE TABLE order_items (
    order_id   INTEGER,
    product_id INTEGER REFERENCES products(id),
    quantity   INTEGER,
    PRIMARY KEY (order_id, product_id)
);`}
          language="sql"
          className="mt-3"
        />
        <p>
          What 2NF removed:{' '}
          <strong>the same product name copied into hundreds of order rows</strong>. Rename the
          product → update one row in <code>products</code>. (2NF only bites when you have composite
          keys — with a single-column surrogate key, you skip straight to 3NF thinking.)
        </p>
      </ConceptBlock>

      <ConceptBlock title="3NF — no transitive dependencies: facts about other facts move out">
        <p>
          <strong>Rule: no non-key column may depend on another non-key column.</strong> Back to our
          courses table: <code>instructor_email</code> doesn&apos;t depend on the course id — it
          depends on <em>the instructor</em>, who is identified by a non-key column. That chain
          (course → instructor → email) is a transitive dependency:
        </p>
        <CodeBlock
          code={`-- 3NF: instructor and category become their own entities
CREATE TABLE instructors (
    id    BIGSERIAL PRIMARY KEY,
    name  VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    bio   TEXT
);

CREATE TABLE categories (
    id   BIGSERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    parent_category_id BIGINT REFERENCES categories(id)
);

CREATE TABLE courses (
    id            BIGSERIAL PRIMARY KEY,
    title         VARCHAR(200) NOT NULL,
    instructor_id BIGINT NOT NULL REFERENCES instructors(id),
    category_id   BIGINT NOT NULL REFERENCES categories(id),
    created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_courses_instructor ON courses(instructor_id);
CREATE INDEX idx_courses_category   ON courses(category_id);`}
          language="sql"
          className="mt-3"
        />
        <p>
          What 3NF removed: <strong>update anomalies</strong>. The instructor&apos;s email now
          exists in exactly one row. <strong>BCNF</strong> is a slightly stricter 3NF (every
          determinant must be a candidate key); it matters when a table has overlapping composite
          candidate keys, which is rare enough that if your 3NF design has no composite keys with
          shared columns, you&apos;re almost certainly already in BCNF. 4NF and 5NF exist but are
          academic for typical backend work.
        </p>
        <p>
          <strong>3NF is the practical stopping point.</strong> Stop normalizing when common queries
          need 5+ joins, when the split adds complexity without removing real redundancy (a
          four-table <code>country → state → city → street</code> address hierarchy is
          over-normalization — store the address as TEXT or JSONB unless you do location analytics),
          or when read-heavy performance measurably suffers. Normalize to 3NF by default; everything
          past that needs a reason.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Keys: surrogate by default, natural for uniqueness, composite for junctions">
        <p>
          A <strong>natural key</strong> is a business fact (email, SKU, ISBN); a{' '}
          <strong>surrogate key</strong> is a meaningless generated ID. Use{' '}
          <strong>surrogate primary keys</strong> — business facts change (people change emails,
          companies re-code SKUs), and a changed primary key ripples through every foreign key
          referencing it. But keep the natural key as a <code>UNIQUE NOT NULL</code> constraint: the
          surrogate identifies the row, the natural key enforces the business rule.{' '}
          <strong>Composite keys</strong> earn their place on junction tables —{' '}
          <code>PRIMARY KEY (student_id, course_id)</code> both identifies the row and enforces
          &quot;no duplicate enrollment&quot; in one stroke.
        </p>
        <p>
          For the surrogate itself the real choice is <code>BIGSERIAL</code> vs UUID. Use{' '}
          <code>BIGSERIAL</code> over <code>SERIAL</code> always — 4-byte int keys overflow at 2.1
          billion, and that migration under load is a famous production incident genre.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Surrogate key: bigserial vs UUID"
        columns={['Concern', 'BIGSERIAL', 'UUID']}
        rows={[
          [
            'Size / index cost',
            '8 bytes, compact fast indexes',
            '16 bytes, larger indexes and FKs',
          ],
          [
            'Insert locality',
            'Sequential — appends to the right of the B-tree, cache-friendly',
            'v4 is random — scattered writes, index bloat (v7 is time-ordered and fixes this)',
          ],
          [
            'Generation',
            'Database only — client must round-trip to learn the ID',
            'Anywhere — client, app server, offline; no coordination',
          ],
          [
            'Information leak',
            'Guessable, reveals row count and growth rate in URLs',
            'Opaque — safe to expose publicly',
          ],
          [
            'Merging / distribution',
            'Collides across shards or merged datasets',
            'Globally unique — built for distributed systems',
          ],
          [
            'Default advice',
            'Internal tables, single database, hot insert paths',
            'Public-facing IDs, multi-service or offline-first systems; prefer UUIDv7',
          ],
        ]}
      />

      <ConceptBlock title="Data types that will bite you later">
        <p>
          <strong>Money: NUMERIC, never FLOAT.</strong> Floats are binary fractions — 0.1 has no
          exact representation, so <code>0.1 + 0.2 = 0.30000000000000004</code> and a million summed
          transactions drift by real money. <code>NUMERIC(10,2)</code> is exact decimal arithmetic.
          This is the single most common schema bug in junior-designed billing tables.
        </p>
        <p>
          <strong>Timestamps: TIMESTAMPTZ, always.</strong> Plain <code>TIMESTAMP</code> stores a
          wall-clock time with no zone — the moment a server, a user, or a daylight-saving change
          crosses a timezone, your data is ambiguous. <code>TIMESTAMPTZ</code> stores an absolute
          instant (normalized to UTC) and converts on display. There is no scenario where naive
          timestamps in a backend win.
        </p>
        <p>
          <strong>Strings: TEXT over arbitrary VARCHAR(n).</strong> In Postgres they perform
          identically; <code>VARCHAR(255)</code> is a cargo-culted MySQL habit that just adds a
          failure mode when a name is 256 characters. Use a length limit only when it encodes a real
          rule (<code>CHAR(2)</code> country codes). Other easy wins: <code>BOOLEAN</code> not{' '}
          <code>CHAR(1)</code>, <code>JSONB</code> not <code>TEXT</code> for JSON (it&apos;s
          indexable), <code>SMALLINT</code> for small bounded numbers.
        </p>
        <p>
          <strong>Status columns: constrain them.</strong> A bare <code>VARCHAR(50)</code> status
          accepts &quot;compelted&quot; forever. Three escalating options: a{' '}
          <code>CHECK (status IN (...))</code> constraint (simple, needs a migration to extend), a
          Postgres <code>ENUM</code> type (compact and typo-proof), or a{' '}
          <strong>lookup table</strong> with a foreign key when statuses carry data of their own or
          must be editable at runtime. Never magic numbers — <code>WHERE status = 3</code> is
          unreadable and unenforceable.
        </p>
        <p>
          Finally, give every table the <strong>standard audit columns</strong>:{' '}
          <code>created_at TIMESTAMPTZ DEFAULT now()</code>, <code>updated_at</code> maintained by a{' '}
          <code>BEFORE UPDATE</code> trigger, and <code>deleted_at</code> where soft delete is
          needed. Consistent naming (<code>snake_case</code>, plural tables, <code>_id</code>/
          <code>_at</code> suffixes, <code>is_</code>/<code>has_</code> booleans) costs nothing and
          pays forever.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Relationship patterns: 1:1, 1:N, M:N">
        <p>
          <strong>One-to-many</strong> is the workhorse: the &quot;many&quot; side carries the
          foreign key (<code>orders.customer_id</code>), and that FK column gets an index — Postgres
          does <em>not</em> index foreign keys automatically, and an unindexed FK turns every join
          and every parent-side DELETE into a sequential scan. <strong>One-to-one</strong> splits a
          table deliberately: <code>user_profiles</code> keyed by{' '}
          <code>user_id BIGINT PRIMARY KEY REFERENCES users(id)</code> — the FK <em>is</em> the PK,
          which is what enforces the 1:1. Use it to isolate rarely-read bulk (bio, avatar) or
          sensitive columns from a hot table. <strong>Many-to-many</strong> always means a junction
          table:
        </p>
        <CodeBlock
          code={`CREATE TABLE enrollments (
    student_id  BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id   BIGINT NOT NULL REFERENCES courses(id)  ON DELETE CASCADE,
    enrolled_at TIMESTAMPTZ DEFAULT now(),
    grade       VARCHAR(2),
    PRIMARY KEY (student_id, course_id)   -- no duplicate enrollments
);
-- PK gives you the student→courses index for free;
-- the reverse direction needs its own:
CREATE INDEX idx_enrollments_course ON enrollments(course_id);`}
          language="sql"
          className="mt-3"
        />
        <p>
          Three junction-table rules: a uniqueness constraint on the pair, an explicit{' '}
          <code>ON DELETE</code> decision on both FKs (CASCADE, RESTRICT, or SET NULL — choosing is
          part of the design, defaulting is not), and indexes covering <em>both</em> lookup
          directions. Notice the junction table is also where relationship-owned attributes live (
          <code>grade</code>, <code>enrolled_at</code>) — they describe the pairing, not either
          entity.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Hierarchies: adjacency list vs materialized path vs closure table">
        <p>
          Categories, org charts, comment threads — self-referencing one-to-many. The{' '}
          <strong>adjacency list</strong> (<code>parent_id BIGINT REFERENCES categories(id)</code>)
          is the simplest and the right default: trivial writes, and Postgres&apos;s{' '}
          <code>WITH RECURSIVE</code> walks the tree when needed. Its weakness is deep-tree reads —
          &quot;full path to the root&quot; or &quot;all descendants&quot; is a recursive query on
          every request. The <strong>materialized path</strong> denormalizes the ancestry into the
          row itself — <code>path TEXT</code> holding{' '}
          <code>&apos;Electronics &gt; Computers &gt; Laptops&apos;</code> plus <code>level</code>,
          maintained by a <code>BEFORE INSERT OR UPDATE</code> trigger that reads the parent&apos;s
          path. Reads become a column select or a prefix match (
          <code>path LIKE &apos;Electronics &gt;%&apos;</code>); the cost is that moving a subtree
          means rewriting every descendant&apos;s path. A <strong>closure table</strong> stores
          every ancestor–descendant pair in a separate table — the most flexible querying and the
          most write bookkeeping. Practical rule: adjacency list until profiling shows the recursive
          reads hurting, then add a path column — it&apos;s a denormalization like any other,
          trigger-maintained.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pattern toolbox: soft delete, inheritance, EAV, flexible attributes">
        <p>
          <strong>Soft delete</strong>: a <code>deleted_at TIMESTAMPTZ</code> column instead of
          DELETE, preserving history and referential integrity. It has a famous gotcha: a plain{' '}
          <code>UNIQUE (email)</code> now blocks a deleted user&apos;s email from ever being reused.
          The fix is a <strong>partial unique index</strong>:
        </p>
        <CodeBlock
          code={`CREATE UNIQUE INDEX uq_users_email_active
    ON users(email)
    WHERE deleted_at IS NULL;
-- uniqueness applies only among live rows;
-- deleted rows keep their email but never block re-registration`}
          language="sql"
          className="mt-3"
        />
        <p>
          And every query must remember <code>WHERE deleted_at IS NULL</code> — hide that behind a
          view or your ORM&apos;s default manager, or ghosts will haunt your listings.
        </p>
        <p>
          <strong>Type hierarchies / polymorphic data</strong> (vehicles that are cars or trucks;
          notifications about many kinds of objects) have three shapes.{' '}
          <em>Single table inheritance</em>: one table, a <code>type</code> discriminator column,
          NULLable type-specific columns — simple queries, weak constraints, NULL sprawl.{' '}
          <em>Class table inheritance</em>: a shared parent table plus one child table per type,
          child PK = FK to parent — proper NOT NULL constraints per type, at the cost of a join.{' '}
          <em>Concrete tables</em>: fully separate tables per type — no joins, but duplicated
          columns and no cheap &quot;query all types&quot;. STI for a handful of near-identical
          types; CTI when types diverge and constraints matter. The related trap is the{' '}
          <strong>polymorphic FK</strong> — <code>(commentable_type, commentable_id)</code> pointing
          at &quot;some table&quot; — which the database cannot enforce; if you use it, you&apos;ve
          traded integrity for flexibility knowingly, and one nullable FK per target table with a
          CHECK that exactly one is set is the constraint-friendly alternative.
        </p>
        <p>
          <strong>EAV (entity–attribute–value)</strong> — a three-column{' '}
          <code>(entity_id, attribute_name, attribute_value TEXT)</code> table promising infinite
          flexibility — is an anti-pattern. Every attribute read is a self-join, everything is
          untyped TEXT, and no constraint can say &quot;price must be a positive number&quot;. If
          you genuinely need per-row flexible attributes, use a <code>JSONB</code> column: typed
          operators, GIN-indexable, one row per entity. And the moment one JSON key is queried in
          every hot path, promote it to a real column.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Denormalization done right: measured, patterned, maintained">
        <p>
          Denormalization is <em>deliberately</em> re-introducing redundancy for read speed — the
          keyword is deliberately: after measuring (<code>EXPLAIN ANALYZE</code>), on a read-heavy
          path (10:1 reads:writes or more), after checking an index alone doesn&apos;t solve it, and
          with a maintenance plan written down. Three patterns cover most real cases:
        </p>
        <p>
          <strong>1. Precomputed aggregates.</strong> &quot;Order count and total spent per
          user&quot; computed by GROUP BY over millions of orders on every profile view → add{' '}
          <code>order_count</code> and <code>total_spent</code> columns to <code>users</code>,
          maintained by an <code>AFTER INSERT OR UPDATE OR DELETE</code> trigger on{' '}
          <code>orders</code>:
        </p>
        <CodeBlock
          code={`ALTER TABLE users ADD COLUMN order_count INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN total_spent NUMERIC(12,2) DEFAULT 0;

CREATE OR REPLACE FUNCTION update_user_stats() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE users
        SET order_count = order_count + 1,
            total_spent = total_spent + NEW.total_amount
        WHERE id = NEW.user_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE users
        SET order_count = order_count - 1,
            total_spent = total_spent - OLD.total_amount
        WHERE id = OLD.user_id;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_user_order_stats
    AFTER INSERT OR DELETE ON orders
    FOR EACH ROW EXECUTE FUNCTION update_user_stats();`}
          language="sql"
          className="mt-3"
        />
        <p>
          <strong>2. Historical snapshots.</strong> <code>order_items</code> copies{' '}
          <code>product_name</code>, <code>product_sku</code>, and <code>unit_price</code> at
          purchase time. This looks like a 2NF violation but isn&apos;t redundancy at all —
          it&apos;s a <em>different fact</em>: not &quot;what the product is called&quot; but
          &quot;what the customer saw when they paid&quot;. If the product is renamed, repriced, or
          deleted next year, the invoice must not change. Snapshot columns are correctness, not
          optimization.
        </p>
        <p>
          <strong>3. Duplicated hot-join columns.</strong> Every order-list screen shows the
          customer&apos;s name → copy <code>user_name</code>/<code>user_email</code> onto{' '}
          <code>orders</code> and kill the join, with a trigger on <code>users</code> that re-syncs
          the copies on change. Same idea as the category <code>path</code> column from the
          hierarchy section.
        </p>
        <p>
          Every denormalized value needs a <strong>maintenance strategy</strong>, and the choice is
          a consistency-vs-write-cost dial: <em>triggers</em> (always consistent, taxes every
          write), <em>async application jobs</em> (decoupled, briefly stale, and the update can
          silently fail), <em>scheduled batch rebuild</em> (zero write overhead, stale between
          runs), or a <em>materialized view</em> (built-in batch:{' '}
          <code>REFRESH MATERIALIZED VIEW CONCURRENTLY</code> on a schedule). The classic war story:
          a team caches <code>review_count</code> on products, maintained by an async job; the job
          starts failing quietly, nobody monitors it, and for three weeks the storefront shows
          &quot;12 reviews&quot; on products with 400 — users notice before the team does. The
          lessons: denormalized data <em>will</em> drift, so monitor consistency (a nightly job
          comparing cached values against the source query), document why each duplicate exists, and
          keep the normalized source of truth authoritative so you can always rebuild.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Normalize or denormalize? Read the signals"
        columns={['Signal', 'Stay normalized', 'Denormalize']}
        rows={[
          ['Read:write ratio', 'Write-heavy or balanced', 'Reads dominate 10:1 or more'],
          [
            'The slow query',
            'Fixable with an index (try this first — it usually works)',
            'Aggregation or multi-join measured slow even with good indexes',
          ],
          [
            'How often the source data changes',
            'Frequently — every change must fan out to every copy',
            'Rarely, or never (snapshots: the copy must NOT follow changes)',
          ],
          [
            'Evidence',
            'A hunch that it might be slow someday (premature optimization)',
            'EXPLAIN ANALYZE numbers on a frequent production query',
          ],
          [
            'Maintenance plan',
            'None written down — then you may not add the copy',
            'Trigger / async job / batch / matview chosen and monitored',
          ],
        ]}
      />

      <ConceptBlock title="Normalize or denormalize: the decision in one table">
        <p>
          If you keep one thing from this lesson, keep this:{' '}
          <strong>normalization is the default</strong> because an inconsistency bug — two copies of
          a fact disagreeing — is strictly worse than a slow query. A slow query pages someone;
          drifted data quietly lies to your users. So you denormalize only{' '}
          <em>downstream of a measurement</em>, and always with a named mechanism (trigger,
          materialized view, async job) that owns keeping the copy in sync — the read-scaling side
          of that trade continues in{' '}
          <Link href="/learn/databases/scaling" className="text-primary underline">
            the scaling lesson
          </Link>
          .
        </p>
        <CompareTable
          caption="The decision, signal by signal"
          columns={['Signal', 'Normalize', 'Denormalize']}
          rows={[
            [
              'Write pattern',
              'Write-heavy, integrity-critical',
              'Read-heavy, and the hot path is measured',
            ],
            [
              'Source of truth',
              'Single table, reached by FK joins',
              'Duplicated — with a sync mechanism (trigger or async job) that owns it',
            ],
            [
              'When to decide',
              'Default — start here',
              'Only after profiling shows the join or aggregate is the bottleneck',
            ],
            [
              'Failure mode if wrong',
              'Slow reads — fixable later with an index or a cache',
              'Silent data drift — copies disagree and nothing errors',
            ],
            [
              'Cost of change',
              'Add an index or a cache first; the schema stays honest',
              'Every write path must maintain the copy, forever',
            ],
          ]}
        />
      </ConceptBlock>

      <ConceptBlock title="The write path: design so you don't write too much">
        <p>
          Everything above prices reads. Every schema decision prices writes too, and the bill is{' '}
          <strong>rows touched × indexes per row × triggers fired</strong>, paid per user action.
          Count it. A &quot;mark verse as read&quot; tap that inserts a progress row, bumps a
          counter on <code>users</code>, updates a streak, and fires a trigger-maintained aggregate
          on the reading plan is four row writes and a dozen index updates — synchronously, per tap.
          Keep inside the request transaction only what must be consistent with it; push what may
          lag (stats, aggregates, leaderboards) to an async job. That is the staleness question from
          the requirements stage, answered per column.
        </p>
        <p>
          <strong>Hot rows.</strong> The <code>order_count</code> trigger earlier is safe because
          each user has their own row. A single global counter —{' '}
          <code>UPDATE site_stats SET total_reads = total_reads + 1</code> on every request —
          funnels every writer through one row lock, so concurrent requests queue one at a time, and
          under MVCC each increment leaves a dead tuple for vacuum (both covered in{' '}
          <Link href="/learn/databases/locks-deadlocks" className="text-primary underline">
            locks &amp; deadlocks
          </Link>{' '}
          and{' '}
          <Link href="/learn/databases/mvcc-vacuum" className="text-primary underline">
            MVCC &amp; vacuum
          </Link>
          ). Three fixes: <em>sharded counters</em> (N rows per counter, writers pick a random slot,
          reads <code>SUM</code> them), <em>append events and aggregate periodically</em>, or{' '}
          <em>
            Redis <code>INCR</code> flushed to Postgres
          </em>{' '}
          on a schedule.
        </p>
        <p>
          <strong>Append vs update in place.</strong> History, logs, and events should be
          insert-only: no lock contention, a free audit trail, and time-partitioned so old data is
          dropped by detaching a partition instead of a giant DELETE. Rapid-fire <em>state</em> is
          the opposite — reading position, last seen, draft text. Don&apos;t write every change:
          debounce on the client or buffer and flush every few seconds, and keep only the latest
          value in one row per user with an upsert, unless you genuinely need the history. Batch
          multi-row writes and keep transactions short (no HTTP calls inside them) — the ORM side of
          that is in{' '}
          <Link href="/learn/databases/orm-patterns" className="text-primary underline">
            ORM patterns
          </Link>
          .
        </p>
        <CodeBlock
          code={`-- hot counter → 16 slots; concurrent writers rarely collide
CREATE TABLE verse_read_counts (
    verse_id BIGINT   NOT NULL REFERENCES verses(id),
    slot     SMALLINT NOT NULL CHECK (slot BETWEEN 0 AND 15),
    n        BIGINT   NOT NULL DEFAULT 0,
    PRIMARY KEY (verse_id, slot)
);

INSERT INTO verse_read_counts (verse_id, slot, n)
VALUES ($1, floor(random() * 16)::int, 1)
ON CONFLICT (verse_id, slot) DO UPDATE SET n = verse_read_counts.n + 1;

-- read side: SELECT SUM(n) FROM verse_read_counts WHERE verse_id = $1;

-- chatty state: one row per user, latest position wins
INSERT INTO reading_progress (user_id, surah, ayah, updated_at)
VALUES ($1, $2, $3, now())
ON CONFLICT (user_id) DO UPDATE
SET surah = EXCLUDED.surah, ayah = EXCLUDED.ayah, updated_at = now();`}
          language="sql"
          className="mt-3"
        />
        <p>
          <strong>Separate read model for read-mostly content.</strong> When data is written rarely
          by editors and read millions of times — Quran text with its translations, a hadith
          collection, a product catalog — keep the normalized tables as the source of truth for
          writes and <em>publish</em> a denormalized read model from them: a materialized view, one
          JSONB document per verse, or a cache/CDN entry, rebuilt when content is published. Writes
          stay honest, reads become a single key lookup, and because the source only changes on
          publish, drift risk is close to zero. It is the denormalization rule taken to its end: the
          copy has a named owner (the publish step) and a rebuild path (rerun it).
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Match the design to the workload, not the whole app"
        columns={['Workload', 'Shape', 'Write strategy']}
        rows={[
          [
            'Read-mostly reference content (verses, translations)',
            'Normalized source tables + published read model',
            'Rebuild the read model on publish; cache aggressively',
          ],
          [
            'User data (bookmarks, notes, settings)',
            'Normalized, UNIQUE on the natural pair, indexed by user',
            'Transactional writes; upsert instead of read-then-write',
          ],
          [
            'Rapid-fire state (reading position, last seen)',
            'One row per user holding the latest value',
            'Debounce or buffer, then upsert',
          ],
          [
            'Events, logs, history',
            'Append-only, time-partitioned',
            'Batched inserts; aggregate asynchronously',
          ],
          [
            'Global counters and stats',
            'Sharded counter rows or an aggregate table',
            'Never one row every request updates',
          ],
        ]}
      />

      <ConceptBlock title="Walkthrough: an e-commerce schema that uses everything above">
        <p>
          The doc&apos;s Amazon-style design is worth reading as a checklist of these ideas
          composed. <code>users</code>: BIGSERIAL PK, <code>UNIQUE</code> email, audit columns.{' '}
          <code>categories</code>: adjacency list <em>plus</em> a trigger-maintained{' '}
          <code>path</code> column — hierarchy pattern with its read-side denormalization built in.{' '}
          <code>products</code>: <code>NUMERIC</code> prices with <code>CHECK (price &gt;= 0)</code>
          , <code>CHECK (stock_quantity &gt;= 0)</code>, and three denormalized read-path columns —{' '}
          <code>review_count</code>, <code>average_rating</code>, <code>total_sales</code> —
          maintained by a trigger on <code>product_reviews</code> that fires only{' '}
          <code>WHEN (NEW.is_approved = true)</code>. Partial indexes match the queries:{' '}
          <code>idx_products_category ... WHERE is_active = true</code> indexes only sellable
          products, exactly what category browsing filters on.
        </p>
        <p>
          <code>orders</code> is the most instructive table: a <code>status</code> column locked
          down by a CHECK constraint with a timestamp per lifecycle stage (<code>paid_at</code>,{' '}
          <code>shipped_at</code>, <code>delivered_at</code> — richer than a bare status because you
          get the full timeline); snapshot copies of <code>user_email</code> and shipping/ billing
          addresses as <code>JSONB</code> (the address the parcel went to must never retroactively
          change because the user moved); and{' '}
          <code>idx_orders_user_date (user_id, created_at DESC)</code> serving the #1 query,
          order-history-newest-first, straight off the index. <code>order_items</code> snapshots{' '}
          <code>product_name</code>/<code>product_sku</code>/<code>unit_price</code> and keeps{' '}
          <code>product_id</code> nullable — so a product hard-delete doesn&apos;t orphan history.
          Junction-style tables (<code>cart_items</code>, <code>wishlists</code>) carry pair
          uniqueness and both-direction indexes. Nothing exotic — the same eight patterns from this
          lesson, composed under real requirements.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Anti-patterns: the five ways schemas rot">
        <p>
          <strong>The god table</strong>: one table with user columns, product columns, order
          columns, and 50 more — mostly NULL per row, un-constrainable, and every feature touches
          it. It&apos;s what you get by skipping conceptual design; the fix is entity extraction,
          i.e. normalization. <strong>EAV</strong>: covered above — self-join hell dressed as
          flexibility; use JSONB. <strong>JSON-for-everything</strong> is EAV&apos;s modern cousin:
          a <code>data JSONB</code> column swallowing the whole row means no NOT NULL, no FK, no
          type checks, and painful analytics. JSONB is for genuinely variable attributes; anything
          with a stable shape or a hot query path belongs in real columns.{' '}
          <strong>No constraints</strong>: <code>user_id BIGINT</code> without{' '}
          <code>REFERENCES</code>, totals without CHECK, &quot;the app validates it&quot; — until
          the second app, the manual data fix, or the bug writes garbage. The database is the last
          line of defense; use it. And the sneaky variant: an FK that exists in developers&apos;
          heads but not in DDL, or an FK constraint <em>without an index</em> — remember Postgres
          doesn&apos;t auto-index FK columns, so the join and the cascading delete both crawl.{' '}
          <strong>Premature optimization</strong> cuts both ways: denormalizing before measuring
          (cached columns nobody reads, drifting silently), and <em>over</em>-normalizing — the
          four-table address hierarchy that turns &quot;show the user&apos;s address&quot; into a
          recursive-join latency problem no one asked for. Start at 3NF; move in either direction
          only on evidence.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The production checklist, distilled">
        <p>
          Before a schema ships: every table has a <strong>BIGSERIAL (or UUID) primary key</strong>{' '}
          and <code>created_at</code>/<code>updated_at</code>; every relationship has a real{' '}
          <strong>FK constraint with an explicit ON DELETE</strong> and an{' '}
          <strong>index on the FK column</strong>; <strong>NOT NULL, CHECK, and UNIQUE</strong>{' '}
          wherever a business rule can be stated in SQL;{' '}
          <strong>NUMERIC for money, TIMESTAMPTZ for time, TEXT for strings</strong>; naming
          consistent (plural snake_case tables, <code>_id</code>/<code>_at</code> suffixes).
          Performance: top queries listed and indexed, verified with <code>EXPLAIN ANALYZE</code>,
          no N+1 patterns, <code>pg_stat_statements</code> enabled and slow-query logging on. Write
          path counted per user action, no single row that every request updates, chatty state
          debounced. Every denormalized column documented with its reason and its maintenance
          strategy. Security and backups get their own lessons — but separate read-only DB users and
          tested restores belong on the same pre-ship list. Indexing strategy, the seven scaling
          strategies (caching, replication, sharding), and migrations each get their own lesson
          later in this section.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Design in stages: requirements → entities/relationships → normalize (logical) → types/constraints/indexes (physical) — and list your top 10 queries before writing any DDL.',
          '1NF kills lists-in-columns, 2NF kills facts about part of a composite key, 3NF kills facts about other non-key columns. 3NF is the practical target; go past it (either direction) only on evidence.',
          'Surrogate PKs (BIGSERIAL, or UUIDv7 for public/distributed IDs) with natural keys as UNIQUE constraints; composite PKs on junction tables. NUMERIC for money, TIMESTAMPTZ always, TEXT over arbitrary VARCHAR(n).',
          'Postgres does not auto-index foreign keys — every FK column needs an explicit index, and every FK an explicit ON DELETE decision.',
          "Denormalize deliberately: measure first, pick the pattern (precomputed aggregate, snapshot, duplicated hot-join column), pick the maintenance strategy (trigger / async job / batch / materialized view), and monitor for drift — snapshots like order_items.product_name aren't redundancy, they're history.",
          'Soft delete needs a partial unique index (UNIQUE (email) WHERE deleted_at IS NULL) or deleted rows block re-registration forever. EAV, god tables, JSON-for-everything, and constraint-free schemas are the classic rot patterns.',
          'Price the write path too: count rows and indexes touched per user action, push what may lag to async jobs, never funnel all writers through one row (shard the counter or append events), debounce chatty state into upserts, and serve read-mostly content from a published read model.',
        ]}
      />

      <PracticeLab
        title="Schema Design"
        intro="Any scratch Postgres works (docker run --rm -e POSTGRES_PASSWORD=x -p 5432:5432 postgres). Write real DDL — the point is making the constraints do the work."
        exercises={[
          {
            prompt:
              'Normalize this spreadsheet-shaped orders table to 3NF. Identify which normal form each problem violates, then write the replacement DDL.',
            setup:
              "CREATE TABLE orders_flat (\n    id INTEGER PRIMARY KEY,\n    customer_name VARCHAR(100),\n    customer_email VARCHAR(100),\n    customer_city VARCHAR(100),\n    product_names TEXT,   -- 'Mushaf, Prayer Mat'\n    product_prices TEXT,  -- '25.00, 15.50'\n    order_date DATE\n);",
            hint: 'The comma lists are the 1NF violation. Customer details repeating per order is the 3NF (transitive) violation. You should end with customers, products, orders, and order_items.',
            solution:
              'CREATE TABLE customers (\n    id BIGSERIAL PRIMARY KEY,\n    name VARCHAR(100) NOT NULL,\n    email VARCHAR(100) UNIQUE NOT NULL,\n    city VARCHAR(100)\n);\n\nCREATE TABLE products (\n    id BIGSERIAL PRIMARY KEY,\n    name VARCHAR(100) NOT NULL,\n    price NUMERIC(10,2) NOT NULL CHECK (price >= 0)\n);\n\nCREATE TABLE orders (\n    id BIGSERIAL PRIMARY KEY,\n    customer_id BIGINT NOT NULL REFERENCES customers(id),\n    order_date DATE DEFAULT CURRENT_DATE\n);\nCREATE INDEX idx_orders_customer ON orders(customer_id);\n\nCREATE TABLE order_items (\n    order_id BIGINT NOT NULL REFERENCES orders(id),\n    product_id BIGINT NOT NULL REFERENCES products(id),\n    quantity INTEGER NOT NULL CHECK (quantity > 0),\n    unit_price NUMERIC(10,2) NOT NULL,  -- snapshot at purchase\n    PRIMARY KEY (order_id, product_id)\n);\nCREATE INDEX idx_order_items_product ON order_items(product_id);',
            explanation:
              'The comma-separated products/prices violated 1NF → order_items rows. Customer name/email/city depended on the customer, not the order (transitive dependency) → 3NF split into customers. Note unit_price on order_items is a deliberate snapshot, not a normalization mistake: the price paid must survive future price changes.',
          },
          {
            prompt:
              'Design the M:N between users and reading_plans (a user follows many plans; a plan has many followers). The junction must forbid duplicate follows, cascade when either side is deleted, track when the follow happened, and be fast to query in both directions.',
            hint: 'Composite PK covers one lookup direction as an index; the other direction needs its own index. ON DELETE CASCADE on both FKs.',
            solution:
              'CREATE TABLE plan_followers (\n    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n    plan_id BIGINT NOT NULL REFERENCES reading_plans(id) ON DELETE CASCADE,\n    followed_at TIMESTAMPTZ NOT NULL DEFAULT now(),\n    PRIMARY KEY (user_id, plan_id)\n);\n\n-- PK index serves "plans for a user";\n-- the reverse needs its own:\nCREATE INDEX idx_plan_followers_plan ON plan_followers(plan_id);',
            explanation:
              "The composite primary key enforces one follow per (user, plan) and doubles as the user→plans index. A composite index only accelerates lookups on its leading column, so plan→users needs idx_plan_followers_plan. CASCADE is right here because a follow row is meaningless once either side is gone — that's a per-relationship judgment, not a default.",
          },
          {
            prompt:
              'Users profile pages show "N orders placed" and the GROUP BY over orders is measured slow. Add a trigger-maintained order_count to users. Handle INSERT and DELETE, and write the consistency-check query you would run nightly.',
            setup: '-- existing: users(id, ...), orders(id, user_id BIGINT REFERENCES users(id))',
            hint: 'AFTER INSERT OR DELETE ON orders, FOR EACH ROW. NEW.user_id on insert, OLD.user_id on delete. The check query compares the cached column to a live COUNT.',
            solution:
              "ALTER TABLE users ADD COLUMN order_count INTEGER NOT NULL DEFAULT 0;\n\n-- backfill\nUPDATE users u SET order_count = c.n\nFROM (SELECT user_id, COUNT(*) n FROM orders GROUP BY user_id) c\nWHERE u.id = c.user_id;\n\nCREATE OR REPLACE FUNCTION sync_order_count() RETURNS TRIGGER AS $$\nBEGIN\n    IF TG_OP = 'INSERT' THEN\n        UPDATE users SET order_count = order_count + 1 WHERE id = NEW.user_id;\n    ELSIF TG_OP = 'DELETE' THEN\n        UPDATE users SET order_count = order_count - 1 WHERE id = OLD.user_id;\n    END IF;\n    RETURN NULL;\nEND;\n$$ LANGUAGE plpgsql;\n\nCREATE TRIGGER orders_count_sync\n    AFTER INSERT OR DELETE ON orders\n    FOR EACH ROW EXECUTE FUNCTION sync_order_count();\n\n-- nightly drift check: should return zero rows\nSELECT u.id, u.order_count, COUNT(o.id) AS actual\nFROM users u LEFT JOIN orders o ON o.user_id = u.id\nGROUP BY u.id, u.order_count\nHAVING u.order_count <> COUNT(o.id);",
            explanation:
              'The trigger keeps the copy transactionally consistent (it fires inside the same transaction as the order write). The backfill must run before trusting the column, and the nightly check is the insurance policy every denormalized value deserves — cached data drifts eventually, and you want to notice before your users do.',
          },
          {
            prompt:
              'Add soft delete to a users table that has UNIQUE (email). Requirement: deleting a user must free their email for re-registration, but two live users can never share an email.',
            setup:
              'CREATE TABLE users (\n    id BIGSERIAL PRIMARY KEY,\n    email VARCHAR(100) UNIQUE NOT NULL,\n    created_at TIMESTAMPTZ DEFAULT now()\n);',
            hint: 'The plain UNIQUE constraint counts deleted rows too. A partial unique index scoped WHERE deleted_at IS NULL does not.',
            solution:
              "ALTER TABLE users ADD COLUMN deleted_at TIMESTAMPTZ;\n\n-- drop the full-table constraint, replace with a partial index\nALTER TABLE users DROP CONSTRAINT users_email_key;\nCREATE UNIQUE INDEX uq_users_email_active\n    ON users(email)\n    WHERE deleted_at IS NULL;\n\n-- delete becomes:\nUPDATE users SET deleted_at = now() WHERE id = 42;\n\n-- verify: re-registration works\nINSERT INTO users (email) VALUES ('old@user.com');  -- OK after soft delete\nINSERT INTO users (email) VALUES ('old@user.com');  -- fails: duplicate among live rows",
            explanation:
              "This is the canonical soft-delete gotcha: the original UNIQUE (email) blocks a deleted user's email forever. The partial unique index enforces uniqueness only among rows WHERE deleted_at IS NULL — deleted rows keep their email for history but stop participating. Remaining chore: every read query (or a view / ORM default scope) must filter deleted_at IS NULL.",
          },
          {
            prompt:
              'Code-review this schema and find at least five distinct anti-patterns. Name each and give the fix.',
            setup:
              "CREATE TABLE app_data (\n    id SERIAL PRIMARY KEY,\n    record_type VARCHAR(20),        -- 'user', 'order', 'product', 'review'\n    user_name VARCHAR(255),\n    user_email VARCHAR(255),\n    order_user_id INTEGER,          -- points at app_data... probably\n    order_total FLOAT,\n    order_status INTEGER,           -- 1=pending 2=paid 3=shipped\n    product_details TEXT,           -- JSON string: name, price, stock...\n    review_rating INTEGER,\n    created TIMESTAMP\n);",
            hint: "Look at what the table is, each numeric type, the FK situation, where the JSON lives, and the timestamp type. There are more than five if you're thorough.",
            solution:
              "1. God table: users, orders, products, reviews in one table with a\n   record_type discriminator → split into four entity tables (normalization).\n2. FLOAT for money (order_total) → NUMERIC(10,2); binary floats drift.\n3. Magic numbers: order_status INTEGER with meanings in a comment →\n   ENUM / CHECK (status IN (...)) / lookup table.\n4. Implicit FK: order_user_id has no REFERENCES (and no index) →\n   real FK constraint with ON DELETE behavior + CREATE INDEX.\n5. JSON-as-TEXT for core data: product_details holds name/price/stock,\n   which are stable, queried columns → real columns (JSONB only for\n   genuinely variable attributes).\n6. TIMESTAMP without time zone ('created') → TIMESTAMPTZ, named created_at.\n7. SERIAL → BIGSERIAL; 4-byte keys overflow at 2.1B rows.\n8. No NOT NULL / CHECK anywhere (review_rating should be BETWEEN 1 AND 5).",
            explanation:
              'Every one of these is survivable alone; together they compound: the god table forces everything nullable, which kills constraints, which makes the implicit FK and magic numbers uncheckable, which pushes validation into app code, which the next service forgets. Schema rot is a system, and constraints are the immune system.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A billing report sums a month of transactions stored as DOUBLE PRECISION and comes out $0.03 different from the payment provider’s total. Finance is asking why. What is the root cause and the fix?',
            options: [
              'Rounding mode mismatch in the report SQL — add ROUND() to the SUM',
              'Binary floats cannot represent most decimal fractions exactly, so tiny per-row errors accumulate — the column must be NUMERIC, and the data needs a one-time migration',
              'A race condition wrote a duplicate transaction — add a unique constraint',
            ],
            answer: 1,
            explanation:
              'Values like 0.10 have no exact binary representation, so every stored amount can be off by a hair and SUM aggregates the hairs into visible cents. ROUND() hides the symptom per-query and no constraint helps. NUMERIC stores exact decimals — this is why money columns are NUMERIC, never FLOAT, from day one: the fix later is a full-table migration.',
          },
          {
            question:
              "Users have a preferences JSONB column. A new feature filters users by preferences->>'language' on every request, and it’s now the slowest query in the app. Best schema response?",
            options: [
              'Promote language to a real indexed column (backfilled from the JSON) — it’s a stable, hot-path attribute now, not a flexible one',
              'Wrap the query in a materialized view refreshed nightly',
              'Move all preferences out of JSONB into an entity-attribute-value table for queryability',
            ],
            answer: 0,
            explanation:
              'JSONB is the right home for genuinely variable, rarely-filtered attributes. The moment one key is queried on every request it has become a first-class column: promote it, index it, constrain it. A matview adds staleness for something a plain column solves, and EAV is strictly worse than the JSONB you already have. (A GIN or expression index on the JSONB is a middle option, but a promoted column is cleaner for a permanent hot path.)',
          },
          {
            question:
              'orders.user_id has a proper FK constraint, but "orders for this user" takes 2 seconds on a 50M-row table, and deleting a user takes 30 seconds. EXPLAIN shows sequential scans on orders. What was missed?',
            options: [
              'The FK constraint is invalid and Postgres is revalidating it per query',
              'Nothing — FK lookups are always sequential; the table needs partitioning',
              'The index on the FK column: Postgres does not create indexes on foreign key columns automatically, so both the join and the delete-side FK check scan the table',
            ],
            answer: 2,
            explanation:
              'A foreign key constraint enforces integrity but creates no index on the referencing column (only the referenced PK side is indexed). Every "child rows for this parent" query and every parent DELETE (which must check for referencing rows) becomes a full scan. CREATE INDEX idx_orders_user ON orders(user_id) fixes both. Indexing every FK column is a pre-ship checklist item precisely because this failure is silent until the table grows.',
          },
          {
            question:
              'A product catalog stores addresses across four tables (countries → states → cities → streets), and the checkout page’s "show shipping address" query joins all of them, showing up in the p95 latency report. The team never queries by geography. What went wrong?',
            options: [
              'Over-normalization: the hierarchy adds joins and complexity while removing no meaningful redundancy for this workload — a TEXT/JSONB address on the order would do',
              'The tables are missing covering indexes; add them and keep the design',
              'Addresses should be in a separate addresses microservice',
            ],
            answer: 0,
            explanation:
              'Normalization is a tool against update anomalies, and shipping addresses are effectively immutable snapshots — there is no anomaly to prevent. The four-way join is pure cost. 3NF is the default, but every split needs a purpose; "we might need location analytics someday" is the premature-optimization anti-pattern running in the normalize direction. Indexes reduce the pain but don’t remove the needless joins.',
          },
          {
            question:
              'After a product is renamed from "Tafsir Vol. 1" to "Tafsir Ibn Kathir Vol. 1", customers report their old invoices now show the new name. The invoice page joins order_items to products for the display name. What is the correct design?',
            options: [
              'Add a product_name_history table and join to the version that was current at order time',
              'Snapshot product_name (and unit_price) into order_items at purchase — an invoice is a record of what the customer saw, and must not follow later product changes',
              'Forbid renaming products that have ever been ordered',
            ],
            answer: 1,
            explanation:
              'This is the snapshot denormalization pattern, and it’s about correctness, not speed: "the product’s current name" and "the name at purchase time" are different facts, so storing the second in order_items duplicates nothing. A history table can work but is heavy machinery for invoice display; freezing product names punishes the catalog to protect the ledger. Snapshot columns also let product_id be nullable so hard-deleted products don’t orphan history.',
          },
          {
            question:
              'A dashboard shows each seller’s total revenue, cached in a sellers.total_revenue column updated by an async job after each sale. Sellers report numbers frozen for two weeks; the job had been crashing silently. Which change most directly prevents a recurrence?',
            options: [
              'Switch the column maintenance to a trigger, or add an automated consistency check that compares cached values against the source aggregation and alerts on drift',
              'Cache the value in Redis instead of a column',
              'Drop the cached column and compute the SUM on every dashboard load',
            ],
            answer: 0,
            explanation:
              'Every denormalized value needs a maintenance strategy AND drift monitoring. A trigger gives transactional consistency (at some write cost); if async is kept for throughput, a scheduled job that recomputes and compares (alerting on mismatch) turns silent staleness into a paged alert. Redis moves the same staleness problem elsewhere, and recomputing on every load re-creates the performance problem the cache existed to solve — possibly fine, but it doesn’t address "our derived data can silently rot".',
          },
          {
            question:
              'A registration bug report: a user deleted their account (soft delete via deleted_at) and cannot sign up again — "email already taken". The table has UNIQUE (email). What is the fix?',
            options: [
              'NULL out the email column when soft-deleting a user',
              'Replace the unique constraint with a partial unique index: UNIQUE ON users(email) WHERE deleted_at IS NULL',
              'Hard-delete users instead of soft-deleting them',
            ],
            answer: 1,
            explanation:
              'The partial unique index enforces uniqueness only among live rows, so deleted accounts keep their email (preserving history and audit trails) without blocking re-registration. Nulling the email destroys the historical record soft delete exists to keep, and hard delete throws away the requirement rather than meeting it. This constraint interaction is the standard soft-delete gotcha — design it in with the deleted_at column, not after the first support ticket.',
          },
          {
            question:
              'Two services will both create rows in a shared events table, and event IDs appear in public URLs. The team debates BIGSERIAL vs UUID primary keys. Which consideration set is accurate?',
            options: [
              'UUIDs are always slower and should never be primary keys; use BIGSERIAL with an offset per service',
              'BIGSERIAL is fine because Postgres sequences are cluster-global across databases',
              'UUIDs allow both services to generate IDs without coordination and don’t leak row counts in URLs; the costs are 16-byte keys and, for random v4, scattered index insertions — UUIDv7’s time-ordering mitigates that',
            ],
            answer: 2,
            explanation:
              'Multiple independent writers plus public exposure are exactly the two signals that favor UUIDs: no sequence coordination, and opaque identifiers (sequential IDs reveal volume and are enumerable). The honest costs are index size and v4’s random insert pattern causing B-tree bloat — which time-ordered UUIDv7 largely fixes. Sequences are per-database, not cluster-global, and per-service offsets are a fragile hand-rolled shard scheme.',
          },
          {
            question:
              'A Ramadan campaign page shows a live "verses read worldwide" total, stored in one row: UPDATE stats SET total = total + 1 on every verse view. Under peak traffic, p95 latency on the reading endpoint jumps from 40 ms to 3 s, while CPU sits mostly idle. What is happening and what is the fix?',
            options: [
              'The stats table needs an index on total so the UPDATE can find the row faster',
              'Every request is waiting on the same row lock, so writes run one at a time — shard the counter across N rows (SUM on read), or append events / INCR in Redis and flush on a schedule',
              'Postgres is out of connections — raise max_connections so more UPDATEs run in parallel',
            ],
            answer: 1,
            explanation:
              'A single row every request updates is a hot row: each UPDATE takes the row lock and holds it until commit, so concurrent requests queue behind one another and latency climbs while the CPU waits. An index doesn’t help (finding one row is already instant), and more connections only lengthen the queue for the same lock. Spreading the counter across slots, or moving increments out of the request path entirely, removes the single point of contention — and a campaign total can tolerate seconds of staleness.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
