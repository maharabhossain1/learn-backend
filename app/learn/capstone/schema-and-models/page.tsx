import type { Metadata } from 'next';
import Link from 'next/link';

import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Capstone 01 — Schema & Models',
  description:
    'Design the Maktabah database from product requirements alone: derive the ERD, write the Django models, enforce every constraint in Postgres, and defend every key choice before a line of endpoint code exists.',
};

export default function SchemaAndModelsPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 01"
        title="Schema & Models"
        intro="Requirements are final as of this morning's sync — I've pasted them below, and they will not change this quarter. Before anyone writes an endpoint, I want the database designed, reviewed, and migrated. I've seen what happens when a team ships APIs against a schema they made up on day one: six months later every deploy is a data migration and half the constraints live in Python where concurrent requests walk straight past them. Not on this project. You get the product requirements — not a schema. Deriving the schema is the ticket."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>MAK-1 · Design the Maktabah database.</strong> Here is everything the product
          does, in product language. Your job is to turn it into tables:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Users read <strong>books</strong>; every book is divided into ordered{' '}
            <strong>chapters</strong> the user reads online.
          </li>
          <li>
            A user can <strong>review a book once</strong> — one review per user per book, with a
            rating of <strong>1 to 5</strong> and an optional written body.
          </li>
          <li>
            Other users <strong>vote</strong> on reviews to surface the best ones — but a user can
            vote on a given review <strong>at most once</strong>. Vote totals are shown everywhere,
            constantly.
          </li>
          <li>
            Users can <strong>bookmark</strong> a chapter with a <strong>private note</strong> — one
            bookmark per user per chapter.
          </li>
          <li>
            Reading is tracked <strong>per chapter</strong>: every reading session records which
            chapter, when, and <strong>how many seconds</strong> were read. This feeds progress %,
            streaks, and a leaderboard. It is by far the highest-volume write path.
          </li>
          <li>
            Books carry <strong>per-language metadata that varies by book</strong>: an Arabic Quran
            translation has revelation-place and ayah counts; a hadith collection has grading and
            narrator-chain info; a classical text has manuscript details. No fixed set of fields.
          </li>
        </ul>
        <p>
          <strong>Acceptance criteria</strong> — the design review checks each of these, and
          &quot;it works on my machine&quot; is not one of them:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>An ERD covering every entity and relationship above.</li>
          <li>
            Django models in <code>library/models.py</code> and a first migration that applies
            cleanly to a fresh Postgres 16.
          </li>
          <li>
            <strong>Every constraint enforced in the database</strong> — rating range, one review
            per user per book, one vote per user per review — not just in Django validators or DRF
            serializers.
          </li>
          <li>
            <strong>Every foreign key indexed.</strong> (No other indexes yet — deliberately. We
            measure first; that&apos;s milestone 04.)
          </li>
          <li>
            A written justification for each key choice: primary key strategy, every{' '}
            <code>on_delete</code>, every column type, and where JSONB is or isn&apos;t used.
          </li>
        </ul>
        <p>
          <strong>Constraints</strong>: Django 5 + DRF on PostgreSQL 16 via docker-compose.
          Migrations run as <code>docker compose exec web python manage.py migrate</code>. We expect
          ~95% reads in production, and reading events will dwarf everything else in row count.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Normalize to 3NF — then earn every exception">
        <p>
          Start the way{' '}
          <Link href="/learn/databases/schema-design" className="text-primary underline">
            Schema Design
          </Link>{' '}
          taught you: nouns become tables, facts live in exactly one place, and every non-key column
          depends on the key, the whole key, and nothing but the key. Run the requirements through
          that filter and the entities fall out: users (Django&apos;s built-in auth user — do not
          write your own), books, chapters, reviews, review votes, reading events, bookmarks. The
          relationships are all one-to-many except two that look many-to-many — votes and bookmarks
          — and both carry their own facts (a vote has an owner; a bookmark has a note), so they get
          real tables, not Django&apos;s implicit <code>ManyToManyField</code> through-tables you
          can&apos;t attach constraints to.
        </p>
        <p>
          The one legitimate 3NF exception in this schema is the{' '}
          <strong>variable per-book metadata</strong>. You could model it as an EAV table (
          <code>book_id, key, value</code>) — and then every book detail page becomes a pivot query
          and nothing is typed. You could add thirty nullable columns — and every new book type is a
          migration. Or you accept that this data is{' '}
          <strong>read as a document, written as a document, and never queried relationally</strong>{' '}
          for filtering or joins: that is the textbook case for a <code>JSONB</code> column. The
          rule that keeps you honest: anything you filter, sort, join, or constrain on gets a real
          column (<code>category</code> and <code>language</code> are real columns with CHECK
          constraints for exactly this reason); anything that is display-only, sparse, and
          shape-varying goes in <code>metadata</code>. The moment a &quot;metadata&quot; field shows
          up in a WHERE clause on a hot path, it graduates to a column.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Primary keys: BIGSERIAL, and why not UUID here">
        <p>
          Someone will propose UUIDs in the design review — someone always does. Know the actual
          trade before you answer. UUIDv4 keys buy you client-side ID generation (useful for
          offline-first apps and merging data across databases) and non-guessable public IDs. They
          cost you 16 bytes instead of 8 in every PK and every FK that references it, and — the part
          that matters at volume — <strong>random inserts scatter across the B-tree</strong> instead
          of appending to the rightmost leaf, so the index on a hot append table fragments and its
          working set stops fitting in cache.
        </p>
        <p>
          Now look at this workload: <code>reading_events</code> is projected at millions of rows,
          append-only, inserted from one Django app into one Postgres. There is no offline client
          generating IDs, no multi-master merge, and the API can avoid enumerable URLs where it
          matters (books already get a <code>slug</code>). Every reason to pay the UUID tax is
          absent and the biggest table is exactly the shape UUIDs hurt most. So:{' '}
          <strong>
            <code>BIGSERIAL</code> everywhere
          </strong>{' '}
          — which in Django 5 is just{' '}
          <code>DEFAULT_AUTO_FIELD = &quot;django.db.models.BigAutoField&quot;</code> and no
          explicit PK fields at all. Not <code>SERIAL</code>: a plain <code>INT</code> tops out at
          2.1B, and at 100M reading events a year that is a countdown timer, not a key. If we ever
          need non-guessable public identifiers, that&apos;s an <em>additional</em> column, not a
          replacement PK.
        </p>
      </ConceptBlock>

      <ConceptBlock title="on_delete is a product decision wearing a schema costume">
        <p>
          Every <code>ForeignKey</code> forces a question most engineers answer on autopilot:{' '}
          <strong>what should happen to this row when its parent dies?</strong> Django makes you
          write the answer down (<code>on_delete</code> has no default), and Postgres enforces it in
          the FK definition — so get it deliberately right per relationship, not uniformly.
        </p>
        <p>
          The content chain is easy: a book&apos;s chapters, reviews — and through reviews, their
          votes — have no meaning without the book. <code>CASCADE</code> all the way down. The hard
          question is the user:{' '}
          <strong>when someone deletes their account, what should survive?</strong> Their bookmarks
          and notes are private — deleting them is not just safe, it&apos;s what the user is asking
          for. Their reading events exist only to power <em>their</em> progress and streaks. Their
          votes were personal endorsements. All <code>CASCADE</code>. The genuinely debatable one is
          reviews: public content other readers rely on. Some products keep them (
          <code>SET_NULL</code> with a nullable author, rendered as &quot;deleted user&quot;) — but
          that breaks our one-review-per-user rule&apos;s meaning and, under a delete-my-data
          reading of privacy law, review text is user-generated data the user asked you to remove.
          For Maktabah the call is <code>CASCADE</code>: an account deletion removes everything the
          user created. Write that justification down — the review asks for it. And notice what none
          of these are: <code>models.PROTECT</code> would make user deletion throw, and{' '}
          <code>DO_NOTHING</code> hands you orphaned rows and FK violations at 3 AM.
        </p>
        <p>
          One trap to see now: cascading a user&apos;s <code>review_votes</code> silently makes the{' '}
          <code>vote_count</code> on <em>other people&apos;s</em> reviews stale. File that away — it
          is the opening scene of milestone 05.
        </p>
      </ConceptBlock>

      <ConceptBlock title="UNIQUE constraints are your concurrency layer's foundation">
        <p>
          &quot;One review per user per book&quot; and &quot;one vote per user per review&quot;
          sound like validation rules. They are not — they are <strong>concurrency rules</strong>,
          and the distinction is the difference between a schema that holds and one that leaks. A
          DRF serializer that checks &quot;does a review already exist?&quot; before saving runs a
          SELECT, then an INSERT. Two requests from a double-clicked submit button run that
          check-then-act <em>simultaneously</em>: both SELECTs see nothing, both INSERTs succeed,
          and you have two reviews from one user. No amount of Python fixes this, because the race
          lives between two statements.
        </p>
        <p>
          A database <code>UNIQUE (user_id, book_id)</code> constraint closes it, because Postgres
          enforces uniqueness inside the index itself under a lock — the second INSERT{' '}
          <em>blocks</em> until the first commits, then fails with a constraint violation your code
          can catch (<code>IntegrityError</code>) and turn into a clean 409. The same mechanism is
          what makes <code>INSERT ... ON CONFLICT</code> (Django&apos;s{' '}
          <code>update_or_create</code> path, and the idempotency trick milestone 05 will need for
          retried vote requests) possible at all:{' '}
          <strong>ON CONFLICT requires a unique index to conflict against</strong>. Skip the
          constraint today and milestone 05&apos;s race-condition work has no floor to stand on. The
          full mechanics are in{' '}
          <Link href="/learn/databases/locks-deadlocks" className="text-primary underline">
            Locks &amp; Deadlocks
          </Link>{' '}
          — for now, the rule: every &quot;at most one X per Y&quot; sentence in a requirements doc
          is a UNIQUE constraint, in the database, non-negotiable.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Type discipline: the boring choices that never page you">
        <p>
          Three type rules, each one a future incident avoided.{' '}
          <strong>
            Timestamps are always <code>TIMESTAMPTZ</code>
          </strong>{' '}
          — plain <code>TIMESTAMP</code> stores a wall-clock time with no zone, and the first time a
          server, a replica, or a Dhaka-based user disagrees about what &quot;9 AM&quot; means, your
          streak calculations are quietly wrong. Django&apos;s <code>DateTimeField</code> with{' '}
          <code>USE_TZ = True</code> gives you <code>timestamptz</code> for free; just never turn
          that setting off.{' '}
          <strong>
            Strings are <code>TEXT</code>
          </strong>{' '}
          — in Postgres, <code>VARCHAR(255)</code> has identical storage and performance to{' '}
          <code>TEXT</code>; the 255 is a cargo-culted MySQL habit that buys you nothing except a
          production error the day a legitimate classical-text title runs 260 characters. Where a
          length limit is a real product rule, that&apos;s a CHECK constraint you chose, not a magic
          number you inherited.{' '}
          <strong>
            Money and exact quantities are <code>NUMERIC</code>, never float
          </strong>{' '}
          — Maktabah has no prices yet, but the day donations land, remember that{' '}
          <code>0.1 + 0.2</code> in a double is not <code>0.3</code>, and auditors do not accept
          &quot;floating point&quot; as a line item. And size integers to their reality:{' '}
          <code>rating</code> is a <code>SMALLINT</code> with a CHECK, <code>seconds_read</code> is
          an <code>INT</code> with a positivity CHECK — a type is the cheapest constraint you own.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Schemas are derived from requirements, not invented: nouns → tables, "at most one X per Y" → UNIQUE constraint, "varies by book" → JSONB only because it is never filtered or joined on.',
          'Every rule the business states gets enforced in Postgres — CHECK, UNIQUE, NOT NULL, FK — because serializer validation cannot survive two concurrent requests.',
          'BIGSERIAL fits this workload: single writer, append-heavy hot table, no offline ID generation — UUIDs would cost B-tree locality and 2× key width for benefits Maktabah does not use.',
          'on_delete is a product decision per relationship: content cascades with its book; a deleted account takes its reviews, votes, bookmarks, and reading events with it — and that choice leaves vote_count stale, which milestone 05 inherits.',
          'TIMESTAMPTZ over TIMESTAMP, TEXT over VARCHAR(255), NUMERIC over float, SMALLINT where the domain is small — types are constraints you get for free.',
          'Foreign keys are indexed (Django does this by default); nothing else is. Indexing without measurement is milestone 04’s job, and guessing now would only muddy those measurements.',
        ]}
      />

      <PracticeLab
        title="The work"
        intro="Do these in order, in your own repo, before opening any solution — the design review (the quiz) assumes you have a defensible answer for every choice, not just a working migrate."
        exercises={[
          {
            prompt:
              'Design the ERD from the requirements in the ticket. List every table, every column with its Postgres type, every relationship, and every constraint — before touching Django. Write it as annotated DDL: every constraint gets a comment saying which requirement sentence it enforces.',
            hint: 'Work sentence by sentence through the ticket. "Once each" / "at most once" / "one per user per chapter" are all the same schema feature. "Varies by book" is the JSONB signal. Do not forget that chapters are ordered within a book — that is a constraint too.',
            solution:
              "-- users: Django's built-in auth_user. Never hand-roll auth.\n\nCREATE TABLE books (\n    id          BIGSERIAL PRIMARY KEY,\n    title       TEXT NOT NULL,\n    slug        TEXT NOT NULL UNIQUE,          -- stable public identifier for URLs\n    author_name TEXT NOT NULL,\n    category    TEXT NOT NULL\n        CHECK (category IN ('quran','hadith','fiqh','seerah','aqeedah','other')),\n                                               -- filtered on (?category=) => real column,\n                                               -- CHECK instead of lookup table for scope\n    language    TEXT NOT NULL\n        CHECK (language IN ('ar','en','bn')),  -- filtered on (?language=) => real column\n    metadata    JSONB NOT NULL DEFAULT '{}',   -- \"per-language metadata that varies\":\n                                               -- display-only, shape-varying => JSONB\n    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()\n);\n\nCREATE TABLE chapters (\n    id      BIGSERIAL PRIMARY KEY,\n    book_id BIGINT NOT NULL REFERENCES books(id) ON DELETE CASCADE,\n    number  INT NOT NULL CHECK (number >= 1),  -- \"ordered chapters\"\n    title   TEXT NOT NULL,\n    body    TEXT NOT NULL,\n    UNIQUE (book_id, number)                   -- no two chapter 3s in one book\n);\n\nCREATE TABLE reviews (\n    id         BIGSERIAL PRIMARY KEY,\n    user_id    BIGINT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,\n    book_id    BIGINT NOT NULL REFERENCES books(id) ON DELETE CASCADE,\n    rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),  -- \"ratings 1-5\"\n    body       TEXT NOT NULL DEFAULT '',       -- written body optional => empty, not NULL\n    vote_count INT NOT NULL DEFAULT 0 CHECK (vote_count >= 0),\n                                               -- denormalized: \"vote totals shown\n                                               -- everywhere, constantly\" at 95% reads\n    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),\n    UNIQUE (user_id, book_id)                  -- \"users review books once each\"\n);\n\nCREATE TABLE review_votes (\n    id        BIGSERIAL PRIMARY KEY,\n    review_id BIGINT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,\n    user_id   BIGINT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,\n    UNIQUE (review_id, user_id)                -- \"votes once per review\"\n);\n\nCREATE TABLE reading_events (\n    id           BIGSERIAL PRIMARY KEY,        -- BIGSERIAL matters most here:\n                                               -- highest-volume, append-only table\n    user_id      BIGINT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,\n    chapter_id   BIGINT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,\n    occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),\n    seconds_read INT NOT NULL CHECK (seconds_read > 0)\n                                               -- \"tracked per chapter with duration\";\n                                               -- a 0-second read is a client bug\n    -- deliberately NO unique constraint: multiple sessions on one chapter are real\n);\n\nCREATE TABLE bookmarks (\n    id         BIGSERIAL PRIMARY KEY,\n    user_id    BIGINT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,\n    chapter_id BIGINT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,\n    note       TEXT NOT NULL DEFAULT '',       -- \"private note\" — privacy is enforced\n                                               -- in the API layer, ownership by user_id\n    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),\n    UNIQUE (user_id, chapter_id)               -- one bookmark per user per chapter\n);",
            explanation:
              'Every constraint traces to a requirement sentence — that traceability is what the design review is grading. Note the two deliberate asymmetries: reading_events has no UNIQUE (re-reading a chapter is legitimate; how retried POSTs are deduplicated is a milestone 05 problem, not a schema-shape problem), and reviews.vote_count exists even though it violates 3NF — it is a documented denormalization for a 95%-read workload, and keeping it correct under concurrency is exactly what milestone 05 exists to teach. An interviewer would probe next: why CHECK for category instead of a categories lookup table? Answer: the value set is small, changes require a deploy anyway at this stage, and a lookup table adds a join to every book list query for zero current benefit — it can be promoted later.',
          },
          {
            prompt:
              'Write the Django models in library/models.py. Every database constraint from your DDL must appear in Meta.constraints so it lands in the migration — and add NO indexes beyond what ForeignKey gives you by default. If you feel the urge to add db_index=True somewhere, write down where and why, and then don’t.',
            hint: 'models.UniqueConstraint and models.CheckConstraint in Meta.constraints; Q objects for the check conditions. settings.AUTH_USER_MODEL for every user FK. related_name on every FK — you will thank yourself in milestone 04’s ORM work.',
            solution:
              "# library/models.py\nfrom django.conf import settings\nfrom django.db import models\n\n\nclass Book(models.Model):\n    class Category(models.TextChoices):\n        QURAN = 'quran'\n        HADITH = 'hadith'\n        FIQH = 'fiqh'\n        SEERAH = 'seerah'\n        AQEEDAH = 'aqeedah'\n        OTHER = 'other'\n\n    title = models.TextField()\n    slug = models.SlugField(unique=True)\n    author_name = models.TextField()\n    category = models.TextField(choices=Category.choices)\n    language = models.TextField()  # 'ar' | 'en' | 'bn'\n    metadata = models.JSONField(default=dict)\n    created_at = models.DateTimeField(auto_now_add=True)\n\n    class Meta:\n        constraints = [\n            models.CheckConstraint(\n                condition=models.Q(category__in=Book.Category.values),\n                name='book_category_valid',\n            ),\n            models.CheckConstraint(\n                condition=models.Q(language__in=['ar', 'en', 'bn']),\n                name='book_language_valid',\n            ),\n        ]\n\n\nclass Chapter(models.Model):\n    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name='chapters')\n    number = models.PositiveIntegerField()\n    title = models.TextField()\n    body = models.TextField()\n\n    class Meta:\n        constraints = [\n            models.UniqueConstraint(fields=['book', 'number'], name='chapter_unique_per_book'),\n            models.CheckConstraint(condition=models.Q(number__gte=1), name='chapter_number_positive'),\n        ]\n\n\nclass Review(models.Model):\n    user = models.ForeignKey(\n        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='reviews'\n    )\n    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name='reviews')\n    rating = models.SmallIntegerField()\n    body = models.TextField(blank=True, default='')\n    vote_count = models.IntegerField(default=0)\n    created_at = models.DateTimeField(auto_now_add=True)\n\n    class Meta:\n        constraints = [\n            models.UniqueConstraint(fields=['user', 'book'], name='review_once_per_user_book'),\n            models.CheckConstraint(\n                condition=models.Q(rating__gte=1) & models.Q(rating__lte=5),\n                name='review_rating_1_to_5',\n            ),\n            models.CheckConstraint(\n                condition=models.Q(vote_count__gte=0), name='review_vote_count_non_negative'\n            ),\n        ]\n\n\nclass ReviewVote(models.Model):\n    review = models.ForeignKey(Review, on_delete=models.CASCADE, related_name='votes')\n    user = models.ForeignKey(\n        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='review_votes'\n    )\n\n    class Meta:\n        constraints = [\n            models.UniqueConstraint(fields=['review', 'user'], name='vote_once_per_user_review'),\n        ]\n\n\nclass ReadingEvent(models.Model):\n    user = models.ForeignKey(\n        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='reading_events'\n    )\n    chapter = models.ForeignKey(\n        Chapter, on_delete=models.CASCADE, related_name='reading_events'\n    )\n    occurred_at = models.DateTimeField(auto_now_add=True)\n    seconds_read = models.IntegerField()\n\n    class Meta:\n        constraints = [\n            models.CheckConstraint(\n                condition=models.Q(seconds_read__gt=0), name='reading_event_seconds_positive'\n            ),\n        ]\n\n\nclass Bookmark(models.Model):\n    user = models.ForeignKey(\n        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='bookmarks'\n    )\n    chapter = models.ForeignKey(Chapter, on_delete=models.CASCADE, related_name='bookmarks')\n    note = models.TextField(blank=True, default='')\n    created_at = models.DateTimeField(auto_now_add=True)\n\n    class Meta:\n        constraints = [\n            models.UniqueConstraint(fields=['user', 'chapter'], name='bookmark_once_per_user_chapter'),\n        ]\n\n# Deliberately absent: db_index=True on occurred_at, Meta.indexes on\n# (book, -vote_count), anything on reading_events beyond the FK indexes.\n# Tempting — and unmeasured. Milestone 04 adds indexes against real\n# EXPLAIN output at seed volume; guessing now pollutes that experiment.",
            explanation:
              "Meta.constraints is the load-bearing choice: unlike serializer validators, these compile into the migration as real ALTER TABLE ... ADD CONSTRAINT statements. Two Django facts worth defending in review: every ForeignKey gets a B-tree index automatically, which is how the 'every FK indexed' criterion is met with zero extra code; and UniqueConstraint also creates the unique index that INSERT ... ON CONFLICT will target later. The trailing comment is the answer to a probe you should expect: 'why is there no index on occurred_at for the leaderboard?' Because no leaderboard query exists yet, and indexes chosen by vibes are exactly what milestone 04's measurement discipline is designed to replace.",
          },
          {
            prompt:
              'Prove the UNIQUE(user_id, book_id) review rule does what serializer validation cannot. Open two psql sessions against your migrated database and simulate the double-submit race: both transactions check for an existing review, both see none, both insert. Narrate what happens at each step.',
            setup:
              '-- Session A and Session B, side by side, same user (id 1), same book (id 1).\n-- This is exactly what two gunicorn workers do when a user double-clicks Submit.',
            hint: 'BEGIN in both sessions. Run the SELECT in both first (both see zero rows — that is the broken check-then-act). Then INSERT in A, and INSERT in B before A commits. Watch B’s prompt.',
            solution:
              '-- Session A                              -- Session B\nBEGIN;\nSELECT id FROM reviews\n WHERE user_id = 1 AND book_id = 1;\n-- 0 rows. "No review yet, safe!"\n                                           BEGIN;\n                                           SELECT id FROM reviews\n                                            WHERE user_id = 1 AND book_id = 1;\n                                           -- 0 rows. Also "safe". Both checks passed.\nINSERT INTO reviews (user_id, book_id,\n    rating, body, vote_count, created_at)\nVALUES (1, 1, 5, \'excellent\', 0, now());\n-- INSERT 0 1\n                                           INSERT INTO reviews (user_id, book_id,\n                                               rating, body, vote_count, created_at)\n                                           VALUES (1, 1, 4, \'good\', 0, now());\n                                           -- ...blocks. No error, no result. B is\n                                           -- waiting on A\'s uncommitted unique-index\n                                           -- entry for (1, 1).\nCOMMIT;\n                                           -- B immediately unblocks:\n                                           -- ERROR: duplicate key value violates\n                                           -- unique constraint\n                                           -- "review_once_per_user_book"\n                                           ROLLBACK;\n\n-- Without the constraint: both INSERTs succeed, two reviews from user 1.\n-- The SELECT check passed in BOTH sessions — Python-level validation ran\n-- exactly as written and still failed, because the race lives between\n-- the SELECT and the INSERT.',
            explanation:
              "The blocking behavior is the whole lesson: Postgres saw A's uncommitted index entry for (1, 1) and made B wait to find out whether A commits (violation) or rolls back (B proceeds). No isolation level below SERIALIZABLE fixes the SELECT-then-INSERT version, because both SELECTs run against snapshots where the row does not exist. In Django, the constraint violation surfaces as django.db.IntegrityError — the view catches it and returns 409, or sidesteps it entirely with update_or_create, which compiles to INSERT ... ON CONFLICT against this very index. Interview probe: 'so is the serializer check useless?' No — it gives friendly 400s for the 99% non-race case. It is a UX layer; the constraint is the correctness layer. You need both, and only one of them is optional.",
          },
          {
            prompt:
              'Decide on_delete for every foreign key in the schema — all nine of them — with a one-line justification each. For the user-owned four, answer the product question first: when a user deletes their Maktabah account, what should remain? Then say which alternative (PROTECT, SET_NULL) you rejected and why.',
            hint: 'Group them: the content chain (things that belong to a book) and the user-owned rows. For reviews, think about both the reader who relies on them and the user who asked to be deleted. What does SET_NULL do to your UNIQUE(user, book) constraint?',
            solution:
              '# The content chain — a child is meaningless without its parent:\nChapter.book        CASCADE  # chapters are the book\'s content; no book, no chapters\nReview.book         CASCADE  # a review of a deleted book helps no one\nReviewVote.review   CASCADE  # a vote on a deleted review is noise\nReadingEvent.chapter CASCADE # progress on deleted content cannot be displayed\nBookmark.chapter    CASCADE  # a bookmark pointing at nothing is a broken link\n\n# The user-owned rows — "delete my account" means delete my data:\nReview.user         CASCADE  # user-generated content; the user asked for removal\nReviewVote.user     CASCADE  # a personal endorsement; meaningless post-deletion\n                             # (side effect: other reviews\' vote_count goes stale\n                             #  — logged as tech debt, addressed in milestone 05)\nReadingEvent.user   CASCADE  # exists only to power THIS user\'s progress/streaks\nBookmark.user       CASCADE  # private notes; retaining them is a liability\n\n# Rejected alternatives, and why:\n#\n# PROTECT on any user FK — turns account deletion into an exception. Fine\n#   when children are business records you must retain (invoices); wrong\n#   when the child data belongs to the person being deleted.\n# SET_NULL on Review.user ("deleted user" reviews) — requires null=True,\n#   quietly weakens UNIQUE(user, book) (Postgres treats NULLs as distinct,\n#   so orphaned reviews stack up per book), and keeps user-authored text\n#   after a deletion request. If product later wants review retention, the\n#   honest design is anonymization-with-consent, not a NULL FK.\n# DO_NOTHING — punts referential integrity to Postgres raising FK errors\n#   at delete time. It is not a decision; it is deferring one to an outage.',
            explanation:
              'The grouping is the transferable skill: on_delete is decided per relationship by asking who owns the data and what the parent’s deletion means, not by picking a project-wide default. The SET_NULL rejection hides the sharpest detail — NULLs are pairwise-distinct in ordinary unique indexes, so UNIQUE(user_id, book_id) stops constraining orphaned rows at all. And the vote_count staleness note is doing real work: a design review that ends with known, written-down debt ("cascaded vote deletions desync the counter; fix scheduled") is a pass; the same debt discovered by support tickets is not. That bug report arrives, on schedule, in milestone 05.',
          },
          {
            prompt:
              'Design the JSONB metadata field’s contents: write example documents for three books — a Quran translation, a hadith collection, a classical fiqh text — and state the rule for what may live in metadata versus what must be a column. Then show the one query pattern that signals a field needs to graduate out of JSONB.',
            hint: 'The documents should share almost no keys — that is the point. The graduation signal involves a WHERE clause.',
            solution:
              '-- A Quran translation (\'language\': \'bn\'):\n{\n  "translator": "Taisirul Quran",\n  "source_language": "ar",\n  "revelation_order_included": true,\n  "ayah_count": 6236,\n  "script": "bengali"\n}\n\n-- A hadith collection (\'language\': \'ar\'):\n{\n  "compiler": "Imam al-Bukhari",\n  "grading_system": "sahih",\n  "hadith_count": 7563,\n  "isnad_included": true,\n  "commentary": "Fath al-Bari references"\n}\n\n-- A classical fiqh text (\'language\': \'ar\'):\n{\n  "madhab": "shafi\'i",\n  "era_hijri": "5th century",\n  "manuscript_source": "Dar al-Kutub, Cairo",\n  "editor": "critical edition, 1998"\n}\n\n-- The rule:\n--   COLUMN if the API filters, sorts, joins, or uniquely constrains on it\n--     (category, language: both appear in GET /api/books/?category=&language=)\n--   METADATA if it is display-only, sparse across books, and shape-varying\n--     (nothing above appears in a WHERE clause anywhere in the API contract)\n\n-- The graduation signal — the moment this appears on a hot path:\nSELECT * FROM books WHERE metadata->>\'madhab\' = \'shafi\'\'i\';\n-- an untyped, unindexed, unconstrained filter. If product makes madhab a\n-- browse facet, it becomes a real TEXT column (with a CHECK, and later an\n-- index if measurement warrants) via a backfill migration:\n--   ALTER TABLE books ADD COLUMN madhab TEXT;\n--   UPDATE books SET madhab = metadata->>\'madhab\' WHERE metadata ? \'madhab\';',
            explanation:
              "The three documents sharing zero keys is the proof that JSONB is right here — modeling them as columns means a table where most cells are NULL and every new book genre is a migration. The rule is mechanical on purpose: check the API contract, and category/language are the only metadata-ish values any endpoint filters on, so they are the only ones that became columns. Interview probe: 'couldn’t you just add a GIN index and query JSONB directly?' You could — and you would have untyped data, no CHECK constraints, and jsonb_path_ops queries where a btree on a TEXT column would do. GIN-indexed JSONB is for genuinely dynamic query shapes; a known facet deserves a real column.",
          },
          {
            prompt:
              'Before merging: run makemigrations, then read every line of SQL the migration will execute using sqlmigrate. Verify each acceptance criterion against the SQL — constraints present, FK indexes present, nothing extra. List what you checked.',
            setup:
              'docker compose exec web python manage.py makemigrations library\ndocker compose exec web python manage.py sqlmigrate library 0001',
            hint: 'You are grepping the output for three things: ADD CONSTRAINT lines (one per Meta constraint), CREATE INDEX lines (FK columns only), and anything you did not ask for.',
            solution:
              '$ docker compose exec web python manage.py sqlmigrate library 0001\n\nBEGIN;\nCREATE TABLE "library_book" (\n    "id" bigint NOT NULL PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY,\n    "title" text NOT NULL,\n    "slug" varchar(50) NOT NULL UNIQUE,\n    "author_name" text NOT NULL,\n    ...\n    "metadata" jsonb NOT NULL,\n    "created_at" timestamptz NOT NULL\n);\n-- ... CREATE TABLE for chapter, review, reviewvote, readingevent, bookmark ...\n\n-- Checklist item 1 — every business rule is an ADD CONSTRAINT:\nALTER TABLE "library_review" ADD CONSTRAINT "review_once_per_user_book"\n    UNIQUE ("user_id", "book_id");\nALTER TABLE "library_review" ADD CONSTRAINT "review_rating_1_to_5"\n    CHECK (("rating" >= 1 AND "rating" <= 5));\nALTER TABLE "library_reviewvote" ADD CONSTRAINT "vote_once_per_user_review"\n    UNIQUE ("review_id", "user_id");\nALTER TABLE "library_bookmark" ADD CONSTRAINT "bookmark_once_per_user_chapter"\n    UNIQUE ("user_id", "chapter_id");\nALTER TABLE "library_chapter" ADD CONSTRAINT "chapter_unique_per_book"\n    UNIQUE ("book_id", "number");\nALTER TABLE "library_readingevent" ADD CONSTRAINT "reading_event_seconds_positive"\n    CHECK ("seconds_read" > 0);\n-- (+ category/language/vote_count checks)\n\n-- Checklist item 2 — FK indexes exist, from ForeignKey defaults:\nCREATE INDEX "library_chapter_book_id_..." ON "library_chapter" ("book_id");\nCREATE INDEX "library_review_user_id_..." ON "library_review" ("user_id");\nCREATE INDEX "library_review_book_id_..." ON "library_review" ("book_id");\nCREATE INDEX "library_readingevent_user_id_..." ON "library_readingevent" ("user_id");\nCREATE INDEX "library_readingevent_chapter_id_..." ON "library_readingevent" ("chapter_id");\n-- ... and the vote/bookmark FKs. ALTER TABLE ... FOREIGN KEY ... DEFERRABLE\n-- INITIALLY DEFERRED lines carry the ON DELETE behavior via Django.\n\n-- Checklist item 3 — nothing extra: no CREATE INDEX on occurred_at,\n-- vote_count, slug beyond its UNIQUE, or any non-FK column. Clean.\n\nCOMMIT;\n\n-- Two findings worth noticing while reading:\n-- 1. SlugField compiled to varchar(50), not text — an accidental length\n--    limit from a Django default. Acceptable, or switch to TextField +\n--    SlugValidator if 50 chars is a real risk for transliterated titles.\n-- 2. Django enforces ON DELETE CASCADE in the ORM layer by default rather\n--    than in the FK DDL — the constraint SQL says nothing about CASCADE.\n--    Acceptable while all writes go through Django; the day a bulk script\n--    or another service touches Postgres directly, revisit with\n--    db_constraint options or hand-written migration SQL.',
            explanation:
              "sqlmigrate is the review habit this exercise installs: the ORM is a code generator, and you sign off on generated SQL the same way you sign off on a colleague's. The two findings are the payoff — both are Django defaults silently diverging from the DDL you designed (varchar(50) slugs; ORM-level rather than DDL-level cascades), and both are invisible if you only ever run migrate and check that it exits 0. Neither blocks the merge, but both go in the written justification doc. Interview probe: 'when would ORM-enforced CASCADE actually bite?' Any path that bypasses the ORM — psql maintenance scripts, a future Go service, a bulk COPY cleanup — deletes parents and strands children, because Postgres itself was never told about the cascade.",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Design review, first challenge. The tech lead: "rating is just a number attached to a review — why isn’t there a separate ratings table, so a user could rate without writing a review?" Defend the schema.',
            options: [
              'Concede — a separate ratings table is more normalized, and normalization should win at design time',
              'A rating never exists without its review in this product: the requirement is one review per user per book with a 1–5 rating. A separate table would add a join to every list query and a second uniqueness rule to keep in lockstep, to support a "rate without reviewing" feature nobody specified',
              'Separate tables are only for many-to-many relationships, and rating-to-review is one-to-one',
            ],
            answer: 1,
            explanation:
              'Normalization separates facts with independent lifecycles — but rating and review have the same lifecycle here: created together, deleted together, uniquely constrained by the same (user, book) pair. Splitting them buys a join on the hottest read path and a synchronization burden, in exchange for a hypothetical feature. The right posture in review is "the schema follows the requirements; if product later ships rate-without-review, that is a real migration for a real feature." Option 3 is a made-up rule — one-to-one splits are legitimate for sparse or restricted-access columns, just not warranted here.',
          },
          {
            question:
              'Second challenge: "Every schema I’ve ever seen uses VARCHAR(255). You used TEXT everywhere. Why?"',
            options: [
              'TEXT is faster than VARCHAR in Postgres because it skips length validation',
              'In Postgres, TEXT and VARCHAR(n) have identical storage and performance; 255 is an inherited MySQL convention. An arbitrary limit adds a failure mode (a real 260-char classical title errors in production) without adding integrity — where a length rule is a genuine product rule, a CHECK constraint states it deliberately',
              'VARCHAR(255) wastes 255 bytes per row even when the value is shorter',
            ],
            answer: 1,
            explanation:
              'Both wrong options repeat common myths: Postgres varchar and text are the same varlena type under the hood — no padding (both store only actual length), and the length check on varchar is a trivial cost, not a meaningful slowdown. The real argument is about where rules come from: 255 encodes nothing about Maktabah, so it can only ever cause a spurious failure. A deliberate CHECK (char_length(title) <= 500) at least documents a decision someone made and can defend.',
          },
          {
            question:
              '"The DRF serializer already validates one-review-per-user-per-book and returns a nice 400. The DB constraint just duplicates that with an uglier error. Drop it?" What is the strongest counter?',
            options: [
              'Keep both, because defense in depth is always good practice',
              'The serializer check is SELECT-then-INSERT: two concurrent submissions both pass the SELECT before either INSERTs, and both succeed. Only the database — which serializes conflicting inserts inside the unique index — closes that race. The serializer is UX for the sequential case; the constraint is correctness for the concurrent one',
              'Serializer validation is skipped for superusers and bulk imports, so the constraint catches those paths',
            ],
            answer: 1,
            explanation:
              'Option 1 reaches the right conclusion without an argument — "defense in depth" will not survive a tech lead asking "in depth against what?" The answer is: against time. The race window between the serializer’s existence check and the INSERT is small but real, and double-click submissions plus retrying clients hit it constantly at scale. Option 3 is true-ish but incidental — fixable with better code, unlike the race, which no application code can fix. Bonus point in review: the unique index is also what INSERT ... ON CONFLICT will target for idempotent vote endpoints in milestone 05.',
          },
          {
            question:
              '"UUIDs are the modern default — every ID in our last project was a UUID. Why BIGSERIAL here?" Pick the defense that actually fits Maktabah.',
            options: [
              'UUIDs are randomly generated, so they can collide, and a collision on reading_events would corrupt streak data',
              'The workload has none of UUID’s use cases — no offline/client-side ID generation, no multi-database merging — and its biggest cost lands on our biggest table: random UUIDs scatter reading_events’ PK-index inserts across the B-tree instead of appending, hurting cache locality on a table headed for 100M rows/year, while doubling key width in every index and FK',
              'Django does not support UUID primary keys without a third-party package',
            ],
            answer: 1,
            explanation:
              'UUIDv4 collision probability is cryptographically negligible — option 1 gets laughed out of the review. Option 3 is false (models.UUIDField(primary_key=True, default=uuid.uuid4) is stock Django). The real argument is cost-benefit against this workload: the benefits list is empty and the costs concentrate on reading_events, the append-only table where sequential 8-byte keys keep the right edge of the B-tree hot in cache. Strong follow-up to volunteer: UUIDv7 (time-ordered) fixes the locality problem and is the right call when you do need client-generated IDs — which is precisely why the honest answer is "we don’t need them," not "UUIDs are bad."',
          },
          {
            question:
              'A teammate proposes simplifying: "bookmarks are just reading activity — put the note column on reading_events and drop the bookmarks table." What breaks?',
            options: [
              'Nothing breaks — it removes a table and a join, which is strictly simpler',
              'The cardinalities and lifecycles are incompatible: reading_events is append-only with many rows per (user, chapter) and no unique constraint, while a bookmark is exactly one mutable row per (user, chapter). Merged, "the note" has no single home — UNIQUE(user, chapter) would outlaw re-reading a chapter, and without it a note is smeared across N event rows. Deleting a bookmark would also mean deleting reading history',
              'It breaks because notes are TEXT and reading_events only stores integers',
            ],
            answer: 1,
            explanation:
              'This is the entity-identity test disguised as a simplification: a bookmark and a reading event answer to different keys. Events are facts about the past (never updated, unbounded per chapter); a bookmark is a current-state row (updated in place, at most one per chapter). Any merge forces one table to serve two incompatible uniqueness rules. It would also weld together two very different delete behaviors and put a mutable UPDATE path on what milestone 09 will treat as an immutable, partition-ready event stream. Tables earn their existence by having their own key and lifecycle — bookmarks pass that test.',
          },
          {
            question:
              '"vote_count on reviews is denormalized — the truth already lives in review_votes, and you taught us to normalize. Why does this column exist on day one?" What is the honest answer?',
            options: [
              'It should not exist yet — denormalize only after measuring, so the column should be added in milestone 04 when we have numbers',
              'COUNT(*) over review_votes would be wrong under concurrent voting, but an INT column is always accurate',
              'Vote totals render on every review in every list at ~95% reads, so the read pattern is certain now: without the column, every reviews page aggregates over what will be 1.5M vote rows. It is a documented, deliberate denormalization — and keeping it consistent with review_votes under concurrency is a known open problem this schema hands to milestone 05',
            ],
            answer: 2,
            explanation:
              'Option 1 sounds principled and is half right — measure before denormalizing — but the requirement ("vote totals shown everywhere, constantly") makes this read pattern a certainty, not a guess, and adding a counter column plus backfill after launch is far costlier than carrying an INT from day one. Option 2 is backwards: COUNT(*) over review_votes is always correct (it is the truth); the denormalized column is the thing that can drift — stale under cascaded deletes, lost-update-prone under concurrent increments. That drift is not hypothetical: the support ticket about wrong vote counts is already written, and it lands in milestone 05.',
          },
          {
            question:
              'Last one, from the security review: "bookmark notes are private. Where in this schema is that privacy enforced?" The correct — slightly uncomfortable — answer is:',
            options: [
              'The UNIQUE(user_id, chapter_id) constraint prevents other users from accessing the note',
              'Nowhere — the schema records ownership via user_id, but Postgres will hand any note to any connection that asks. Privacy is an authorization rule the API layer must enforce on every bookmark endpoint (queryset scoped to request.user), which makes it a standing test case, not a schema feature',
              'The JSONB metadata field encrypts private values at rest',
            ],
            answer: 1,
            explanation:
              'A trick question with a real lesson: not every requirement is a schema requirement, and knowing which is which is part of schema design. UNIQUE constrains what rows may exist, not who may read them; nothing in this milestone’s DDL is an access control. The schema’s contribution is making authorization enforceable — an unambiguous user_id owner on every private row — and the API milestone owns filtering every bookmark queryset by request.user. Flagging "privacy is deferred to the API layer, tracked as an acceptance criterion there" in this design review is exactly the kind of boundary-drawing a senior review rewards. (Row-Level Security is the Postgres-native alternative, deliberately out of scope here.)',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
