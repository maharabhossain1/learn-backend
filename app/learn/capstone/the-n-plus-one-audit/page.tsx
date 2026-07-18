import type { Metadata } from 'next';
import Link from 'next/link';

import { CodeBlock } from '@/components/features/learn/code-block';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Capstone 03 — The N+1 Audit',
  description:
    'Beta testers report 3-second page loads. A staging trace shows 41 queries for 20 books. Audit every Maktabah endpoint, get each one under the new 5-query budget, and lock it in with assertNumQueries.',
};

export default function TheNPlusOneAuditPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 03"
        title="The N+1 Audit"
        intro="Bad week. Three beta testers independently reported that the book page takes about 3 seconds to load, and one of them posted a screen recording in the feedback channel. I asked the on-call to pull a trace from staging: GET /api/books/ runs 41 SQL queries to return 20 results, and GET /api/books/{id}/reviews/ runs 2 additional queries per review on the page. Nothing is down, nothing is erroring — the app is just quietly asking the database the same question in a loop, hundreds of times per request. Postgres answers each one in a millisecond; the round-trips add up to seconds. This milestone you audit every endpoint, fix the query patterns, and — this is the part I care about most — make it impossible to regress."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>User story:</strong> as a reader on a mid-range phone in Dhaka, I open a book page
          and it renders in well under a second, because the API behind it does a constant, small
          amount of database work regardless of how many reviews, chapters, or votes exist.
        </p>
        <p>
          <strong>New engineering standard, effective this sprint and enforced in CI:</strong> every
          endpoint runs <strong>at most 5 SQL queries</strong>, no matter the page size. Not &quot;5
          per item&quot; — 5 per request. This is the first of the performance budgets we&apos;ll
          live under from here on.
        </p>
        <p>
          <strong>Acceptance criteria:</strong>
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <code>django-debug-toolbar</code> installed in dev (or <code>connection.queries</code> /
            django-silk if you prefer) and a <strong>before/after query-count table</strong> for
            every endpoint in the PR description.
          </li>
          <li>
            Every endpoint in the API contract at or under the 5-query budget at seed volume (20k
            users, 5k books, 250k chapters, 500k reviews, 1.5M votes, 5M reading_events).
          </li>
          <li>
            An <code>assertNumQueries</code> test per endpoint, committed as the permanent
            regression guard — this is what CI enforces, not a promise in a wiki page.
          </li>
          <li>
            <code>GET /api/books/&#123;id&#125;/reviews/</code> converted from page-number to{' '}
            <strong>keyset (cursor) pagination</strong> — popular books already have thousands of
            reviews and deep OFFSET pages are visibly slowing down.
          </li>
        </ul>
        <p>
          <strong>Constraints:</strong> fix the query <em>patterns</em> only. Do not add indexes yet
          — I know some of you are itching to. If an endpoint still misses its latency target after
          the query count is right, note it and move on; that&apos;s next milestone&apos;s ticket,
          and I want the measurements from this one clean.
        </p>
      </ConceptBlock>

      <ConceptBlock title="First: learn to see the queries">
        <p>
          You cannot audit what you cannot see, and the ORM&apos;s whole job is to hide SQL from
          you. Three ways to make it visible, in order of day-to-day usefulness. First,{' '}
          <strong>django-debug-toolbar</strong>: the SQL panel shows every query a request ran, its
          time, its traceback (which line of your code triggered it), and — the killer feature —
          flags <em>similar</em> and <em>duplicate</em> queries. An N+1 shows up as &quot;40 similar
          queries&quot; in bright colour. Second, <code>connection.queries</code> in the shell, for
          when you want to interrogate a single queryset. Third,{' '}
          <strong>log all SQL in dev settings</strong>, for endpoints that are awkward to hit
          through a browser:
        </p>
        <CodeBlock
          code={`# settings/dev.py — django-debug-toolbar
INSTALLED_APPS += ['debug_toolbar']
MIDDLEWARE.insert(0, 'debug_toolbar.middleware.DebugToolbarMiddleware')
INTERNAL_IPS = ['127.0.0.1']
# docker: the request comes from the compose network, not 127.0.0.1 —
DEBUG_TOOLBAR_CONFIG = {'SHOW_TOOLBAR_CALLBACK': lambda request: True}

# Option 2 — the shell (docker compose exec web python manage.py shell)
from django.db import connection, reset_queries
reset_queries()
list(Book.objects.all()[:20])          # force evaluation
len(connection.queries)                 # -> how many queries that really was
for q in connection.queries: print(q['sql'][:120])

# Option 3 — log every statement in dev
LOGGING = {
    'version': 1,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'loggers': {
        'django.db.backends': {'handlers': ['console'], 'level': 'DEBUG'},
    },
}`}
          language="python"
          className="mt-3"
        />
        <p>
          One trap: <code>connection.queries</code> only records when <code>DEBUG=True</code>, and
          the toolbar only counts queries made during the request — a queryset evaluated lazily in
          the template still shows up, but one cached from a previous request won&apos;t. Trust the
          toolbar&apos;s per-request count; that&apos;s the number the budget applies to.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The audit method: read the serializer top-down">
        <p>
          You already learned the disease and the cures in{' '}
          <Link href="/learn/databases/orm-patterns" className="text-primary underline">
            ORM Patterns
          </Link>{' '}
          — <code>select_related</code> for FKs, <code>prefetch_related</code> for reverse
          relations, <code>annotate</code> to push computation into SQL. This page is the applied
          hunt, not the theory. The method: open each serializer and read it{' '}
          <strong>top-down, field by field</strong>, asking one question per field —{' '}
          <em>&quot;when this runs for row 15 of 20, does it touch the database?&quot;</em> The
          suspects, in the order you&apos;ll find them in our codebase:
        </p>
        <p>
          <strong>Every FK access is a suspect.</strong> <code>review.user.username</code> inside a
          serializer is one query per review unless the queryset did{' '}
          <code>select_related(&apos;user&apos;)</code>. <strong>Every</strong> <code>.all()</code>{' '}
          <strong>or</strong> <code>.filter()</code> <strong>inside a loop or a</strong>{' '}
          <code>SerializerMethodField</code> <strong>is a suspect</strong> —{' '}
          <code>obj.reviews.all()</code> looks like an attribute read but it&apos;s a fresh query
          per object. <strong>Every model</strong> <code>@property</code>{' '}
          <strong>is a suspect</strong>, because it hides queries behind what looks like a plain
          attribute, and the serializer author who lists it in <code>fields</code> has no idea. The
          41-query trace on <code>/api/books/</code> decomposes exactly this way: 1 query for the
          page of books, then 2 hidden queries per book × 20 books = 41. The fix is never &quot;make
          the loop faster&quot; — it&apos;s restructuring the <em>one</em> initial query so the loop
          never needs the database at all.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The aggregate trap — and the flag trap">
        <p>
          Two of our bugs are a nastier subspecies of N+1 that <code>prefetch_related</code> alone
          won&apos;t fix. First, the <strong>aggregate trap</strong>: <code>avg_rating</code> is
          currently computed per-book in the serializer —{' '}
          <code>obj.reviews.aggregate(Avg(&apos;rating&apos;))</code>. Prefetching all reviews would
          &quot;fix&quot; the query count by loading 100 review rows per book into Python to average
          100 numbers — for 20 books that&apos;s 2,000 rows shipped over the wire to produce 20
          floats. The correct move is{' '}
          <code>annotate(avg_rating=Avg(&apos;reviews__rating&apos;))</code> on the queryset:
          Postgres computes the aggregate in the same query that fetches the books, and the
          serializer reads <code>obj.avg_rating</code> as a plain attribute. One query, 20 rows,
          zero review bodies transferred.
        </p>
        <p>
          Second, the <strong>flag trap</strong>: <code>has_voted</code> on the reviews endpoint —
          &quot;did the calling user vote on this review?&quot; The naive version queries{' '}
          <code>review_votes</code> once per review. Prefetching <em>all</em> votes per review is
          worse than it sounds: popular reviews have thousands of votes (1.5M votes across 500k
          reviews, heavily skewed), and you&apos;d load them all to answer a yes/no about one user.
          The right shape is an <code>Exists()</code> annotation with <code>OuterRef</code>: a
          correlated subquery that Postgres answers per row inside the single main query, returning
          a boolean column. You only ever wanted a boolean — ask for a boolean.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Why reviews move to cursor pagination">
        <p>
          The reviews endpoint has a second, independent problem: it uses DRF&apos;s{' '}
          <code>PageNumberPagination</code>, which is <code>LIMIT 20 OFFSET 20 × page</code> under
          the hood. You saw in{' '}
          <Link href="/learn/databases/query-performance" className="text-primary underline">
            Query Performance
          </Link>{' '}
          why OFFSET is a lie: Postgres fetches and discards every skipped row, so page 200 of a
          popular book&apos;s reviews reads 4,000 rows to return 20 — and page-number pagination
          also fires a <code>COUNT(*)</code> over all matching rows on every request just to render
          &quot;page X of Y&quot;. DRF&apos;s <code>CursorPagination</code> is keyset pagination
          packaged: the cursor encodes the last-seen ordering value, and the next page is{' '}
          <code>WHERE created_at &lt; $cursor ORDER BY created_at DESC LIMIT 20</code> — the same
          cost for page 1 and page 500, and no COUNT query at all. The price: the ordering must be{' '}
          <strong>fixed per pagination class and effectively unique</strong> (we tiebreak on{' '}
          <code>-id</code>), and clients get next/previous links instead of numbered pages — which
          is what an infinite-scroll review list wanted anyway. Support for <code>?sort=top</code>{' '}
          means a second cursor class ordered by <code>(-vote_count, -id)</code>;{' '}
          <code>vote_count</code> alone has heavy ties, and a non-unique cursor ordering silently
          skips or repeats rows at page boundaries.
        </p>
      </ConceptBlock>

      <PracticeLab
        title="The work"
        intro="One exercise per endpoint, in ticket order. For each: reproduce the query count first (debug toolbar or connection.queries), then fix, then re-measure. Attempt each fix before opening the solution — the before/after table you're building for the PR is the actual deliverable. Reminder from the ticket: no indexes yet."
        exercises={[
          {
            prompt:
              'Fix GET /api/books/ — the 41-query list. Rewrite the queryset so the whole request (including pagination) runs in ≤ 2 queries, with avg_rating and review_count computed by Postgres, and stop fetching the metadata JSONB and other unused columns.',
            setup:
              "# library/views.py — current code (from milestone 02)\nclass BookViewSet(viewsets.ReadOnlyModelViewSet):\n    queryset = Book.objects.all()\n    serializer_class = BookListSerializer\n\n# library/serializers.py\nclass BookListSerializer(serializers.ModelSerializer):\n    avg_rating = serializers.SerializerMethodField()\n    review_count = serializers.SerializerMethodField()\n\n    class Meta:\n        model = Book\n        fields = ['id', 'title', 'slug', 'author_name', 'category',\n                  'language', 'avg_rating', 'review_count']\n\n    def get_avg_rating(self, obj):\n        return obj.reviews.aggregate(avg=Avg('rating'))['avg']\n\n    def get_review_count(self, obj):\n        return obj.reviews.count()\n\n# staging trace, GET /api/books/?page=1 (20 results):\n#   1  SELECT ... FROM books ORDER BY ... LIMIT 20\n#  20  SELECT AVG(rating) FROM reviews WHERE book_id = $1\n#  20  SELECT COUNT(*) FROM reviews WHERE book_id = $1\n# ----\n#  41 queries, ~2.9s total",
            hint: 'Both SerializerMethodFields disappear if the values arrive pre-computed on each Book instance. annotate() puts them there in the main query. Then .only() trims the SELECT list — body-less rows are much cheaper to ship.',
            solution:
              "# library/views.py\nfrom django.db.models import Avg, Count\n\nclass BookViewSet(viewsets.ReadOnlyModelViewSet):\n    serializer_class = BookListSerializer\n\n    def get_queryset(self):\n        qs = (\n            Book.objects\n            .only('id', 'title', 'slug', 'author_name', 'category', 'language')\n            .annotate(\n                avg_rating=Avg('reviews__rating'),\n                review_count=Count('reviews'),\n            )\n        )\n        category = self.request.query_params.get('category')\n        language = self.request.query_params.get('language')\n        if category:\n            qs = qs.filter(category=category)\n        if language:\n            qs = qs.filter(language=language)\n        sort = self.request.query_params.get('sort')\n        if sort == 'rating':\n            return qs.order_by('-avg_rating', '-id')\n        return qs.order_by('-created_at', '-id')\n\n# library/serializers.py — method fields become plain read-only fields\nclass BookListSerializer(serializers.ModelSerializer):\n    avg_rating = serializers.FloatField(read_only=True)\n    review_count = serializers.IntegerField(read_only=True)\n\n    class Meta:\n        model = Book\n        fields = ['id', 'title', 'slug', 'author_name', 'category',\n                  'language', 'avg_rating', 'review_count']\n\n# after — GET /api/books/?page=1:\n#   1  SELECT COUNT(*) FROM books ...            (page-number pagination)\n#   1  SELECT books.id, title, ..., AVG(reviews.rating), COUNT(reviews.id)\n#      FROM books LEFT JOIN reviews ON ... GROUP BY books.id\n#      ORDER BY ... LIMIT 20\n# ----\n#   2 queries",
            explanation:
              "annotate() moves both computations into the single LEFT JOIN ... GROUP BY query, and because the annotation lands on the instance as a plain attribute, the serializer's SerializerMethodFields become dumb FloatField/IntegerField declarations — no Python-side work at all. Combining Avg and Count on the same relation is safe here; the classic multi-annotation row-multiplication bug only bites when you annotate across two different reverse relations in one queryset (then you need distinct=True or subqueries — an interviewer will probe this). sort=rating now also works correctly for the first time: the old code couldn't sort by a value that only existed in Python. Still ~180ms at 5k books because there's no index supporting the join or the sort — that is deliberately next milestone's problem.",
          },
          {
            prompt:
              'Fix GET /api/books/{id}/ — book detail with chapter list and, for authenticated callers, progress %. The current version queries once per chapter for nothing, and computes progress by looping over reading_events in Python. Budget: ≤ 4 queries.',
            setup:
              "# current serializer fragment\nclass BookDetailSerializer(serializers.ModelSerializer):\n    chapters = ChapterListSerializer(many=True, read_only=True)\n    progress = serializers.SerializerMethodField()\n\n    def get_progress(self, obj):\n        user = self.context['request'].user\n        if not user.is_authenticated:\n            return None\n        read = set()\n        for ev in ReadingEvent.objects.filter(user=user):   # ALL events, ALL books\n            if ev.chapter.book_id == obj.id:                # +1 query per event!\n                read.add(ev.chapter_id)\n        return round(100 * len(read) / obj.chapters.count())\n\n# trace on a 300-chapter book for a heavy reader: 900+ queries, 4.1s",
            hint: 'Prefetch the chapters (trimmed to the columns the list needs — never ship 300 chapter bodies). For progress you need exactly two numbers: distinct chapters of THIS book the user has events for, and total chapters. Both are single COUNT queries — filter reading_events by chapter__book, not by iterating.',
            solution:
              "# library/views.py\nfrom django.db.models import Prefetch\n\nclass BookViewSet(viewsets.ReadOnlyModelViewSet):\n    def get_queryset(self):\n        if self.action == 'retrieve':\n            return Book.objects.prefetch_related(\n                Prefetch(\n                    'chapters',\n                    queryset=Chapter.objects\n                        .only('id', 'book_id', 'number', 'title')\n                        .order_by('number'),\n                )\n            )\n        ...  # list queryset from exercise 1\n\n# library/serializers.py\nclass BookDetailSerializer(serializers.ModelSerializer):\n    chapters = ChapterListSerializer(many=True, read_only=True)\n    progress = serializers.SerializerMethodField()\n\n    def get_progress(self, obj):\n        user = self.context['request'].user\n        if not user.is_authenticated:\n            return None\n        total = len(obj.chapters.all())   # served from the prefetch cache — 0 queries\n        if total == 0:\n            return 0\n        read = (\n            ReadingEvent.objects\n            .filter(user=user, chapter__book=obj)\n            .values('chapter_id')\n            .distinct()\n            .count()\n        )\n        return round(100 * read / total)\n\n# after — GET /api/books/42/ (authenticated):\n#   1  SELECT ... FROM books WHERE id = 42\n#   1  SELECT id, book_id, number, title FROM chapters\n#      WHERE book_id IN (42) ORDER BY number\n#   1  SELECT COUNT(*) FROM (SELECT DISTINCT chapter_id\n#      FROM reading_events JOIN chapters ... WHERE user_id = $1\n#      AND chapters.book_id = 42) sub\n# ----\n#   3 queries (2 for anonymous callers)",
            explanation:
              "Three separate fixes stacked. The Prefetch object with a trimmed .only() queryset means the chapter list arrives in one query without 300 body TEXT columns — body is by far the widest column in the schema and the detail page's chapter list never shows it. len(obj.chapters.all()) instead of obj.chapters.count() is deliberate: .all() on a prefetched relation reads the Python cache, while .count() would ignore the cache and fire a fresh query — a classic prefetch-defeating mistake. Progress collapses from 'load every event the user ever had, then one query per event for its chapter' into a single filtered DISTINCT count — you push the set logic into SQL. The COUNT DISTINCT over 5M reading_events is still not fast without an index; note the timing and keep moving.",
          },
          {
            prompt:
              'Fix GET /api/books/{id}/reviews/?sort=top|recent — the 2-queries-per-review endpoint. Requirements: author username without per-row queries, has_voted as an Exists() annotation (not a prefetch of votes), and CursorPagination for both sort orders. Budget: ≤ 2 queries.',
            setup:
              "# current code\nclass ReviewSerializer(serializers.ModelSerializer):\n    username = serializers.SerializerMethodField()\n    has_voted = serializers.SerializerMethodField()\n\n    def get_username(self, obj):\n        return obj.user.username                      # +1 query per review\n\n    def get_has_voted(self, obj):\n        user = self.context['request'].user\n        if not user.is_authenticated:\n            return False\n        return ReviewVote.objects.filter(             # +1 query per review\n            review=obj, user=user).exists()\n\n# trace: 20 reviews -> 1 + 20 + 20 + COUNT(*) for page numbers = 42 queries",
            hint: 'select_related("user") folds the username into the main query via a JOIN. has_voted becomes Exists(ReviewVote.objects.filter(review=OuterRef("pk"), user=request.user)). For the two sort orders, two CursorPagination subclasses — and both orderings need the -id tiebreak.',
            solution:
              "# library/pagination.py\nfrom rest_framework.pagination import CursorPagination\n\nclass RecentReviewCursorPagination(CursorPagination):\n    page_size = 20\n    ordering = ('-created_at', '-id')\n\nclass TopReviewCursorPagination(CursorPagination):\n    page_size = 20\n    ordering = ('-vote_count', '-id')\n\n# library/views.py\nfrom django.db.models import Exists, OuterRef, Value\n\nclass BookReviewsView(generics.ListAPIView):\n    serializer_class = ReviewSerializer\n\n    @property\n    def paginator(self):\n        if not hasattr(self, '_paginator'):\n            if self.request.query_params.get('sort') == 'top':\n                self._paginator = TopReviewCursorPagination()\n            else:\n                self._paginator = RecentReviewCursorPagination()\n        return self._paginator\n\n    def get_queryset(self):\n        qs = (\n            Review.objects\n            .filter(book_id=self.kwargs['book_id'])\n            .select_related('user')\n            .only('id', 'rating', 'body', 'vote_count', 'created_at',\n                  'user__id', 'user__username')\n        )\n        user = self.request.user\n        if user.is_authenticated:\n            qs = qs.annotate(has_voted=Exists(\n                ReviewVote.objects.filter(\n                    review=OuterRef('pk'), user=user)\n            ))\n        else:\n            qs = qs.annotate(\n                has_voted=Value(False, output_field=models.BooleanField()))\n        return qs\n\n# library/serializers.py\nclass ReviewSerializer(serializers.ModelSerializer):\n    username = serializers.CharField(source='user.username', read_only=True)\n    has_voted = serializers.BooleanField(read_only=True)\n\n    class Meta:\n        model = Review\n        fields = ['id', 'rating', 'body', 'vote_count',\n                  'created_at', 'username', 'has_voted']\n\n# after — GET /api/books/42/reviews/?sort=recent:\n#   1  SELECT reviews..., users.username,\n#      EXISTS(SELECT 1 FROM review_votes\n#             WHERE review_id = reviews.id AND user_id = $1) AS has_voted\n#      FROM reviews JOIN users ON ...\n#      WHERE book_id = 42\n#      ORDER BY created_at DESC, id DESC LIMIT 21\n# ----\n#   1 query — no COUNT(*): cursor pagination doesn't need one",
            explanation:
              "Three patterns in one endpoint. select_related('user') is correct (not prefetch_related) because user is a forward FK — one JOIN, no second query. Exists(OuterRef(...)) compiles to a correlated EXISTS subquery evaluated per row inside the one main query — you get 20 booleans without loading a single vote row, which matters when a popular review has 40k votes. And CursorPagination eliminates both OFFSET row-discarding and the per-request COUNT(*) (that's why the count dropped from 42 to 1, not 2 — the budget line item for pagination's COUNT is simply gone). LIMIT 21 is the class fetching page_size + 1 to know whether a next cursor exists. Interview probe: what happens if two reviews share a created_at timestamp and you omit the -id tiebreak? Rows at the page boundary can be skipped or duplicated, because the cursor can't distinguish them — a bug that only appears in production data, never in your 3-row dev fixture.",
          },
          {
            prompt:
              'Fix GET /api/me/progress/ — per-book progress for everything the caller has ever read. The current code loads all of the user’s reading_events into Python and loops. Rewrite it with values() + annotate so the whole endpoint is ≤ 3 queries regardless of how much the user has read.',
            setup:
              "# current code — 'works on my machine', dies for the beta tester\n# with 60k reading_events\ndef get(self, request):\n    events = ReadingEvent.objects.filter(user=request.user)\n    per_book = {}\n    for ev in events:                                  # 60k rows into Python\n        book = ev.chapter.book                        # +2 queries per event\n        per_book.setdefault(book.id, {'title': book.title, 'chapters': set(),\n                                      'seconds': 0})\n        per_book[book.id]['chapters'].add(ev.chapter_id)\n        per_book[book.id]['seconds'] += ev.seconds_read\n    ...",
            hint: 'The Python loop is doing GROUP BY book by hand. values("chapter__book_id", ...) + annotate(Count(..., distinct=True), Sum(...)) is that GROUP BY in SQL. You need one more query for each book’s total chapter count — get all of them at once with another values/annotate over chapters.',
            solution:
              "# library/views.py\nfrom django.db.models import Count, Sum\n\nclass MyProgressView(APIView):\n    permission_classes = [IsAuthenticated]\n\n    def get(self, request):\n        rows = (\n            ReadingEvent.objects\n            .filter(user=request.user)\n            .values('chapter__book_id', 'chapter__book__title')\n            .annotate(\n                chapters_read=Count('chapter_id', distinct=True),\n                seconds_read=Sum('seconds_read'),\n            )\n        )                                             # query 1 (on iteration)\n\n        book_ids = [r['chapter__book_id'] for r in rows]\n        totals = dict(\n            Chapter.objects\n            .filter(book_id__in=book_ids)\n            .values_list('book_id')\n            .annotate(total=Count('id'))\n        )                                             # query 2\n\n        return Response([\n            {\n                'book_id': r['chapter__book_id'],\n                'title': r['chapter__book__title'],\n                'progress': round(\n                    100 * r['chapters_read'] /\n                    totals[r['chapter__book_id']]),\n                'seconds_read': r['seconds_read'],\n            }\n            for r in rows\n        ])\n\n# after: 2 queries, flat, whether the user read 10 events or 60,000.\n#   1  SELECT chapters.book_id, books.title,\n#      COUNT(DISTINCT reading_events.chapter_id), SUM(seconds_read)\n#      FROM reading_events JOIN chapters ... JOIN books ...\n#      WHERE user_id = $1 GROUP BY chapters.book_id, books.title\n#   1  SELECT book_id, COUNT(id) FROM chapters\n#      WHERE book_id IN (...) GROUP BY book_id",
            explanation:
              "values() before annotate() changes the annotation's meaning from 'per object' to 'per group' — it is the ORM spelling of GROUP BY, and it turns 60k model instances plus 120k lazy FK lookups into one aggregated result set of maybe 30 rows. The remaining Python is pure formatting over already-aggregated data. The second query batches all the chapter totals with IN, avoiding a per-book count loop — the same N+1 shape sneaking back in at the end of the function, which is exactly where audits stop looking. Interview probe: why not one query with a subquery for totals? You can (SubqueryAggregate or a second annotate on Book), but two clear queries under a 5-query budget beats one clever one — save the heroics for when the budget forces it.",
          },
          {
            prompt:
              'Audit GET /api/leaderboard/?period=week — top 20 readers by seconds read. Confirm the query count is already fine, measure the latency at seed volume, and write the one-paragraph note for the PR explaining why this endpoint is NOT fixed by anything in this milestone.',
            setup:
              "# current code — already a single aggregate query\nclass LeaderboardView(APIView):\n    def get(self, request):\n        since = timezone.now() - timedelta(\n            days=7 if request.query_params.get('period') != 'month' else 30)\n        rows = (\n            ReadingEvent.objects\n            .filter(occurred_at__gte=since)\n            .values('user_id', 'user__username')\n            .annotate(total_seconds=Sum('seconds_read'))\n            .order_by('-total_seconds')[:20]\n        )\n        return Response(list(rows))",
            hint: "Wrap it with connection.queries (or the toolbar) for the count, and time it — python -m timeit via the shell, or just the toolbar's SQL panel timing. Then look at what the one query has to touch: how many of the 5M reading_events rows fall in the last 7 days, and what does Postgres have to do with them without any index?",
            solution:
              "# measurement, in the shell:\nfrom django.db import connection, reset_queries\nreset_queries()\nlist(ReadingEvent.objects\n     .filter(occurred_at__gte=since)\n     .values('user_id', 'user__username')\n     .annotate(total_seconds=Sum('seconds_read'))\n     .order_by('-total_seconds')[:20])\nlen(connection.queries)          # -> 1. Budget: fine.\nconnection.queries[0]['time']    # -> ~1.4s. Latency: not fine.\n\n# PR note (the actual deliverable):\n#\n# leaderboard: query count 1/5 — within budget, no ORM changes needed.\n# But the single query takes ~1.4s at seed volume: with no index on\n# reading_events.occurred_at, Postgres seq-scans all 5M rows to find\n# the ~350k in the window, then hashes/sorts ~15k user groups. This is\n# not an N+1 and no select_related/prefetch/annotate restructuring can\n# help — the query shape is already optimal; the *execution* is slow.\n# Query count fine, single query slow: that's milestone 04's problem\n# (measurement + indexing). Flagging now so it's on that ticket.",
            explanation:
              "This exercise exists so you internalise the boundary between the two failure classes. N+1 is a request-shape problem — too many round-trips — and it's fixed in the ORM layer. The leaderboard is an execution problem: one perfectly-shaped query that Postgres executes slowly because nothing helps it skip the 4.65M irrelevant rows. Teams that don't separate these burn days adding prefetches to an endpoint whose query count is already 1. The audit's job is to classify, fix what belongs to this ticket, and hand the rest to the next one with a measurement attached — a note that says '~1.4s, seq scan over 5M rows' is worth ten that say 'feels slow'.",
          },
          {
            prompt:
              'Write the regression guard: an APITestCase with an assertNumQueries test per endpoint, asserting the audited counts. This is the file CI runs — once merged, any future serializer change that reintroduces an N+1 fails the build instead of shipping.',
            hint: 'assertNumQueries is a context manager: with self.assertNumQueries(2): self.client.get(...). Build small but N+1-revealing fixtures in setUpTestData — at least 3 books with reviews, so a per-row leak changes the count. Authenticated requests may add session/user queries; count what your auth backend really does and assert that.',
            solution:
              "# library/tests/test_query_budget.py\nfrom django.contrib.auth import get_user_model\nfrom rest_framework.test import APITestCase\n\nfrom library.models import Book, Chapter, Review, ReviewVote, ReadingEvent\n\nUser = get_user_model()\n\n\nclass QueryBudgetTests(APITestCase):\n    \"\"\"Every endpoint <= 5 queries. If your change breaks one of these,\n    fix the queryset — do not raise the number.\"\"\"\n\n    @classmethod\n    def setUpTestData(cls):\n        cls.reader = User.objects.create_user('reader', password='x')\n        cls.books = []\n        for b in range(3):                 # 3 books: a leak scales the count\n            book = Book.objects.create(\n                title=f'Book {b}', slug=f'book-{b}',\n                author_name='Author', category='hadith', language='en')\n            cls.books.append(book)\n            for n in range(1, 4):\n                Chapter.objects.create(\n                    book=book, number=n, title=f'Ch {n}', body='...')\n            for u in range(3):\n                user = User.objects.create_user(f'u{b}-{u}', password='x')\n                r = Review.objects.create(\n                    user=user, book=book, rating=4, body='good')\n                ReviewVote.objects.create(review=r, user=cls.reader)\n        ch = cls.books[0].chapters.first()\n        ReadingEvent.objects.create(\n            user=cls.reader, chapter=ch, seconds_read=120)\n\n    def test_books_list(self):\n        with self.assertNumQueries(2):     # COUNT + annotated page\n            res = self.client.get('/api/books/')\n        self.assertEqual(res.status_code, 200)\n        self.assertIsNotNone(res.data['results'][0]['avg_rating'])\n\n    def test_book_detail_authenticated(self):\n        self.client.force_authenticate(self.reader)\n        with self.assertNumQueries(3):     # book + chapters + progress\n            res = self.client.get(f'/api/books/{self.books[0].id}/')\n        self.assertEqual(res.status_code, 200)\n\n    def test_reviews_list_authenticated(self):\n        self.client.force_authenticate(self.reader)\n        with self.assertNumQueries(1):     # single query, cursor pagination\n            res = self.client.get(\n                f'/api/books/{self.books[0].id}/reviews/')\n        self.assertTrue(res.data['results'][0]['has_voted'])\n\n    def test_reviews_list_sort_top(self):\n        with self.assertNumQueries(1):\n            res = self.client.get(\n                f'/api/books/{self.books[0].id}/reviews/?sort=top')\n        self.assertEqual(res.status_code, 200)\n\n    def test_me_progress(self):\n        self.client.force_authenticate(self.reader)\n        with self.assertNumQueries(2):     # grouped events + chapter totals\n            res = self.client.get('/api/me/progress/')\n        self.assertEqual(res.data[0]['progress'], 33)  # 1 of 3 chapters\n\n    def test_leaderboard(self):\n        with self.assertNumQueries(1):\n            res = self.client.get('/api/leaderboard/?period=week')\n        self.assertEqual(res.status_code, 200)\n\n# run inside docker, like everything else:\n# docker compose exec web python manage.py test library.tests.test_query_budget",
            explanation:
              "assertNumQueries is the only durable output of this milestone. The before/after table in the PR rots the day it's merged; the test suite re-audits every endpoint on every commit forever. Two design points matter. First, fixtures with N > 1 (3 books, 3 reviews each): with one book, a per-row leak adds 1 query and you might absorb it by bumping the assertion — with three, the count jumps by 3 and the leak is unmistakable. Second, force_authenticate skips the session/auth queries a real login adds; if you use session auth in tests, budget for its queries explicitly rather than loosening assertions until they pass. Interview probe: isn't asserting exact counts brittle? Yes, deliberately — the brittleness is the feature. A failing count forces a human to look at what changed; a tolerant assertion (≤ 10) lets five slow regressions through before it ever fires.",
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'N+1 is invisible in code review and in dev fixtures — it only exists at volume. The audit tool (debug toolbar, connection.queries) is not optional tooling; it is how you see the request at all.',
          'Audit method: read each serializer top-down; every FK access, every .all()/.filter() in a loop or SerializerMethodField, and every model @property is a suspect. Fix the initial queryset, never the loop.',
          'Aggregates per row (avg_rating) belong in annotate(Avg(...)) — prefetching all the rows to average them in Python fixes the count but ships thousands of rows to compute 20 numbers.',
          'Per-row boolean flags (has_voted) belong in an Exists(OuterRef(...)) annotation — one correlated subquery per row inside one query, no vote rows loaded.',
          'CursorPagination replaced page numbers for reviews: constant cost at any depth, no per-request COUNT(*), but the ordering must be fixed and unique — always tiebreak on -id.',
          'Query count and query speed are different diseases: the leaderboard passes the 5-query budget and is still slow, because one optimal-shaped query over 5M unindexed rows is an execution problem — milestone 04’s ticket.',
          'assertNumQueries per endpoint is the regression guard CI enforces. Exact counts, multi-row fixtures — the brittleness is the point.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              "In review, a teammate's serializer for the bookmarks list looks clean: fields = ['id', 'note', 'chapter_title'] with chapter_title = serializers.CharField(source='chapter.title'). The toolbar shows 21 queries for 20 bookmarks. Where is the N+1?",
            options: [
              "source='chapter.title' is invalid syntax — DRF is silently falling back to a per-row query",
              "The source walks the chapter FK per bookmark; the view's queryset never did select_related('chapter'), so each title access is a query — the serializer looks innocent because the loop lives in DRF, not in the code you're reviewing",
              'The CharField should be a SerializerMethodField, which DRF batches automatically',
            ],
            answer: 1,
            explanation:
              "source='chapter.title' is perfectly valid — and that's the trap: it reads as declarative config, but at render time it dereferences bookmark.chapter per row, and an uncached FK access is a query. The fix is one line in the view (select_related('chapter')), not in the serializer. This is why the audit method reads serializers field by field asking 'does this touch the DB per row?' rather than looking for explicit loops — the loop is inside ListSerializer where you'll never see it. SerializerMethodField batches nothing; it would just move the same query into your own method.",
          },
          {
            question:
              'For the book detail page you need each book’s chapters. For the reviews list you need each review’s author. The tech lead asks why you used prefetch_related for one and select_related for the other. The correct answer:',
            options: [
              'select_related is newer and preferred; prefetch_related is legacy',
              'chapters is a reverse FK (many chapters per book) — a JOIN would duplicate the book row per chapter, so Django runs a second query and stitches in Python; user is a forward FK (one user per review) — a single JOIN folds it into the main query with no duplication',
              'prefetch_related is for large tables, select_related for small ones',
            ],
            answer: 1,
            explanation:
              'The choice is dictated by relationship cardinality, not preference or table size. select_related JOINs, which is only sound when the related side is single-valued (forward FK, OneToOne) — JOINing a to-many relation multiplies rows. prefetch_related issues one extra query per relation (WHERE book_id IN (...)) and joins in Python, which handles to-many cleanly at the cost of exactly one additional query — which is why the book detail budget is 3 queries, not 2, and why that is fine under a 5-query budget. Using select_related on a to-many is an error; using prefetch_related on a forward FK works but wastes a query.',
          },
          {
            question:
              "A teammate 'fixes' has_voted with prefetch_related('votes') and computes the flag in Python: any(v.user_id == user.id for v in obj.votes.all()). Query count drops to 2 — within budget. Why do you still reject the PR in favour of Exists()?",
            options: [
              'prefetch_related only works on forward foreign keys, so the code is wrong',
              'The prefetch loads every vote row for every review on the page — a review with 40k votes ships 40k rows into Python to compute one boolean; Exists() answers per row inside the main query and transfers 20 booleans. The budget counts queries, but memory and transfer scale with data you never needed',
              'Exists() is cached by Postgres across requests and the prefetch is not',
            ],
            answer: 1,
            explanation:
              "The 5-query budget is a proxy for 'constant work per request', and this PR technically passes while violating the intent: its cost scales with total votes on the page, which at 1.5M votes over 500k reviews (heavily skewed toward popular reviews) means potentially hundreds of thousands of rows materialised to produce 20 booleans. EXISTS in SQL also short-circuits — Postgres stops probing at the first matching vote. General rule from the audit: when the output is a scalar per row (boolean, count, average), compute it in SQL with an annotation; prefetch is for when you genuinely need the related objects themselves.",
          },
          {
            question:
              'After all the ORM fixes, the leaderboard endpoint still takes ~1.4s. Its trace shows exactly 1 query. In standup, someone suggests adding select_related and prefetch_related to it. Why is that a dead end?',
            options: [
              'Those calls only work on ModelViewSets, not APIViews',
              "select_related/prefetch/annotate fix request shape — too many round-trips. The leaderboard already has optimal shape: one aggregate query. It's slow because Postgres has no index on occurred_at and must scan all 5M reading_events to find last week's rows — an execution problem the ORM layer cannot express a fix for",
              'The leaderboard needs CursorPagination to reduce the rows scanned',
            ],
            answer: 1,
            explanation:
              'This is the classification boundary the whole milestone builds toward. N+1 tools reduce the number of queries; they do nothing about the cost of one query. values().annotate(Sum(...)) already compiles to the ideal single GROUP BY statement — there is no better SQL for the ORM to generate, so no ORM call helps. The fix lives below the ORM: an index that lets Postgres skip the 93% of rows outside the window (and later, caching — the same top-20 is recomputed on every request). Pagination is irrelevant: the [:20] happens after aggregation; the scan cost is in building the groups, not returning them.',
          },
          {
            question:
              'Two weeks after launch, users report the reviews list sometimes shows the same review at the top of page 2 that ended page 1, and occasionally skips one entirely. It only happens with ?sort=top. What broke?',
            options: [
              'The cursor ordering is (-vote_count) with no unique tiebreak: many reviews share a vote_count, and vote_count also changes between page requests — the cursor position among tied rows is ambiguous, so rows at the boundary repeat or vanish. Ordering must end in a unique, stable column like -id',
              'CursorPagination requires created_at ordering; vote_count is unsupported',
              'Redis is caching page 1 with a stale cursor',
            ],
            answer: 0,
            explanation:
              "CursorPagination's contract is that the ordering uniquely and stably positions every row. vote_count violates it twice: it's non-unique (thousands of reviews have 3 votes), and it's mutable (votes arrive between your page-1 and page-2 requests, moving rows across the cursor). The -id tiebreak fixes uniqueness — the cursor becomes (vote_count, id), which pins tied rows in a definite order. Mutability is inherent to sorting by a live counter; the tiebreak reduces the anomaly to 'a review whose count changed may shift pages', which is acceptable, versus 'rows silently duplicate or disappear', which is a bug report. This is also why DRF's docs tell you cursor ordering should be an unchanging value like a creation timestamp.",
          },
          {
            question:
              "A month from now, someone adds a 'reviewer joined date' to the reviews endpoint via obj.user.date_joined in a new SerializerMethodField — but forgets that .only() on the queryset excluded date_joined. What happens, and what catches it?",
            options: [
              'DRF raises a configuration error at startup',
              'Django silently runs an extra query per review to fetch the deferred field — a 20-per-page N+1 reintroduced by a one-line change; the assertNumQueries(1) test in test_query_budget.py fails in CI with 21 != 1, before it ships',
              'The field returns None because deferred fields are unreadable',
            ],
            answer: 1,
            explanation:
              "Deferred fields (via .only()/.defer()) are the sharp edge of column trimming: accessing one doesn't error, it transparently fires a refresh query per instance — an N+1 with no .all() or loop anywhere in sight. Nothing at review time flags it; the code is one innocent line. This is precisely the scenario the regression suite exists for: the exact-count assertion fails loudly in CI (21 queries, expected 1), and the multi-row fixture makes the per-row scaling obvious. The fix is adding user__date_joined to the .only() list — ten seconds once CI points at it, versus another 3-second page and another round of beta-tester screen recordings if it ships.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
