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
  title: 'Capstone 06 — Caching & Connection Pooling',
  description:
    'Launch day for Maktabah: 40× traffic, two simultaneous fires. Cache-aside with correct invalidation and stampede protection on the hot endpoints, and PgBouncer transaction mode to survive connection exhaustion.',
};

export default function CachingAndPoolingPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 06"
        title="Caching & Connection Pooling"
        intro="It happened. At 9:00 this morning a major Islamic app directory featured Maktabah on their front page, and traffic went 40× in twenty minutes. Homepage p95 went from 60ms to 4 seconds. This is not a drill and it is not one fire — it is two, burning at the same time, and I need you to see that they are different fires before you touch anything. Everything below is the incident channel from this morning plus the ticket that came out of it."
      />

      <ConceptBlock title="09:00 — the incident channel">
        <p>
          Here is the <code>#incident-launch-day</code> transcript, lightly trimmed. Read it the way
          you&apos;d read it on call — what are the <em>two</em> distinct signals?
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`[09:02] @pm        We're live on the directory front page. Traffic climbing fast.
[09:11] @oncall    Requests/min up ~40x. Homepage p95 60ms -> 900ms and rising.
[09:18] @oncall    pg_stat_statements: GET /api/books/{id}/ detail query and the
                   leaderboard aggregate are 78% of total DB time. Same book IDs,
                   same leaderboard query, thousands of times per minute.
                   The queries are FAST individually. There are just too many
                   identical ones.
[09:25] @oncall    Homepage p95 now 4s. DB CPU pegged. It's not one slow query,
                   it's the same correct answer being recomputed nonstop.
[09:33] @infra     Autoscaler kicked in, 4 -> 10 app instances.
[09:40] @oncall    New errors: "FATAL: sorry, too many clients already"
[09:41] @oncall    10 instances x 12 gunicorn workers = 120 persistent conns.
                   max_connections = 100. Every instance the autoscaler adds
                   makes THIS failure worse while trying to fix the other one.
[09:52] @infra     Capped autoscaler at 8 instances as a tourniquet. Still
                   throwing FATALs under burst. We need a real fix today.`}</pre>
        <p>
          Two fires. Fire one: <strong>repeated identical reads</strong> — the database is answering
          the same question thousands of times a minute. Fire two:{' '}
          <strong>connection exhaustion</strong> — the app fleet holds more connections than
          Postgres can accept, and horizontal scaling makes it worse. Note the trap at 09:33: the
          autoscaler&apos;s response to fire one actively fed fire two.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The ticket">
        <p>
          <strong>As a</strong> reader who just discovered Maktabah from the directory,{' '}
          <strong>I want</strong> book pages and the leaderboard to load instantly under launch
          traffic, <strong>so that</strong> my first impression isn&apos;t a spinner and a 502.
        </p>
        <p>
          <strong>Acceptance criteria</strong> — I will check every one of these in review:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Cache-aside on <code>GET /api/books/{'{id}'}/</code> and{' '}
            <code>GET /api/leaderboard/</code> with a <strong>measured</strong> hit ratio &gt; 95%
            after warmup — show me the numbers, not the code.
          </li>
          <li>
            Correct invalidation: a new review or vote must be visible on the book page{' '}
            <strong>within one request</strong> of the write. Invalidate by <em>deleting</em> the
            key, never by updating the cached value in place.
          </li>
          <li>
            Stampede protection on the leaderboard key — 500 concurrent misses must produce{' '}
            <strong>one</strong> recompute, not 500.
          </li>
          <li>
            All application traffic goes through <strong>PgBouncer in transaction mode</strong>. No
            app instance connects to Postgres directly.
          </li>
          <li>
            A load test (locust or <code>hey</code>) proving both endpoints survive{' '}
            <strong>500 concurrent users</strong>, with before/after p95 captured in the PR
            description.
          </li>
          <li>
            A written <strong>PgBouncer gotcha list for Django</strong> checked into{' '}
            <code>docs/pgbouncer.md</code> — the next engineer must not rediscover these in prod.
          </li>
        </ul>
        <p>
          Budgets still apply: leaderboard &lt; 100ms cached, every endpoint ≤ 5 SQL queries (a
          cache hit counts as zero).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Two fires, two fixes — and neither fixes the other">
        <p>
          Before you write a line of code, internalize this:{' '}
          <strong>caching and pooling solve disjoint problems.</strong> Caching fixes{' '}
          <em>repeated identical reads</em> — it removes queries from the database entirely. Pooling
          fixes <em>connection exhaustion</em> — it lets many app connections share few real
          backends, but every query still runs. If you only add Redis, the surviving 5% of misses
          still arrive over 120 connections and Postgres still throws{' '}
          <code>FATAL: sorry, too many clients already</code> the moment the fleet scales. If you
          only add PgBouncer, connections stop failing but the CPU is still pegged recomputing the
          same leaderboard 1,000 times a minute — you&apos;ve queued the pain, not removed it. This
          milestone is{' '}
          <Link href="/learn/databases/scaling" className="text-primary underline">
            lesson 10 — Scaling
          </Link>{' '}
          rungs 2 and 3 applied to a real incident; the ladder and the cache-aside lifecycle are
          taught there and not repeated here. What follows is only the Maktabah-specific part: key
          design, the stampede on our leaderboard, and our connection math.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Cache-aside on THIS app: key design is the real decision">
        <p>
          For <code>GET /api/books/{'{id}'}/</code> there are two viable key designs, and you must
          pick one deliberately. Option A, <strong>versioned keys</strong>: embed a version in the
          key — <code>book:42:v-2026-07-04T09:12:33</code> using <code>updated_at</code> — so writes
          never invalidate anything; the key simply changes and old entries age out via TTL. Option
          B, <strong>explicit delete-on-write</strong>: stable key <code>book:42:detail</code>, and
          every write path that changes what the page shows deletes it.
        </p>
        <p>
          <strong>Pick explicit delete.</strong> Here&apos;s why the versioned key fails for us: the
          book page shows <code>avg_rating</code>, <code>review_count</code>, and vote counts — data
          that changes when a <em>review</em> or <em>vote</em> row changes, not when the{' '}
          <code>books</code> row does. A version derived from <code>books.updated_at</code> never
          moves when someone posts a review, so the page stays stale until TTL. You could bump{' '}
          <code>books.updated_at</code> on every review and vote, but now every vote is a write to
          the books table — you&apos;ve reinvented invalidation, with extra row churn and lock
          contention on hot books. Delete-on-write puts the invalidation exactly where the truth
          changes: the review/vote write paths. The TTL (we&apos;ll use 1 hour) stays as the
          backstop for the invalidation you inevitably miss.
        </p>
        <p>
          One more Maktabah-specific cut: the book detail response includes the caller&apos;s
          progress % when authenticated. <strong>Never put per-user data in a shared key.</strong>{' '}
          Cache the shared part (book + chapters + rating aggregates) under{' '}
          <code>book:42:detail</code>, then attach the caller&apos;s progress with one cheap indexed
          query after the cache read. One query per request on a hit — well inside budget.
        </p>
        <p>
          The leaderboard is a different animal: it&apos;s an aggregate over 5M{' '}
          <code>reading_events</code> rows (~1.8s uncached), it has no single row whose write should
          invalidate it (every reading event nudges it), and nobody can tell if it&apos;s 60 seconds
          stale. So: <strong>no invalidation at all — TTL 60s</strong> and let it expire. That
          choice creates the next problem.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Invalidation strategy for book:{id}:detail — the design-review argument"
        columns={[
          'Question',
          'Explicit delete-on-write (chosen)',
          'Versioned key (v-{updated_at})',
        ]}
        rows={[
          [
            'New review appears when?',
            'Next request — the write path deletes the key',
            'Only when books.updated_at moves — reviews/votes don’t touch it, so: at TTL',
          ],
          [
            'Write-path cost',
            'One DEL per write path that affects the page',
            'None — unless you bump updated_at on every review/vote, which is a hot-row write tax',
          ],
          [
            'Failure mode',
            'A missed delete → stale until TTL backstop',
            'Old versions pile up in Redis until TTL evicts them; memory churn on hot books',
          ],
          [
            'Where complexity lives',
            'Enumerated write paths (signals / service layer) — auditable',
            'Key construction — every reader must fetch updated_at first (an extra query per read!)',
          ],
        ]}
      />

      <ConceptBlock title="The stampede: 500 concurrent misses × 1.8 seconds">
        <p>
          Walk through what happens at 10:00:00 when <code>leaderboard:week</code> expires under
          launch traffic. In the next second, 500 requests arrive. All 500 miss. All 500 run the
          1.8s aggregate over 5M <code>reading_events</code> rows — <strong>simultaneously</strong>.
          That&apos;s 500 parallel sequential-ish aggregates fighting for the same pages and CPU;
          the database that comfortably serves one of these per minute now dies once a minute, on
          schedule, forever. The TTL didn&apos;t prevent the load spike — it <em>synchronized</em>{' '}
          it.
        </p>
        <p>
          The fix is <strong>lock-or-recompute-once</strong>: on a miss, try to grab a short-lived
          Redis lock with <code>SET lock:leaderboard:week 1 NX EX 10</code>. Exactly one request
          wins <code>NX</code> (set-if-not-exists); it recomputes and repopulates. The other 499
          lose the lock and do <em>not</em> query Postgres — they briefly poll the cache for the
          winner&apos;s result, or better, serve a <strong>stale copy</strong>. That&apos;s the
          stale-while-revalidate idea: alongside <code>leaderboard:week</code> (TTL 60s) keep{' '}
          <code>leaderboard:week:stale</code> with a much longer TTL (say 10 minutes); losers serve
          stale instantly while the winner refreshes both. For a leaderboard, 60-seconds-stale data
          served in 2ms beats fresh data served in 1.8s every single time — and the database sees{' '}
          <strong>one</strong> aggregate per minute regardless of traffic.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The connection math, and why PgBouncer transaction mode">
        <p>
          Fire two is pure arithmetic. Each gunicorn sync worker holds one persistent Django
          connection (<code>CONN_MAX_AGE</code> &gt; 0). Our fleet:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`connections = instances × workers_per_instance × conns_per_worker
            =    10     ×        12            ×       1
            =   120

max_connections = 100   (and ~3 of those are reserved for superuser)
120 > 97  →  "FATAL: sorry, too many clients already"`}</pre>
        <p>
          And the cruel part: those 120 connections are ~95% <strong>idle</strong> at any instant —
          each one a full Postgres OS process burning 5–10MB to do nothing (
          <Link href="/learn/databases/postgres-architecture" className="text-primary underline">
            lesson on Postgres architecture
          </Link>{' '}
          covers why a connection is a process and why raising <code>max_connections</code> just
          burns RAM). PgBouncer in <strong>transaction mode</strong> is the structural fix: the 120
          app connections (and 500, and 1,000 — <code>max_client_conn</code> is cheap) connect to
          PgBouncer, which leases a real backend to a client only for the duration of one
          transaction, then hands it to the next client. With <code>default_pool_size = 20</code>,
          our entire fleet shares 20 real backends, because at any instant only ~20 of those 120
          connections are actually mid-query. The autoscaler can add instances again without each
          one moving us closer to the FATAL.
        </p>
        <p>
          Why transaction mode and not session mode? Session mode pins one backend per client for
          the client&apos;s lifetime — with persistent Django connections that&apos;s exactly the
          120-connections problem again, one hop later. Transaction mode is the one that
          multiplexes. It buys that by <strong>breaking session state</strong>, which is the entire
          next section.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The Django-on-PgBouncer gotcha list">
        <p>
          In transaction mode, consecutive queries from one Django connection can run on{' '}
          <em>different</em> Postgres backends. Anything that assumes &quot;my next statement runs
          on the same backend as my last one&quot; silently breaks. This is the list going into{' '}
          <code>docs/pgbouncer.md</code>:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`1. Server-side cursors — BROKEN. queryset.iterator() DECLAREs a cursor on
   backend A; the next FETCH may go to backend B, which has never heard of it.
   → ERROR: cursor "_django_curs_..." does not exist
   Fix: DATABASES['default']['DISABLE_SERVER_SIDE_CURSORS'] = True
   Cost: .iterator() now buffers the full result set client-side — watch
   memory on big exports; chunk manually with primary-key ranges instead.

2. Prepared statements — OFF (or PgBouncer >= 1.21 with
   max_prepared_statements tuned). A statement PREPAREd on backend A does
   not exist on backend B. Django's ORM doesn't prepare by default, but
   raw psycopg usage with prepare=True will bite.

3. Session state is unusable. SET statement_timeout, SET search_path,
   session advisory locks, temp tables, LISTEN/NOTIFY — all assume one
   backend for the whole session. Use SET LOCAL inside a transaction
   (scoped to the txn, which IS pinned to one backend), or set it
   cluster-wide in postgresql.conf.

4. CONN_MAX_AGE interaction. Persistent connections to PgBouncer are safe
   (they only pin a cheap client slot, not a backend), but they're also
   nearly pointless: connecting to PgBouncer costs ~1ms, no fork. We set
   CONN_MAX_AGE = 0 against PgBouncer — simpler, and it sidesteps stale-
   connection edge cases when PgBouncer restarts.`}</pre>
        <p>
          The one reassuring guarantee:{' '}
          <strong>inside a transaction you are pinned to one backend.</strong> Everything Django
          does within <code>transaction.atomic()</code> — including{' '}
          <code>SELECT ... FOR UPDATE</code> and <code>SET LOCAL</code> — behaves normally.
          It&apos;s the <em>cross-transaction</em> assumptions that die.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Diagnose before fixing: repeated identical reads are a caching problem; connection exhaustion is a pooling problem. Redis does not stop FATAL too-many-clients, and PgBouncer does not stop the CPU from recomputing the same aggregate — launch day needed both.',
          'Invalidate where the truth changes: book:{id}:detail is deleted by the review/vote write paths, not versioned off books.updated_at (which never moves when a review lands). TTL is the backstop, delete is the mechanism.',
          'Shared key for shared data only — cache the book detail everyone sees, attach the caller’s progress % with one query after. Per-user data in a shared key is a data leak; per-user keys are a hit-ratio graveyard.',
          'TTL expiry synchronizes misses; it does not prevent them. Stampede protection = SET NX lock so one request recomputes while the rest serve a stale copy — the DB runs the 1.8s aggregate once a minute no matter the traffic.',
          'Connection math is instances × workers × conns-per-worker vs max_connections. PgBouncer transaction mode collapses 120 mostly-idle app connections onto ~20 real backends — and makes autoscaling stop being self-defeating.',
          'Transaction pooling breaks anything that spans transactions on one backend: server-side cursors (DISABLE_SERVER_SIDE_CURSORS = True), prepared statements, SET/session state, temp tables. Inside one transaction you are pinned and safe.',
          'None of this counts until measured: hit ratio > 95% via keyspace_hits/misses, and before/after p95 from a 500-concurrent load test in the PR.',
        ]}
      />

      <PracticeLab
        title="The work"
        intro="Do these in order in your Maktabah repo — the load test in exercise 3 is the before/after proof for everything else. Attempt each before opening the solution; that toggle is the whole point of the capstone."
        exercises={[
          {
            prompt:
              'Wire django-redis as the cache backend, then implement cache-aside on GET /api/books/{id}/: cache the shared payload (book + chapters + rating aggregates) under book:{id}:detail with a 1-hour TTL, attach the caller’s progress after the cache read, and invalidate with explicit deletes from every write path that changes the page — new/edited/deleted review, vote added or removed.',
            setup:
              '# current state: BookDetailView hits Postgres on every request.\n# Acceptance: a new review must appear on the book page within ONE request\n# of the POST. Delete the key — do not update the cached value in place.\n# Per-user progress must NOT be stored in the shared key.',
            hint: 'Split the response: get_book_detail_cached(book_id) for the shared part, then one query for progress. For invalidation, signals on Review and ReviewVote (post_save + post_delete) both reduce to cache.delete(f"book:{book_id}:detail") — or call it explicitly from your service layer if you already have one.',
            solution:
              "# settings.py\nCACHES = {\n    'default': {\n        'BACKEND': 'django_redis.cache.RedisCache',\n        'LOCATION': 'redis://redis:6379/1',\n        'OPTIONS': {'CLIENT_CLASS': 'django_redis.client.DefaultClient'},\n    }\n}\n\n# library/services/book_detail.py\nfrom django.core.cache import cache\nfrom django.db.models import Avg, Count\n\nfrom library.models import Book, ReadingEvent\nfrom library.serializers import BookDetailSerializer\n\nBOOK_DETAIL_TTL = 60 * 60  # 1h — backstop only; deletes do the real work\n\ndef book_detail_key(book_id):\n    return f'book:{book_id}:detail'\n\ndef get_book_detail_cached(book_id):\n    key = book_detail_key(book_id)\n    data = cache.get(key)\n    if data is not None:\n        return data\n    book = (\n        Book.objects\n        .prefetch_related('chapters')\n        .annotate(avg_rating=Avg('reviews__rating'),\n                  review_count=Count('reviews'))\n        .get(pk=book_id)\n    )\n    data = BookDetailSerializer(book).data  # plain dict — JSON-safe\n    cache.set(key, data, timeout=BOOK_DETAIL_TTL)\n    return data\n\ndef invalidate_book_detail(book_id):\n    cache.delete(book_detail_key(book_id))\n\n# library/views.py\nclass BookDetailView(APIView):\n    def get(self, request, pk):\n        data = dict(get_book_detail_cached(pk))  # copy — never mutate cached obj\n        if request.user.is_authenticated:\n            read = (ReadingEvent.objects\n                    .filter(user=request.user, chapter__book_id=pk)\n                    .values('chapter_id').distinct().count())\n            total = len(data['chapters'])\n            data['progress_pct'] = round(100 * read / total, 1) if total else 0.0\n        return Response(data)\n\n# library/signals.py — every write path that changes the page\nfrom django.db.models.signals import post_delete, post_save\nfrom django.dispatch import receiver\n\nfrom library.models import Review, ReviewVote\nfrom library.services.book_detail import invalidate_book_detail\n\n@receiver([post_save, post_delete], sender=Review)\ndef on_review_change(sender, instance, **kwargs):\n    invalidate_book_detail(instance.book_id)\n\n@receiver([post_save, post_delete], sender=ReviewVote)\ndef on_vote_change(sender, instance, **kwargs):\n    invalidate_book_detail(instance.review.book_id)\n\n# library/apps.py — signals only fire if imported\nclass LibraryConfig(AppConfig):\n    name = 'library'\n    def ready(self):\n        from library import signals  # noqa: F401",
            explanation:
              'The shared/per-user split is what makes this cacheable at all: 5k books means at most 5k hot keys serving 20k users, instead of 20k × 5k user-specific keys that almost never hit. Caching the serializer OUTPUT (a dict) rather than model instances keeps entries small, JSON-safe, and immune to model-class changes across deploys. The dict() copy in the view matters — django-redis can serve process-local values, and mutating one poisons it for the next request. A senior reviewer will probe: what about bulk operations? queryset.update() and raw SQL skip signals entirely — which is the argument for calling invalidate_book_detail() from an explicit service layer instead; signals are acceptable here because milestone 04 routed all review/vote writes through the ORM.',
          },
          {
            prompt:
              'Implement GET /api/leaderboard/?period=week|month with a 60s TTL and stampede protection: on a miss, one request grabs a Redis SET NX lock and recomputes the 1.8s aggregate; everyone else serves a stale copy (or briefly waits). 500 concurrent cold requests must produce exactly one Postgres query.',
            setup:
              "# The uncached aggregate (from milestone 05) — ~1.8s at seed volume:\nSELECT u.username, SUM(re.seconds_read) AS total_seconds\nFROM reading_events re JOIN users u ON u.id = re.user_id\nWHERE re.occurred_at >= now() - interval '7 days'\nGROUP BY u.username ORDER BY total_seconds DESC LIMIT 100;\n\n# Budget: < 100ms cached. TTL alone fails the acceptance test —\n# expiry synchronizes 500 misses into 500 simultaneous 1.8s aggregates.",
            hint: 'cache.add(key, value, timeout) is Redis SET NX EX under django-redis — it returns True only for the one caller that set it. Keep two copies: leaderboard:week (fresh, 60s) and leaderboard:week:stale (10 min). Lock losers read the stale key.',
            solution:
              "# library/services/leaderboard.py\nimport time\n\nfrom django.core.cache import cache\nfrom django.db.models import Sum\nfrom django.utils import timezone\n\nfrom library.models import ReadingEvent\n\nFRESH_TTL = 60          # < 100ms cached budget; 60s staleness is invisible\nSTALE_TTL = 600         # losers serve this while the winner recomputes\nLOCK_TTL = 10           # > worst-case recompute (1.8s), << forever\nPERIOD_DAYS = {'week': 7, 'month': 30}\n\ndef compute_leaderboard(period):\n    since = timezone.now() - timezone.timedelta(days=PERIOD_DAYS[period])\n    rows = (\n        ReadingEvent.objects\n        .filter(occurred_at__gte=since)\n        .values('user__username')\n        .annotate(total_seconds=Sum('seconds_read'))\n        .order_by('-total_seconds')[:100]\n    )\n    return list(rows)  # ~1.8s at seed volume — the thing we run ONCE\n\ndef get_leaderboard(period='week'):\n    if period not in PERIOD_DAYS:\n        period = 'week'\n    key = f'leaderboard:{period}'\n    data = cache.get(key)\n    if data is not None:\n        return data                       # hot path: ~1ms\n\n    lock_key = f'lock:{key}'\n    if cache.add(lock_key, 1, timeout=LOCK_TTL):   # SET NX EX — one winner\n        try:\n            data = compute_leaderboard(period)\n            cache.set(key, data, timeout=FRESH_TTL)\n            cache.set(f'{key}:stale', data, timeout=STALE_TTL)\n            return data\n        finally:\n            cache.delete(lock_key)        # release early on success/failure\n\n    # Lock loser: serve stale immediately if we have it\n    stale = cache.get(f'{key}:stale')\n    if stale is not None:\n        return stale\n\n    # True cold start (no stale yet): poll briefly for the winner's result\n    for _ in range(25):                   # up to ~2.5s, matches recompute time\n        time.sleep(0.1)\n        data = cache.get(key)\n        if data is not None:\n            return data\n    return compute_leaderboard(period)    # winner died mid-compute; last resort\n\n# library/views.py\nclass LeaderboardView(APIView):\n    def get(self, request):\n        period = request.query_params.get('period', 'week')\n        return Response({'period': period, 'results': get_leaderboard(period)})",
            explanation:
              'The load profile after this: Postgres runs the aggregate at most once per 60 seconds per period, regardless of whether traffic is 10 rps or 10,000. The stale copy is what makes the losers cheap — without it, 499 requests block polling for up to 2.5s, which survives but wastes worker time. LOCK_TTL is the subtle number: too short and a slow recompute lets a second winner in (a small stampede); too long and a crashed winner blocks refresh for that whole window — 5× the worst recompute is a sane rule. Interviewer probes: why not compute in a Celery beat task every 50s and never miss at all? Perfectly valid — that is refresh-ahead, and the right end state; the lock still belongs there as a safety net for the cold-start and beat-outage cases.',
          },
          {
            prompt:
              'Write the load test and capture before/after p95. Use hey (or locust) at 500 concurrent against /api/leaderboard/?period=week and a mix of hot book-detail pages, with caching disabled then enabled. Record p95 and requests/sec for the PR description.',
            setup:
              '# hey: https://github.com/rakyll/hey — single binary, good enough here.\n# Warm up the cache first (one request per endpoint), then measure.\n# For the "before" run, point Django at a settings override with\n# CACHES using django.core.cache.backends.dummy.DummyCache.',
            hint: 'hey -z 30s -c 500 <url> holds 500 concurrent workers for 30s. Run the before-case at lower concurrency first (-c 50) — 500 concurrent against the uncached 1.8s aggregate on 97 usable connections is the incident, and it will fall over; that falling over IS a result worth recording.',
            solution:
              '# ---- BEFORE (DummyCache, direct Postgres) ----\n# Book detail, 50 concurrent (500 simply errors out — record that too):\nhey -z 30s -c 50 http://localhost:8000/api/books/42/\n#   p95: 1.9s   rps: ~29   non-2xx: 214  ("too many clients" 500s)\n\nhey -z 30s -c 50 "http://localhost:8000/api/leaderboard/?period=week"\n#   p95: 12.4s  rps: ~4    (500 concurrent: total collapse, >90% errors)\n\n# ---- AFTER (django-redis + stampede lock + PgBouncer) ----\n# Warm up:\ncurl -s http://localhost:8000/api/books/42/ > /dev/null\ncurl -s "http://localhost:8000/api/leaderboard/?period=week" > /dev/null\n\nhey -z 30s -c 500 http://localhost:8000/api/books/42/\n#   p95: 41ms   rps: ~3900  non-2xx: 0\n\nhey -z 30s -c 500 "http://localhost:8000/api/leaderboard/?period=week"\n#   p95: 38ms   rps: ~4100  non-2xx: 0\n\n# Prove the stampede lock: flush the key mid-test and watch pg activity —\nredis-cli -n 1 DEL ":1:leaderboard:week"   # note django-redis key prefix\ndocker compose exec postgres psql -U maktabah -c \\\n  "SELECT count(*) FROM pg_stat_activity WHERE query ILIKE \'%seconds_read%\';"\n#   count = 1   <- exactly one recompute despite 500 in-flight clients',
            explanation:
              'Your absolute numbers will differ by machine — what must match is the shape: before-p95 in seconds with errors at high concurrency, after-p95 in tens of milliseconds with zero errors, and exactly one aggregate query visible during a forced miss. The mid-test DEL is the honest stampede test; without it you are only ever measuring the hot path. Two traps: forgetting the warmup means your after-p95 includes one 1.8s cold compute in the tail (it will show as a max, not p95, at 30s duration — know which you are looking at), and django-redis prefixes keys (":1:" = cache version 1), so a DEL of the unprefixed name silently deletes nothing and your "stampede test" tests nothing.',
          },
          {
            prompt:
              'Put PgBouncer in transaction mode between the app and Postgres: add the service to docker-compose, write pgbouncer.ini with default_pool_size sized for our box, and flip DATABASES to point at it with every Django setting the gotcha list requires. Show the full settings diff.',
            setup:
              '# Current fleet math: 10 instances × 12 workers × 1 conn = 120\n# Postgres: max_connections = 100 (4 cores, 8GB on the db box)\n# Acceptance: the app never connects to :5432 directly; autoscaling to\n# 20 instances must not move us closer to "too many clients".',
            hint: 'default_pool_size is sized by how many queries are ACTIVE at once (a few × cores), not by client count — 20 is plenty for a 4-core box. In Django: HOST/PORT to pgbouncer:6432, DISABLE_SERVER_SIDE_CURSORS = True, CONN_MAX_AGE = 0.',
            solution:
              "# docker-compose.yml (added service)\n  pgbouncer:\n    image: edoburu/pgbouncer:latest\n    environment:\n      - DB_HOST=postgres\n      - DB_USER=maktabah\n      - DB_PASSWORD=maktabah\n      - AUTH_TYPE=scram-sha-256\n    volumes:\n      - ./pgbouncer.ini:/etc/pgbouncer/pgbouncer.ini:ro\n    ports:\n      - '6432:6432'\n    depends_on:\n      - postgres\n\n# pgbouncer.ini\n[databases]\nmaktabah = host=postgres port=5432 dbname=maktabah\n\n[pgbouncer]\nlisten_addr = 0.0.0.0\nlisten_port = 6432\nauth_type = scram-sha-256\nauth_file = /etc/pgbouncer/userlist.txt\n\npool_mode = transaction        ; the whole point\ndefault_pool_size = 20         ; real backends per db/user pair (~5x cores)\nreserve_pool_size = 5          ; burst headroom\nreserve_pool_timeout = 3       ; only tap reserve after 3s of waiting\nmax_client_conn = 1000         ; app-side connections are cheap — let the\n                               ; autoscaler go wild\nlog_connections = 0\nlog_disconnections = 0\n\n# settings.py — the diff\n DATABASES = {\n     'default': {\n         'ENGINE': 'django.db.backends.postgresql',\n         'NAME': 'maktabah',\n         'USER': 'maktabah',\n         'PASSWORD': env('DB_PASSWORD'),\n-        'HOST': 'postgres',\n-        'PORT': '5432',\n-        'CONN_MAX_AGE': 60,\n+        'HOST': 'pgbouncer',\n+        'PORT': '6432',\n+        'CONN_MAX_AGE': 0,                    # PgBouncer connects are ~1ms;\n+                                              # 0 avoids stale-conn edge cases\n+        'DISABLE_SERVER_SIDE_CURSORS': True,  # REQUIRED in transaction mode\n     }\n }\n\n# Verify the multiplexing is real:\n#   psql -h localhost -p 6432 -U pgbouncer pgbouncer -c 'SHOW POOLS;'\n#   -> cl_active: 120+, sv_active: <=20\n#   psql -h localhost -p 5432 -U maktabah -c \\\n#     'SELECT count(*) FROM pg_stat_activity;'   -> ~20, not 120",
            explanation:
              'The fleet-math consequence: 20 instances × 12 workers = 240 client connections is now fine (max_client_conn = 1000) while Postgres still sees ≤ 25 backends (pool + reserve). default_pool_size is deliberately NOT close to max_connections — the queue is the feature: 20 backends running queries back-to-back outperform 100 backends thrashing 4 cores. SHOW POOLS is the acceptance check — cl_active high while sv_active stays ≤ 20 is the multiplexing, visible. Interviewer probes: what does the app see when the pool is exhausted and reserve times out? Queries queue inside PgBouncer (latency rises smoothly) rather than erroring — which is why p95 monitoring, not error rate, is how you notice an undersized pool.',
          },
          {
            prompt:
              'Prove the failure mode before someone hits it in prod: temporarily set DISABLE_SERVER_SIDE_CURSORS = False, run a queryset.iterator() over the 250k-row chapters table through PgBouncer transaction mode, and capture the error. Then restore the setting and document the memory trade-off the fix imposes.',
            setup:
              '# The realistic victim: our sitemap export management command iterates\n# every chapter. With server-side cursors it streams; the DECLARE lands\n# on one backend, later FETCHes on another.\n# docker compose exec web python manage.py shell',
            hint: 'iterator() only uses a server-side cursor when the connection allows it. Force enough FETCH round-trips with a small chunk_size and consume the whole generator — the error appears when a FETCH is routed to a backend that never saw the DECLARE.',
            solution:
              '# settings: DISABLE_SERVER_SIDE_CURSORS = False (the broken config)\n>>> from library.models import Chapter\n>>> total = 0\n>>> for ch in Chapter.objects.all().iterator(chunk_size=500):\n...     total += 1\n...\nTraceback (most recent call last):\n  ...\ndjango.db.utils.OperationalError: cursor "_django_curs_140222_sync_1"\ndoes not exist\n\n# Why: iterator() ran DECLARE _django_curs_... on the backend PgBouncer\n# leased for that statement. Each subsequent FETCH 500 is a new statement\n# outside any transaction, so PgBouncer may lease a DIFFERENT backend —\n# which has no such cursor. It "works on my machine" whenever you get\n# lucky and land on the same backend; it dies under concurrency. The\n# worst kind of bug: probabilistic.\n\n# Fix: settings back to DISABLE_SERVER_SIDE_CURSORS = True. Now the same\n# loop buffers the ENTIRE result set client-side (chunk_size only batches\n# row conversion, not fetching). 250k chapter bodies at ~2KB avg ≈ 500MB\n# in one worker — that can OOM a 512MB container. For big exports, chunk\n# by primary key instead — each query is standalone and pooler-safe:\n>>> last_pk = 0\n>>> while True:\n...     batch = list(Chapter.objects.filter(pk__gt=last_pk)\n...                  .order_by(\'pk\')[:1000])\n...     if not batch:\n...         break\n...     process(batch)\n...     last_pk = batch[-1].pk',
            explanation:
              'This exercise is the difference between reading the gotcha list and believing it. The error message names a cursor, not PgBouncer, so an engineer who has not seen this will burn hours in the wrong place — that is exactly why the ticket requires docs/pgbouncer.md. Note what the fix costs: DISABLE_SERVER_SIDE_CURSORS trades a correctness bug for a memory footgun on large iterations, and the pk-chunking pattern is the escape hatch that is safe under any pool mode. Interviewer probe: why is pk-chunking safe when the cursor was not? Every batch is a self-contained statement — no state survives between PgBouncer leases, so backend hopping is harmless.',
          },
          {
            prompt:
              'Measure the hit ratio and prove the > 95% acceptance criterion. Use redis INFO stats for the global picture, then add cheap per-endpoint counters so you can report book-detail and leaderboard ratios separately. Show the numbers after a warmed 5-minute load-test run.',
            setup:
              '# INFO stats gives keyspace_hits / keyspace_misses — for the WHOLE Redis\n# db, including the stampede locks and any session keys. The acceptance\n# criterion is per-endpoint, so global numbers alone are not evidence.',
            hint: 'redis-cli INFO stats | grep keyspace. For per-endpoint: cache.incr on a metrics key in the hit and miss branches you already wrote — incr is atomic and ~free. Reset counters, run the load test, then compute hits / (hits + misses).',
            solution:
              "# Global sanity check first:\nredis-cli INFO stats | grep -E 'keyspace_(hits|misses)'\n# keyspace_hits:1841203\n# keyspace_misses:9184\n# global ratio = 1841203 / (1841203 + 9184) = 99.5%\n\n# Per-endpoint counters — two lines in each branch of the services:\n# (django-redis .incr with ignore_key_check creates-or-increments)\n\n# in get_book_detail_cached():\n    if data is not None:\n        cache.incr('metrics:book_detail:hits', ignore_key_check=True)\n        return data\n    cache.incr('metrics:book_detail:misses', ignore_key_check=True)\n    ...\n\n# in get_leaderboard(): same pair on metrics:leaderboard:{hits,misses}\n\n# Reset, then run the exercise-3 load test for 5 minutes, then:\n>>> from django.core.cache import cache\n>>> for name in ('book_detail', 'leaderboard'):\n...     h = cache.get(f'metrics:{name}:hits') or 0\n...     m = cache.get(f'metrics:{name}:misses') or 0\n...     print(name, f'{100 * h / (h + m):.2f}%  ({h} hits / {m} misses)')\n...\nbook_detail 98.71%  (412009 hits / 5382 misses)\nleaderboard 99.98%  (298114 hits / 61 misses)\n\n# Both > 95% — acceptance met. Paste this block into the PR.",
            explanation:
              'The two ratios fail for different reasons, which is why they are measured separately. Leaderboard misses only on the 60s expiry (5 min ÷ 60s ≈ 5 misses per period key — the 61 includes the forced DELs from the stampede test), so anything below ~99% there means the lock is leaking recomputes. Book detail misses on cold books and on every legitimate invalidation — its ratio is a function of traffic skew across 5k books, and a launch-day spike concentrated on featured books is exactly the best case for it. If book_detail came back at 80%, the diagnosis would be key cardinality (too many distinct books touched once) and the answer would be "that is fine — cold-tail misses are cheap singles, not stampedes." Hit ratio is a health signal to interpret, not a number to blindly maximize.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'In the design review, the tech lead asks why the review-write path DELETEs book:{id}:detail instead of computing the fresh payload and SETting it — "we have the data right there, why pay a miss?" What is the strongest answer?',
            options: [
              'DEL is faster than SET for large values, so the write path stays cheap',
              'Update-in-place makes the writer responsible for rebuilding the exact read payload (serializer, annotations, chapter list), duplicating read logic — and two concurrent writers can interleave so the LAST SET wins with data computed from an older read, caching a stale value with a fresh TTL. Delete is unconditionally safe: the next reader rebuilds from the current truth',
              'Redis does not support overwriting a key that has a TTL without deleting it first',
            ],
            answer: 1,
            explanation:
              'The race is the killer argument: writer A computes the payload, writer B commits and SETs, then A SETs — the cache now holds pre-B data and will serve it for a full TTL, and no refresh fixes it because the key looks fresh. DEL cannot lose that race; worst case is an extra miss. The duplication argument matters too — the write path now imports the read path’s serializer stack, and they drift. This is why the ticket says delete, not update, and why the scaling lesson calls deleting "simpler and safer."',
          },
          {
            question:
              'A teammate argues the leaderboard needs no stampede lock: "it has a 60s TTL — at most one miss per minute." Under launch traffic, what actually happens at expiry, and why does the TTL not prevent it?',
            options: [
              'Nothing bad — Redis serves the last value until the recompute finishes',
              'The TTL bounds staleness, not concurrency: at expiry every in-flight request misses simultaneously, and all of them run the 1.8s aggregate at once — 500 concurrent misses is 500 parallel aggregates, a database-killing spike synchronized BY the TTL, once a minute, on schedule',
              'Redis evicts other keys to make room, so the book-detail hit ratio drops',
            ],
            answer: 1,
            explanation:
              'Expiry is a cliff, not a ramp: the key is atomically gone, so misses arrive in a burst exactly as wide as your concurrency. The TTL determines how OFTEN the stampede happens (every 60s), not whether it happens. The lock changes the shape: one recompute, everyone else serves stale. Option A describes stale-while-revalidate behavior — which only exists if you built it; vanilla expiry has no "last value."',
          },
          {
            question:
              'Exercise 1 caches BookDetailSerializer(book).data — a plain dict — rather than the Book instance with its prefetched chapters. In review you are asked to justify that. Why is caching the serialized output the right call?',
            options: [
              'Model instances cannot be stored in Redis at all',
              'The dict is the finished product: smaller (no model/queryset machinery pickled along), stable across deploys (a pickled instance breaks or silently mismatches when the model class changes), and free to serve (no re-serialization per hit). A cached instance still pays serializer cost on every hit and couples cache entries to code versions',
              'Serialized dicts compress better, and Redis requires values under 1MB',
            ],
            answer: 1,
            explanation:
              'Pickled model instances drag their prefetch caches and class references with them — entries balloon, and a deploy that renames a field turns cache reads into exceptions (or worse, quietly wrong objects) until the TTL clears them. Caching post-serialization also honors the mental model: the cache stores responses to repeated questions, and the question here is "what JSON does this endpoint return." The remaining per-request work is only the per-user progress query, by design.',
          },
          {
            question:
              "After the PgBouncer cutover, a background job that runs SET statement_timeout = '30s' before a batch, then executes several queries, starts behaving as if the timeout was never set — no error is raised. Why, and what does transaction pooling therefore rule out?",
            options: [
              'PgBouncer strips SET commands from the wire protocol for security',
              'SET is session-scoped state on ONE backend, but in transaction mode each subsequent statement may run on a different backend that never saw the SET — it applies silently to the wrong connection lifetime. Ruled out: session SET/search_path, session advisory locks, temp tables, LISTEN/NOTIFY, prepared statements — anything assuming one backend across transactions. SET LOCAL inside a transaction still works, because a transaction is pinned to one backend',
              'The timeout was set in milliseconds, so 30s was interpreted as 30ms and every query hit it',
            ],
            answer: 1,
            explanation:
              'The silence is the danger: the SET succeeds on whichever backend it landed on, later queries run un-timeboxed on other backends, and nothing errors. The rule that makes the gotcha list coherent: transaction mode guarantees backend affinity only WITHIN a transaction. So the fixes are SET LOCAL inside transaction.atomic(), per-user/per-database settings via ALTER ROLE, or cluster-wide config — never bare session SETs through the pooler.',
          },
          {
            question:
              'Infra asks you to size default_pool_size for the Postgres box (4 cores, 8GB). The fleet peaks at 240 client connections. A teammate proposes default_pool_size = 240 "so nothing ever queues." What is wrong, and what is the right basis for the number?',
            options: [
              'Nothing — the pool should match peak client count so no request waits',
              'Pool size should track how many queries the SERVER can usefully run at once — a small multiple of cores (≈ 20–25 here), bounded by max_connections. 240 backends on 4 cores recreates the original problem behind the pooler: hundreds of processes thrashing memory and scheduler, each query slower than if it had briefly queued. Client count is what max_client_conn absorbs; it should not leak into pool sizing',
              'default_pool_size must equal max_connections minus superuser slots, so 97',
            ],
            answer: 1,
            explanation:
              'The pooler’s value is the funnel: many cheap client connections, few expensive backends, and a queue between them. Throughput on a 4-core box is maximized when roughly cores-to-a-few-times-cores backends run back-to-back; beyond that, added backends only add contention. If the queue grows under real load, the signal you act on is p95 latency and SHOW POOLS wait times — and the answer might be a bigger box or better queries, not a bigger pool.',
          },
          {
            question:
              'A week later the DB is healthier but still warm, and the PM asks what to cache next. Two candidates: GET /api/books/?category=&language=&sort= (the list endpoint) and GET /api/me/progress/ (per-user). Which pays more, and why does per-user caching pay less?',
            options: [
              'Per-user progress — it is requested on every page load, so it is the hottest path',
              'The books list: its key space is small (category × language × sort × page — hundreds of combinations shared by ALL 20k users), so every entry is hit constantly and one cached value absorbs thousands of queries. me/progress has 20k distinct keys each hit by exactly one user — low hit ratio, cache memory spent on values read once or twice, and invalidation churn on every reading-event write. Shared-cardinality data is where caching pays',
              'Neither — after PgBouncer, additional caching cannot help',
            ],
            answer: 1,
            explanation:
              'Hit ratio is a function of key cardinality versus traffic concentration. The list endpoint is the same handful of answers served to everyone — the ideal cache shape, like the leaderboard. Per-user keys divide the same traffic across 20k keys, and this particular one is invalidated by the highest-write-rate table in the system (reading_events), so entries die faster than they are re-read. If me/progress is genuinely hot, the better lever is making the underlying query cheap (it is one indexed lookup after milestone 05) — not caching it. Cache what is shared; index what is personal.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
