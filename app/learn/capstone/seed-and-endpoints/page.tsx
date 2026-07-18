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
  title: 'Capstone 02 — Seed Data & Naive Endpoints',
  description:
    'Milestone 02 of the Maktabah capstone: build a seed command that loads 5M reading events in minutes, then implement every API endpoint the obvious way — no optimization allowed yet.',
};

export default function SeedAndEndpointsPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 02"
        title="Seed Data & Naive Endpoints"
        intro="Schema's merged — nice work. Two things stand between us and a usable beta: the API doesn't exist yet, and your dev database has 50 rows in it. Both are this milestone. I want every endpoint in the contract working end-to-end, and I want the database loaded to realistic volume before anyone declares anything 'fast'. 'It works on my 50-row dev DB' is how every slow query in history got shipped. One rule, and I mean it: implement the endpoints the OBVIOUS way. No select_related, no annotate-everything cleverness, no caching. Milestones 03 and 04 are measurement and optimization — they need the slowness to actually exist so we can watch ourselves find it."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>User story:</strong> as a beta tester, I can browse books, read chapters, post and
          vote on reviews, log reading time, and see my streak — against a database that looks like
          production, not a toy.
        </p>
        <p>
          <strong>Acceptance criteria:</strong>
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            A <code>seed</code> management command produces exactly the canonical volumes:{' '}
            <strong>
              20k users, 5k books, 250k chapters, 500k reviews, 1.5M review_votes, 5M reading_events
            </strong>{' '}
            — and finishes in under ~10 minutes on a laptop.
          </li>
          <li>
            The command prints per-phase timing and is safe to re-run from a fresh database (
            <code>docker compose exec web python manage.py seed</code>).
          </li>
          <li>
            Every endpoint in the API contract is implemented and returns correct data:{' '}
            <code>GET /api/books/</code>, <code>GET /api/books/{'{id}'}/</code>,{' '}
            <code>GET /api/books/{'{id}'}/reviews/</code>, <code>POST /api/reviews/</code>,{' '}
            <code>POST /api/reviews/{'{id}'}/vote/</code>,{' '}
            <code>DELETE /api/reviews/{'{id}'}/vote/</code>, <code>POST /api/reading-events/</code>,{' '}
            <code>GET /api/me/progress/</code>, <code>GET /api/me/streak/</code>,{' '}
            <code>GET /api/leaderboard/</code>.
          </li>
          <li>Write endpoints require DRF token auth; reads are public.</li>
          <li>
            List endpoints use DRF&apos;s standard <code>PageNumberPagination</code>, page size 20.
            Yes, I know what page-number pagination costs at depth — that&apos;s deliberate,
            we&apos;ll measure it later.
          </li>
        </ul>
        <p>
          <strong>Constraints:</strong> obvious implementations only. If you catch yourself typing{' '}
          <code>select_related</code>, stop. Correctness is the bar for this milestone; speed is the
          next two.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Why 5 million rows, not 50">
        <p>
          The query planner is not the same program at 50 rows and at 5M rows. At 50 rows Postgres
          will happily sequential-scan everything, every plan looks identical, and every endpoint
          returns in 2ms — including the ones hiding an N+1 that fires 500 queries. At 5M rows the
          planner starts making real choices between scans and (future) indexes, sorts spill to
          disk, and a per-row query in a serializer becomes a visible catastrophe instead of a
          rounding error. You covered why plans flip with data volume in{' '}
          <Link href="/learn/databases/query-performance" className="text-primary underline">
            Query Performance
          </Link>{' '}
          — this milestone is where we build the dataset that makes those lessons observable in our
          own project. Every measurement in milestones 03–09 runs against this exact seed, so the
          volumes are not negotiable: change them and every EXPLAIN output in the later tickets
          stops matching yours.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Seeding fast: batches, one password hash, and skew">
        <p>
          The naive way to load 5M rows is a loop calling <code>.create()</code> — one INSERT, one
          network round trip, one transaction commit per row. At a generous 1ms per round trip
          that&apos;s 5,000 seconds for reading_events alone: <strong>an hour and a half</strong>,
          before the other 2.3M rows. The fix is <code>bulk_create(objs, batch_size=10_000)</code> —
          one multi-row INSERT per 10k objects, which turns hours into minutes. (The next rung up is
          Postgres <code>COPY</code>, which streams rows past the SQL layer entirely and is faster
          still — we don&apos;t need it at 5M, but know it exists for the day someone asks you to
          load 500M.)
        </p>
        <p>
          Two more traps. First, <strong>password hashing</strong>: Django&apos;s hasher is
          deliberately slow (~100ms per hash), so calling <code>set_password</code> 20,000 times is
          a half-hour of pure CPU. Hash one password once and reuse the hash string for every seeded
          user. Second — and this one matters for the whole project —{' '}
          <strong>the data must be skewed, not uniform</strong>. Real reading behavior follows a
          power law: roughly 80% of reading_events should come from 20% of users, and recent dates
          should be far denser than old ones. Uniform random data lies to you later: index
          selectivity, partition sizing, and cache hit rates all depend on skew, and a decision made
          on uniform data (milestones 04 and 08) will be the wrong decision. No <code>faker</code>{' '}
          dependency needed — a word list and <code>random.choice</code> generate plausible titles,
          and <code>random.betavariate</code> gives you the recency skew.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Loading 5M reading_events — why the method matters"
        columns={['Aspect', 'Per-row .create() loop', 'bulk_create(batch_size=10k)']}
        rows={[
          [
            'Round trips to Postgres',
            '5,000,000 — one INSERT per row',
            '500 — one multi-row INSERT per batch',
          ],
          [
            'Wall time for 5M rows',
            'Hours (network latency × row count dominates)',
            'A few minutes (bounded by generation + write throughput)',
          ],
          [
            'Memory profile',
            'Flat, but irrelevant given the runtime',
            'One batch of objects at a time — generate lazily, never materialize all 5M',
          ],
          [
            'What it skips',
            'Nothing — full save() path, signals, per-row commit',
            'save() and signals are bypassed; fine for seeds, a foot-gun for business logic',
          ],
          [
            'When to escalate',
            'Never use for bulk loads',
            'Beyond ~50M rows, drop to COPY via psycopg copy or \\copy from CSV',
          ],
        ]}
      />

      <ConceptBlock title="The endpoints, restated — shapes you must match">
        <p>
          The contract from milestone 00, now with expected response shapes. These are what the
          mobile team codes against, so field names are load-bearing:
        </p>
        <CodeBlock
          code={`GET /api/books/?category=&language=&sort=rating|recent   (paginated, 20/page)
  {"count": 5000, "next": "...", "previous": null, "results": [
    {"id": 1, "title": "...", "slug": "...", "author_name": "...",
     "category": "hadith", "language": "ar",
     "avg_rating": 4.3, "review_count": 118}
  ]}

GET /api/books/{id}/
  {"id": 1, "title": "...", ..., "avg_rating": 4.3, "review_count": 118,
   "chapters": [{"id": 9, "number": 1, "title": "..."}, ...],
   "progress_pct": 42.0}          // only when authenticated, else null

GET /api/books/{id}/reviews/?sort=top|recent   (paginated)
  {"results": [{"id": 7, "rating": 5, "body": "...", "vote_count": 12,
                "author_username": "reader_512", "has_voted": false,
                "created_at": "..."}]}

POST /api/reviews/                {"book": 1, "rating": 5, "body": "..."}
POST /api/reviews/{id}/vote/      → 201  (repeat → 409)
DELETE /api/reviews/{id}/vote/    → 204

POST /api/reading-events/         {"chapter_id": 9, "seconds_read": 300}
GET  /api/me/progress/            [{"book_id": 1, "progress_pct": 42.0}, ...]
GET  /api/me/streak/              {"current_streak_days": 6, "longest_streak_days": 21}

GET /api/leaderboard/?period=week|month
  [{"username": "reader_512", "total_seconds": 84210}, ...]  // top 20`}
          language="plaintext"
          className="mt-3"
        />
        <p>
          Auth is DRF&apos;s <code>TokenAuthentication</code> —{' '}
          <code>rest_framework.authtoken</code> in <code>INSTALLED_APPS</code>, tokens minted in the
          seed command so you can curl as any test user immediately.
        </p>
      </ConceptBlock>

      <ConceptBlock title="A warning, in writing">
        <p>
          <strong>You will be tempted to add select_related. Don&apos;t.</strong> You already know
          the reviews serializer is going to fire a query per row; you can probably already see
          three N+1s from here. Leave them in. In milestone 03 we turn on query counting and
          pg_stat_statements and <em>find</em> them with instruments, and in 04 we fix them with
          EXPLAIN output as evidence. If you fix them now, from intuition, you rob yourself of the
          entire measurement exercise — and you build the career habit of optimizing by guesswork,
          which is precisely the habit this project exists to break. We measure first. Ship the
          obvious version, note where you <em>think</em> the bodies are buried, and we&apos;ll
          compare your guesses against the data next sprint.
        </p>
      </ConceptBlock>

      <PracticeLab
        title="The work"
        intro="Work through these in order in your own Maktabah repo. Attempt each before opening the solution — the solutions are the reference implementation the later milestones assume."
        exercises={[
          {
            prompt:
              'Write the seed management command. It must produce exactly 20k users, 5k books, 250k chapters, 500k reviews, 1.5M review_votes, and 5M reading_events; use bulk_create with batches; hash the password once; skew reading_events (≈80% from 20% of users, recent dates dense); backfill reviews.vote_count in one UPDATE; and print timing per phase. Target: under 10 minutes total.',
            setup:
              '# Run inside the web container:\ndocker compose exec web python manage.py seed\n\n# Canonical volumes (do not change — all later EXPLAIN output depends on them):\n# 20,000 users · 5,000 books · 250,000 chapters (50/book)\n# 500,000 reviews · 1,500,000 review_votes · 5,000,000 reading_events',
            hint: 'One make_password() call, reused. Generate unique (user, book) and (review, user) pairs by random.sample over an index range and divmod — never retry-on-conflict. For events, write a generator and flush lists of 50k to bulk_create(batch_size=10_000). random.betavariate(1, 5) skews toward 0 → multiply by 365 days ago for recency skew.',
            solution:
              "# library/management/commands/seed.py\nimport random\nimport time\nfrom datetime import timedelta\n\nfrom django.contrib.auth import get_user_model\nfrom django.contrib.auth.hashers import make_password\nfrom django.core.management.base import BaseCommand\nfrom django.db.models import Count\nfrom django.utils import timezone\nfrom rest_framework.authtoken.models import Token\n\nfrom library.models import Book, Chapter, ReadingEvent, Review, ReviewVote\n\nWORDS = ('nur sahih riyad fath kitab bulugh minhaj tafsir umdat zad '\n         'adab bidaya majmu sharh muwatta').split()\nCATEGORIES = ['quran', 'hadith', 'fiqh', 'seerah', 'aqeedah']\nLANGS = ['ar', 'en', 'bn']\nBATCH = 10_000\n\n\nclass Command(BaseCommand):\n    help = 'Seed canonical Maktabah volumes'\n\n    def timed(self, label, fn):\n        t0 = time.monotonic()\n        n = fn()\n        self.stdout.write(f'{label}: {n:,} rows in {time.monotonic() - t0:.1f}s')\n\n    def handle(self, *args, **opts):\n        random.seed(42)  # reproducible\n        self.now = timezone.now()\n        self.timed('users', self.seed_users)\n        self.timed('books', self.seed_books)\n        self.timed('chapters', self.seed_chapters)\n        self.timed('reviews', self.seed_reviews)\n        self.timed('votes', self.seed_votes)\n        self.timed('events', self.seed_events)\n\n    def seed_users(self):\n        User = get_user_model()\n        pw = make_password('seedpass')  # hash ONCE — 20k hashes would take ~30 min\n        User.objects.bulk_create(\n            [User(username=f'reader_{i}', email=f'reader_{i}@example.com',\n                  password=pw) for i in range(20_000)],\n            batch_size=BATCH)\n        self.user_ids = list(User.objects.values_list('id', flat=True))\n        Token.objects.bulk_create(\n            [Token(user_id=u, key=Token.generate_key()) for u in self.user_ids],\n            batch_size=BATCH)\n        return len(self.user_ids)\n\n    def seed_books(self):\n        def title():\n            return ' '.join(random.sample(WORDS, 3)).title()\n        Book.objects.bulk_create(\n            [Book(title=title(), slug=f'book-{i}',\n                  author_name=f'{random.choice(WORDS).title()} '\n                              f'{random.choice(WORDS).title()}',\n                  category=random.choice(CATEGORIES),\n                  language=random.choice(LANGS),\n                  metadata={'pages': random.randint(80, 900)})\n             for i in range(5_000)],\n            batch_size=BATCH)\n        self.book_ids = list(Book.objects.values_list('id', flat=True))\n        return len(self.book_ids)\n\n    def seed_chapters(self):\n        objs = []\n        for b in self.book_ids:\n            objs.extend(Chapter(book_id=b, number=n,\n                                title=f'Chapter {n}',\n                                body='lorem ' * random.randint(200, 800))\n                        for n in range(1, 51))  # 5k × 50 = 250k\n        Chapter.objects.bulk_create(objs, batch_size=BATCH)\n        self.chapter_ids = list(Chapter.objects.values_list('id', flat=True))\n        return len(self.chapter_ids)\n\n    def seed_reviews(self):\n        # UNIQUE(user_id, book_id): sample 500k distinct pair-indexes, no retries\n        n_books = len(self.book_ids)\n        pairs = random.sample(range(len(self.user_ids) * n_books), 500_000)\n        Review.objects.bulk_create(\n            [Review(user_id=self.user_ids[p // n_books],\n                    book_id=self.book_ids[p % n_books],\n                    rating=random.randint(1, 5),\n                    body='review ' * random.randint(5, 60),\n                    created_at=self.now - timedelta(\n                        days=365 * random.betavariate(1, 5)))\n             for p in pairs],\n            batch_size=BATCH)\n        self.review_ids = list(Review.objects.values_list('id', flat=True))\n        return len(self.review_ids)\n\n    def seed_votes(self):\n        n_users = len(self.user_ids)\n        pairs = random.sample(range(len(self.review_ids) * n_users), 1_500_000)\n        buf = []\n        for p in pairs:\n            buf.append(ReviewVote(review_id=self.review_ids[p // n_users],\n                                  user_id=self.user_ids[p % n_users]))\n            if len(buf) >= 50_000:\n                ReviewVote.objects.bulk_create(buf, batch_size=BATCH)\n                buf = []\n        ReviewVote.objects.bulk_create(buf, batch_size=BATCH)\n        # backfill the denormalized counter in ONE statement, not 500k saves\n        from django.db import connection\n        with connection.cursor() as cur:\n            cur.execute(\n                'UPDATE reviews r SET vote_count = v.c FROM ('\n                '  SELECT review_id, count(*) AS c FROM review_votes'\n                '  GROUP BY review_id) v WHERE v.review_id = r.id')\n        return 1_500_000\n\n    def seed_events(self):\n        # Skew: 20% of users produce 80% of events; recent dates dense.\n        heavy = self.user_ids[:4_000]\n        rest = self.user_ids[4_000:]\n        buf = []\n        for i in range(5_000_000):\n            uid = random.choice(heavy) if i % 5 else random.choice(rest)\n            buf.append(ReadingEvent(\n                user_id=uid,\n                chapter_id=random.choice(self.chapter_ids),\n                occurred_at=self.now - timedelta(\n                    days=365 * random.betavariate(1, 6),\n                    seconds=random.randint(0, 86_400)),\n                seconds_read=random.randint(30, 900)))\n            if len(buf) >= 50_000:\n                ReadingEvent.objects.bulk_create(buf, batch_size=BATCH)\n                buf = []\n        ReadingEvent.objects.bulk_create(buf, batch_size=BATCH)\n        return 5_000_000",
            explanation:
              'Everything expensive is batched or done once: one password hash reused 20k times, bulk_create in 10k batches (500 round trips for 5M events instead of 5M), unique pairs generated by sampling an index range so the UNIQUE constraints never fire, and vote_count backfilled in a single UPDATE...FROM instead of 500k saves. The skew is the subtle part — i % 5 routes 4 of every 5 events to the 20% heavy cohort, and betavariate(1, 6) piles occurred_at into recent months. A senior interviewer would probe: why does bulk_create skip signals and what breaks if you rely on them (nothing here — seeds only); when do you reach for COPY instead (roughly 10× this volume); and why random.seed(42) matters (everyone on the team gets the same EXPLAIN output in milestone 03).',
          },
          {
            prompt:
              'Implement GET /api/books/ the obvious way: a read-only ViewSet with category/language filters, sort=rating|recent, page-number pagination (20/page), and avg_rating + review_count computed in the serializer. Yes, in the serializer — leave the trap in.',
            hint: 'A SerializerMethodField calling obj.reviews.aggregate(...) is the "obvious" implementation. For sort=rating you will need an annotate for ordering only — that is fine; keep the serializer fields as method fields anyway.',
            solution:
              "# library/serializers.py\nfrom django.db.models import Avg\nfrom rest_framework import serializers\n\nfrom library.models import Book\n\n\nclass BookListSerializer(serializers.ModelSerializer):\n    avg_rating = serializers.SerializerMethodField()\n    review_count = serializers.SerializerMethodField()\n\n    class Meta:\n        model = Book\n        fields = ['id', 'title', 'slug', 'author_name', 'category',\n                  'language', 'avg_rating', 'review_count']\n\n    def get_avg_rating(self, obj):\n        # one query PER BOOK on every page render — the trap, left in on purpose\n        avg = obj.reviews.aggregate(a=Avg('rating'))['a']\n        return round(avg, 1) if avg is not None else None\n\n    def get_review_count(self, obj):\n        return obj.reviews.count()  # and another one\n\n\n# library/views.py\nfrom django.db.models import Avg\nfrom rest_framework import viewsets\nfrom rest_framework.pagination import PageNumberPagination\n\nfrom library.models import Book\nfrom library.serializers import BookListSerializer\n\n\nclass StandardPagination(PageNumberPagination):\n    page_size = 20\n\n\nclass BookViewSet(viewsets.ReadOnlyModelViewSet):\n    serializer_class = BookListSerializer\n    pagination_class = StandardPagination\n\n    def get_queryset(self):\n        qs = Book.objects.all()\n        category = self.request.query_params.get('category')\n        language = self.request.query_params.get('language')\n        if category:\n            qs = qs.filter(category=category)\n        if language:\n            qs = qs.filter(language=language)\n        sort = self.request.query_params.get('sort', 'recent')\n        if sort == 'rating':\n            # annotate for ordering only — the serializer still re-computes\n            # the same aggregate per row. Double work. We know. Milestone 04.\n            qs = qs.annotate(_avg=Avg('reviews__rating')).order_by(\n                '-_avg', '-id')\n        else:\n            qs = qs.order_by('-created_at', '-id')\n        return qs\n\n\n# library/urls.py\nfrom rest_framework.routers import DefaultRouter\n\nfrom library.views import BookViewSet\n\nrouter = DefaultRouter()\nrouter.register('books', BookViewSet, basename='book')\nurlpatterns = router.urls",
            explanation:
              'Correct output, terrible query profile: 1 count query for pagination + 1 page query + 2 queries per book (avg + count) = 43 queries for a 20-item page. This is the exact shape milestone 03 will catch with a query counter and 04 will collapse into one annotated query. Note the deliberate double aggregate on sort=rating — an annotate for ordering while the serializer re-aggregates per row is a pattern you will find in real codebases constantly. Interviewer probe: why order_by a tiebreaker (-id)? Because page-number pagination over a non-unique sort key produces duplicate/missing rows across pages.',
          },
          {
            prompt:
              'Implement GET /api/books/{id}/ — book detail with the full chapter list (id, number, title) and, when the caller is authenticated, progress_pct = distinct chapters they have reading_events for ÷ total chapters × 100. Obvious version: method fields firing their own queries.',
            hint: 'A detail serializer with a chapters SerializerMethodField and a progress method field that counts distinct chapter_ids from ReadingEvent for this user + book. request comes in via self.context.',
            solution:
              "# library/serializers.py (add)\nfrom library.models import Chapter, ReadingEvent\n\n\nclass ChapterStubSerializer(serializers.ModelSerializer):\n    class Meta:\n        model = Chapter\n        fields = ['id', 'number', 'title']\n\n\nclass BookDetailSerializer(BookListSerializer):\n    chapters = serializers.SerializerMethodField()\n    progress_pct = serializers.SerializerMethodField()\n\n    class Meta(BookListSerializer.Meta):\n        fields = BookListSerializer.Meta.fields + ['chapters', 'progress_pct']\n\n    def get_chapters(self, obj):\n        qs = obj.chapters.order_by('number')  # query 1\n        return ChapterStubSerializer(qs, many=True).data\n\n    def get_progress_pct(self, obj):\n        request = self.context.get('request')\n        if not request or not request.user.is_authenticated:\n            return None\n        total = obj.chapters.count()  # query 2\n        if total == 0:\n            return 0.0\n        read = (ReadingEvent.objects  # query 3 — scans events by user\n                .filter(user=request.user, chapter__book=obj)\n                .values('chapter_id').distinct().count())\n        return round(100.0 * read / total, 1)\n\n\n# library/views.py — switch serializer per action\nclass BookViewSet(viewsets.ReadOnlyModelViewSet):\n    ...\n    def get_serializer_class(self):\n        if self.action == 'retrieve':\n            return BookDetailSerializer\n        return BookListSerializer",
            explanation:
              'The detail page inherits the list serializer’s per-row aggregates and adds three more queries, including a DISTINCT count over reading_events joined through chapters — with 5M events and no index beyond the PK, that filter walks a lot of heap. This endpoint is the one that will look fine today and fall over at milestone 05’s traffic bump. Probe question a reviewer should ask: is "has any reading_event for the chapter" really "read the chapter"? Product says yes for now — write that assumption down, it becomes a real discussion in milestone 06.',
          },
          {
            prompt:
              'Implement GET /api/books/{id}/reviews/?sort=top|recent as an action on the BookViewSet: paginated reviews with author_username and a has_voted flag computed per row for the authenticated caller. Leave the per-row EXISTS in.',
            hint: '@action(detail=True) with self.paginate_queryset. has_voted is a SerializerMethodField doing obj.votes.filter(user=...).exists() — one query per review row. author_username = obj.user.username is a lazy FK load: another per-row query.',
            solution:
              "# library/serializers.py (add)\nfrom library.models import Review\n\n\nclass ReviewSerializer(serializers.ModelSerializer):\n    author_username = serializers.SerializerMethodField()\n    has_voted = serializers.SerializerMethodField()\n\n    class Meta:\n        model = Review\n        fields = ['id', 'rating', 'body', 'vote_count',\n                  'author_username', 'has_voted', 'created_at']\n\n    def get_author_username(self, obj):\n        return obj.user.username  # lazy FK load — one query per row\n\n    def get_has_voted(self, obj):\n        request = self.context.get('request')\n        if not request or not request.user.is_authenticated:\n            return False\n        return obj.votes.filter(user=request.user).exists()  # per row again\n\n\n# library/views.py (add to BookViewSet)\nfrom rest_framework.decorators import action\nfrom rest_framework.response import Response\n\n\nclass BookViewSet(viewsets.ReadOnlyModelViewSet):\n    ...\n    @action(detail=True, methods=['get'])\n    def reviews(self, request, pk=None):\n        qs = Review.objects.filter(book_id=pk)\n        if request.query_params.get('sort') == 'top':\n            qs = qs.order_by('-vote_count', '-id')\n        else:\n            qs = qs.order_by('-created_at', '-id')\n        page = self.paginate_queryset(qs)\n        ser = ReviewSerializer(page, many=True,\n                               context={'request': request})\n        return self.get_paginated_response(ser.data)",
            explanation:
              'Two independent N+1s per page: the lazy obj.user FK load and the per-row EXISTS against review_votes — 20 rows means ~42 queries, all correct, all slow. Note what is already right, though: vote_count is read from the denormalized column we seeded, not aggregated live — that denormalization was a schema decision from milestone 01 and it is why sort=top is a plain ORDER BY. Interviewer probe: what is the single-query shape for has_voted? (An EXISTS subquery or a values_list of the caller’s voted review IDs for the page — but that is milestone 04’s ticket, not yours.)',
          },
          {
            prompt:
              'Implement the write side and the streak: POST /api/reviews/, POST/DELETE /api/reviews/{id}/vote/ (keeping vote_count in sync), POST /api/reading-events/, and GET /api/me/streak/ computed naively in Python from the caller’s event dates. Token auth on all of them.',
            setup:
              "# settings.py additions\nINSTALLED_APPS += ['rest_framework.authtoken']\nREST_FRAMEWORK = {\n    'DEFAULT_AUTHENTICATION_CLASSES': [\n        'rest_framework.authentication.TokenAuthentication',\n    ],\n}\n# curl as a seeded user:\n# curl -H 'Authorization: Token <key>' -d '{\"chapter_id\": 9, \"seconds_read\": 300}' \\\n#   -H 'Content-Type: application/json' http://localhost:8000/api/reading-events/",
            hint: 'Vote/unvote: create-or-409 on the UNIQUE(review_id, user_id) constraint, then F()-update vote_count. Streak: pull the user’s distinct event dates ordered descending and walk them in Python — yes, that loads every date the user has ever read on. Leave it.',
            solution:
              "# library/views.py (add)\nfrom datetime import timedelta\n\nfrom django.db import IntegrityError\nfrom django.db.models import F\nfrom django.utils import timezone\nfrom rest_framework import generics, permissions, status\nfrom rest_framework.response import Response\nfrom rest_framework.views import APIView\n\nfrom library.models import ReadingEvent, Review, ReviewVote\nfrom library.serializers import ReviewCreateSerializer\n\n\nclass ReviewCreateView(generics.CreateAPIView):\n    serializer_class = ReviewCreateSerializer  # fields: book, rating, body\n    permission_classes = [permissions.IsAuthenticated]\n\n    def perform_create(self, serializer):\n        serializer.save(user=self.request.user)\n\n\nclass ReviewVoteView(APIView):\n    permission_classes = [permissions.IsAuthenticated]\n\n    def post(self, request, pk):\n        try:\n            ReviewVote.objects.create(review_id=pk, user=request.user)\n        except IntegrityError:\n            return Response({'detail': 'already voted'},\n                            status=status.HTTP_409_CONFLICT)\n        Review.objects.filter(pk=pk).update(vote_count=F('vote_count') + 1)\n        return Response(status=status.HTTP_201_CREATED)\n\n    def delete(self, request, pk):\n        deleted, _ = ReviewVote.objects.filter(\n            review_id=pk, user=request.user).delete()\n        if deleted:\n            Review.objects.filter(pk=pk).update(\n                vote_count=F('vote_count') - 1)\n        return Response(status=status.HTTP_204_NO_CONTENT)\n\n\nclass ReadingEventCreateView(APIView):\n    permission_classes = [permissions.IsAuthenticated]\n\n    def post(self, request):\n        # NOTE: the client retries on flaky networks. This endpoint is NOT\n        # idempotent yet — duplicate events inflate streaks and leaderboards.\n        # Known gap, ticketed for a later milestone. Do not fix here.\n        ReadingEvent.objects.create(\n            user=request.user,\n            chapter_id=request.data['chapter_id'],\n            seconds_read=int(request.data['seconds_read']),\n            occurred_at=timezone.now())\n        return Response(status=status.HTTP_201_CREATED)\n\n\nclass MeStreakView(APIView):\n    permission_classes = [permissions.IsAuthenticated]\n\n    def get(self, request):\n        # naive: load EVERY distinct date this user ever read on, walk in Python\n        dates = list(\n            ReadingEvent.objects.filter(user=request.user)\n            .dates('occurred_at', 'day', order='DESC'))\n        today = timezone.now().date()\n        current = longest = run = 0\n        prev = None\n        for d in dates:\n            run = run + 1 if prev and (prev - d).days == 1 else 1\n            longest = max(longest, run)\n            if current == 0 and (today - d).days <= 1:\n                current = run  # streak alive if read today or yesterday\n            elif prev and (prev - d).days != 1:\n                pass\n            prev = d\n        # current streak = length of the run that touches today/yesterday\n        current = 0\n        if dates and (today - dates[0]).days <= 1:\n            current = 1\n            for a, b in zip(dates, dates[1:]):\n                if (a - b).days == 1:\n                    current += 1\n                else:\n                    break\n        return Response({'current_streak_days': current,\n                         'longest_streak_days': longest})",
            explanation:
              'The vote endpoints lean on the database, not the app: UNIQUE(review_id, user_id) makes double-voting impossible regardless of race timing, and F() makes the counter update atomic — two lessons from the transactions material applied for real. The two flagged gaps are deliberate story hooks: POST /reading-events/ is not idempotent (the spec says the client retries — this becomes a bug report in a later milestone), and the streak walk loads every date a heavy user has ever read on. Interviewer probes: why F() instead of read-modify-write (lost updates under concurrency); what races remain between the create and the counter update (a crash between them drifts vote_count — acceptable for now, note it).',
          },
          {
            prompt:
              'Implement GET /api/me/progress/ and GET /api/leaderboard/?period=week|month naively: progress as a Python loop over the caller’s books, leaderboard as a live aggregate over reading_events with a per-row username lookup. No caching, no indexes — this is the endpoint milestone 03 measures first.',
            hint: 'Leaderboard: filter by occurred_at ≥ now − 7/30 days, values(’user_id’), annotate Sum(’seconds_read’), order, slice top 20 — then fetch each username individually. It will seq-scan 5M rows. That is the point.',
            solution:
              "# library/views.py (add)\nfrom django.contrib.auth import get_user_model\nfrom django.db.models import Sum\n\nfrom library.models import Book\n\n\nclass MeProgressView(APIView):\n    permission_classes = [permissions.IsAuthenticated]\n\n    def get(self, request):\n        book_ids = (ReadingEvent.objects.filter(user=request.user)\n                    .values_list('chapter__book_id', flat=True).distinct())\n        out = []\n        for book in Book.objects.filter(id__in=list(book_ids)):  # loop of queries\n            total = book.chapters.count()\n            read = (ReadingEvent.objects\n                    .filter(user=request.user, chapter__book=book)\n                    .values('chapter_id').distinct().count())\n            out.append({'book_id': book.id,\n                        'progress_pct': round(100.0 * read / total, 1)})\n        return Response(out)\n\n\nclass LeaderboardView(APIView):\n    authentication_classes = []  # public\n\n    def get(self, request):\n        days = 30 if request.query_params.get('period') == 'month' else 7\n        since = timezone.now() - timedelta(days=days)\n        rows = (ReadingEvent.objects\n                .filter(occurred_at__gte=since)      # seq scan over 5M rows\n                .values('user_id')\n                .annotate(total_seconds=Sum('seconds_read'))\n                .order_by('-total_seconds')[:20])\n        User = get_user_model()\n        out = []\n        for row in rows:  # +20 username lookups, one per row\n            out.append({\n                'username': User.objects.get(pk=row['user_id']).username,\n                'total_seconds': row['total_seconds'],\n            })\n        return Response(out)\n\n\n# config/urls.py — full wiring\nfrom django.urls import include, path\n\nfrom library import views\n\nurlpatterns = [\n    path('api/', include('library.urls')),  # books router + /books/{id}/reviews/\n    path('api/reviews/', views.ReviewCreateView.as_view()),\n    path('api/reviews/<int:pk>/vote/', views.ReviewVoteView.as_view()),\n    path('api/reading-events/', views.ReadingEventCreateView.as_view()),\n    path('api/me/progress/', views.MeProgressView.as_view()),\n    path('api/me/streak/', views.MeStreakView.as_view()),\n    path('api/leaderboard/', views.LeaderboardView.as_view()),\n]",
            explanation:
              'The leaderboard is the milestone’s crown jewel of intentional badness: a live GROUP BY over a 5M-row table with no supporting index (a full sequential scan plus a hash aggregate — run EXPLAIN and look), followed by 20 individual user lookups. On seeded data expect hundreds of milliseconds to seconds — miles past the eventual <100ms budget. Because of the seed skew, the same 20 heavy readers dominate every period, which is exactly what makes this endpoint such a perfect caching candidate later. Progress is a query-per-book loop for a heavy reader with 40 books: ~81 queries. Write both numbers down; milestone 03 asks you to predict them before measuring.',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Never trust performance conclusions from a toy database — the planner, the sorts, and the N+1s all behave differently at 5M rows than at 50. Seed to production shape before measuring anything.',
          'bulk_create with batch_size turns hours of per-row INSERTs into minutes: 5M events in ~500 round trips instead of 5M. Hash passwords once, generate unique pairs by sampling, backfill counters in one UPDATE.',
          'Seed skewed data, not uniform: 80% of events from 20% of users and recency-weighted dates, because index selectivity, partition sizing, and cache decisions in later milestones all depend on realistic distribution.',
          'The naive implementations are correct and complete — serializer-level aggregates, per-row EXISTS, live 5M-row leaderboard aggregates. Shipping them unoptimized is the setup for measuring (03) and fixing (04) with evidence instead of intuition.',
          'Some rigor is non-negotiable even in a naive build: DB-level UNIQUE constraints for votes, F() for atomic counters, deterministic sort tiebreakers for stable pagination.',
          'Known debts written down, not fixed: POST /reading-events/ is not idempotent despite client retries, and page-number pagination pays a growing COUNT + OFFSET tax — both are future tickets on purpose.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'In review, a teammate simplifies your seed command: reading_events now picks user_id uniformly at random and occurred_at uniformly over the past year. "Same row count, simpler code." Why do you push back?',
            options: [
              'Uniform random is slower to generate than skewed data',
              'Row count is what matters for benchmarks; distribution is cosmetic',
              'Later decisions — index selectivity, partition sizing, what to cache — depend on distribution, not just volume; uniform data will make the wrong option look right in milestones 04 and 08',
            ],
            answer: 2,
            explanation:
              'A leaderboard over uniform data has no stable top-20, so caching looks useless; a hot-user skew makes it the obvious cache candidate. Partial indexes and partition strategies similarly hinge on where the data actually piles up. Same row count, opposite conclusions — which is why the skew is in the acceptance criteria, not a nice-to-have.',
          },
          {
            question:
              'Your first seed attempt looped ReadingEvent.objects.create() and you killed it after 40 minutes at 8% done. Rank the loading options and explain the gap.',
            options: [
              'ORM loop ≈ bulk_create ≈ COPY — Postgres does the same INSERT work either way',
              'COPY > bulk_create > ORM loop: the loop pays a round trip and commit per row; bulk_create collapses 10k rows into one INSERT statement; COPY streams rows past the SQL layer entirely',
              'bulk_create > COPY, because COPY cannot run inside a transaction',
            ],
            answer: 1,
            explanation:
              'The cost hierarchy is round trips, then per-statement parsing, then raw write throughput. Per-row create pays all three maximally; bulk_create eliminates almost all round trips and parsing; COPY also skips per-statement SQL processing and is the tool for 100M+ loads. (COPY runs inside transactions fine.) The 5M-row table goes from hours to a couple of minutes just by switching the middle rung.',
          },
          {
            question:
              'The ticket mandates plain PageNumberPagination "deliberately". The tech lead asks in design review: what will this cost us at scale, precisely?',
            options: [
              'Every page render runs a COUNT(*) over the filtered set, and OFFSET must generate and discard all skipped rows — so page 500 of reviews scans ~10,000 rows to return 20, and rows shifting under a writer causes duplicates or gaps across pages',
              'Nothing measurable — pagination cost is constant per page regardless of depth',
              'It only affects write throughput, since each page request takes a lock on the counted rows',
            ],
            answer: 0,
            explanation:
              'OFFSET is a scan-and-discard operation: depth is linear cost. Add the COUNT(*) for the count field and deep pages get expensive twice. Keyset (cursor) pagination fixes both by seeking directly to the last-seen sort key — but it forbids "jump to page N" and needs the deterministic tiebreaker we already added. We ship page-number now because it is what DRF gives for free and we want to measure the real cost before paying the migration.',
          },
          {
            question:
              'You know the reviews endpoint fires ~42 queries per page. The PM still says ship it without select_related. What is the actual engineering argument for shipping the N+1?',
            options: [
              'select_related does not work on reverse relations, so the fix is impossible anyway',
              'The next two milestones are about finding and fixing slow paths with instruments (query counters, pg_stat_statements, EXPLAIN); pre-fixing from intuition destroys the baseline, and unverified intuition is exactly the habit the process is designed to replace',
              'N+1 queries are acceptable in production as long as each individual query is fast',
            ],
            answer: 1,
            explanation:
              'This is a training-wheels-off exercise in measurement-driven work: guess where the bodies are, then check the guesses against instruments. Teams that optimize by intuition fix the wrong things and cannot prove the right things got better. (Option A is also just wrong — select_related handles the FK, and the EXISTS needs a subquery annotation — and option C is how death-by-a-thousand-fast-queries ships.)',
          },
          {
            question:
              'The seed finished but vote_count is 0 on every review, even though review_votes has 1.5M rows. A teammate proposes: loop reviews, count votes, save() each. What is wrong, and what is right?',
            options: [
              'Nothing wrong — 500k saves is fine for a one-off script',
              'The loop is 500k UPDATE round trips plus 500k COUNT queries (~an hour); one UPDATE ... FROM (SELECT review_id, count(*) ... GROUP BY review_id) sets every counter in a single statement in seconds',
              'vote_count cannot be backfilled at all; it must be maintained by a trigger from the start',
            ],
            answer: 1,
            explanation:
              'Same lesson as the seed itself, at the SQL level: set-based operations beat row-at-a-time loops by orders of magnitude. One UPDATE...FROM with a grouped subquery is a single scan of review_votes and a single pass over reviews. The trigger idea is a real design option, but it is not required for a backfill and the running counter is already maintained by the vote endpoints with F() updates.',
          },
          {
            question:
              'POST /api/reading-events/ may be retried by the client on flaky mobile networks, and your implementation just creates a row per request. During review someone flags it. What ships, and why?',
            options: [
              'Block the merge — duplicate rows corrupt data and must never ship',
              'Silently drop events that look like recent duplicates using a Python-side check before insert',
              'Ship it with the gap documented and ticketed: duplicates inflate streaks and leaderboards but nothing breaks, and proper idempotency (client-supplied keys, DB-enforced) deserves its own milestone rather than an ad-hoc window check',
            ],
            answer: 2,
            explanation:
              'A Python-side "recent duplicate" check is a race condition wearing a fix costume — two retries arriving together both pass the check. Real idempotency needs a client-generated key with a UNIQUE constraint, which touches the schema, the mobile client, and the API contract: a milestone, not a review comment. Shipping a known, documented, bounded-impact gap beats shipping a wrong fix — the skill being practiced is writing the debt down where the team can see it.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
