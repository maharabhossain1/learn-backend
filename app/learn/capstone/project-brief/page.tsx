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
  title: 'Capstone 00 — The Project Brief',
  description:
    'Meet Maktabah — the product, the team, the traffic story — and close Ticket 0: a docker-compose dev environment with Postgres 16, PgBouncer, Redis, and a Django 5 + DRF skeleton with observability wired in from day one.',
};

export default function ProjectBriefPage() {
  return (
    <article>
      <LessonHeader
        section="Capstone · 00"
        title="The Project Brief"
        intro="Welcome aboard. I'm your PM, and for the next ten milestones you're the backend engineer on Maktabah — a public reading platform for Islamic books: Quran translations, hadith collections, classical texts. We're in private beta with a few hundred readers, the roadmap has a launch on it, and today your job is Ticket 0: stand up the dev environment every later ticket assumes. It's a small codebase with real problems — every milestone is a situation you'll hit in production someday."
      />

      <ConceptBlock title="The ticket">
        <p>
          <strong>Ticket 0 — Dev environment.</strong>{' '}
          <em>
            As the engineer joining Maktabah, I want a reproducible local environment that mirrors
            what we&apos;ll run in production, so that every measurement I take in later milestones
            is taken against the real stack — Postgres behind a pooler, with query statistics on
            from the first commit.
          </em>
        </p>
        <p>Acceptance criteria:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            A <code>docker-compose.yml</code> running <strong>PostgreSQL 16</strong>,{' '}
            <strong>PgBouncer</strong>, and <strong>Redis</strong>, with a named volume so data
            survives restarts.
          </li>
          <li>
            A <strong>Django 5 + Django REST Framework</strong> project skeleton with a single app
            named <code>library</code> — all Maktabah models and views will live there.
          </li>
          <li>
            <code>pg_stat_statements</code> preloaded via <code>shared_preload_libraries</code> and
            enabled with <code>CREATE EXTENSION</code> — verified with a live query against the
            view.
          </li>
          <li>
            A <code>GET /healthz</code> endpoint that runs a real query through the app&apos;s
            configured connection, proving <strong>app → PgBouncer → Postgres</strong> connectivity
            end to end.
          </li>
          <li>A README with the exact commands to bring the stack up, migrate, and hit healthz.</li>
        </ul>
        <p>
          Constraint: the Django <code>DATABASES</code> setting must point at{' '}
          <strong>PgBouncer, not Postgres directly</strong>. If the app talks to port 5432, the
          ticket is not done — more on why below.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The product: what Maktabah is">
        <p>
          Maktabah lets anyone read books online, chapter by chapter. Registered users track reading
          progress and daily streaks, bookmark chapters with private notes, review books with a 1–5
          rating, and vote on other people&apos;s reviews so the best ones float to the top.
          There&apos;s a leaderboard of top readers by time read, and search across titles and
          authors that tolerates typos — a lot of our readers transliterate Arabic names, and no two
          people spell &quot;Sahih al-Bukhari&quot; the same way.
        </p>
        <p>
          The workload shape matters more than the feature list:{' '}
          <strong>roughly 95% of traffic is reads</strong>. People read far more than they review,
          vote, or bookmark. The one write-heavy path is reading telemetry — the client periodically
          reports &quot;user X read chapter Y for Z seconds&quot;, and those events pile up into an
          append-only table that will dwarf everything else. By milestone 03 you&apos;ll seed it
          with 5 million rows; by milestone 09 the projection is 100 million a year. A read-heavy
          product with one relentless write stream: that tension drives most of the interesting
          decisions in this project.
        </p>
        <p>
          I&apos;ll be straight with you about scope. This is not a microservices maze — it&apos;s
          one Django service, one Postgres, a cache, and a pooler. Small codebase, real problems.
          N+1 storms, drifting vote counts, a launch-day traffic spike, a live migration on a 5M-row
          table — each milestone is a ticket you could plausibly be handed at work, and the skills
          transfer one-to-one.
        </p>
      </ConceptBlock>

      <ConceptBlock title="How the capstone works">
        <p>
          Ten milestones, each written as a ticket: user story, acceptance criteria, constraints.
          You build Maktabah <strong>in your own repo</strong>, on your own machine — these pages
          are the ticket queue, not the codebase. Each milestone&apos;s <strong>The work</strong>{' '}
          section breaks the ticket into ordered tasks; the hidden solutions are the answer key. The
          one rule that makes this worth your time:{' '}
          <strong>attempt every task before revealing anything</strong>. Struggling with an EXPLAIN
          plan for twenty minutes teaches you more than reading ten of them. Reveal the hint when
          stuck, the solution to compare — never to skip.
        </p>
        <p>
          Every milestone is the applied layer over specific lessons. The roadmap, with what each
          one proves and where to brush up first:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>00 — The Project Brief</strong> (you are here): the environment, the pooler, and
            observability from commit one · brush up:{' '}
            <Link href="/learn/databases/postgres-architecture" className="text-primary underline">
              Postgres Architecture
            </Link>
          </li>
          <li>
            <strong>01 — Schema &amp; Models</strong>: design 7 tables from product requirements and
            defend every constraint ·{' '}
            <Link href="/learn/databases/schema-design" className="text-primary underline">
              Schema Design
            </Link>
          </li>
          <li>
            <strong>02 — Seed Data &amp; Naive Endpoints</strong>: 5M rows and a working API — slow
            on purpose, so later wins are measurable ·{' '}
            <Link href="/learn/databases/sql-foundations" className="text-primary underline">
              SQL Foundations
            </Link>
          </li>
          <li>
            <strong>03 — The N+1 Audit</strong>: every endpoint gets a budget of 5 SQL queries; find
            and fix every N+1 ·{' '}
            <Link href="/learn/databases/orm-patterns" className="text-primary underline">
              ORM Patterns
            </Link>
          </li>
          <li>
            <strong>04 — Indexing &amp; EXPLAIN</strong>: pg_stat_statements triage, index strategy,
            trigram search, p95 under 50ms ·{' '}
            <Link href="/learn/databases/indexing" className="text-primary underline">
              Indexing
            </Link>
          </li>
          <li>
            <strong>05 — Races &amp; Transactions</strong>: vote counts drift and streaks
            double-count under concurrency; fix the races ·{' '}
            <Link href="/learn/databases/transactions-isolation" className="text-primary underline">
              Transactions &amp; Isolation
            </Link>
          </li>
          <li>
            <strong>06 — Caching &amp; Connection Pooling</strong>: launch day brings 40× traffic;
            cache-aside, stampedes, and PgBouncer under pressure ·{' '}
            <Link href="/learn/databases/scaling" className="text-primary underline">
              Scaling Databases
            </Link>
          </li>
          <li>
            <strong>07 — Zero-Downtime Migration</strong>: change a 5M-row table while it serves
            traffic — expand/contract and backfills ·{' '}
            <Link href="/learn/databases/migrations" className="text-primary underline">
              Migrations
            </Link>
          </li>
          <li>
            <strong>08 — Replication &amp; Durability</strong>: a read replica, the stale-read bug
            it causes, and durability decisions per workload ·{' '}
            <Link href="/learn/databases/replication-ha" className="text-primary underline">
              Replication &amp; HA
            </Link>
          </li>
          <li>
            <strong>09 — Partition or Go Polyglot</strong>: 100M events/year projected — partition
            Postgres, then decide honestly whether MongoDB earns a seat ·{' '}
            <Link href="/learn/nosql/sql-vs-nosql" className="text-primary underline">
              SQL vs NoSQL
            </Link>
          </li>
        </ul>
      </ConceptBlock>

      <ConceptBlock title="The API contract">
        <p>
          This is the product&apos;s entire API surface, agreed with the frontend team. It is the
          contract for the whole project — every milestone builds, breaks, or speeds up something on
          this list, and the paths never change. Pin it somewhere visible:
        </p>
        <CodeBlock
          code={`# Maktabah API surface — the contract for all 10 milestones

GET    /api/books/?category=&language=&sort=rating|recent
       paginated list; each item includes avg_rating + review_count

GET    /api/books/{id}/
       detail + chapter list + (if authenticated) caller's progress %

GET    /api/books/{id}/reviews/?sort=top|recent
       reviews with author username + has_voted flag for the caller

POST   /api/reviews/
POST   /api/reviews/{id}/vote/
DELETE /api/reviews/{id}/vote/

POST   /api/reading-events/
       client sends chapter_id, seconds_read — may be retried!

GET    /api/me/progress/
GET    /api/me/streak/

GET    /api/leaderboard/?period=week|month
       top readers by seconds read

GET    /api/search/?q=
       books by title/author, typo-tolerant`}
          language="plaintext"
          className="mt-3"
        />
        <p>
          Read it with a suspicious eye and you can already see where the bodies are buried.
          &quot;Each item includes avg_rating + review_count&quot; on a paginated list is an N+1
          invitation. &quot;May be retried!&quot; on <code>POST /api/reading-events/</code> is an
          idempotency problem waiting for milestone 05. &quot;Top readers by seconds read&quot; is
          an aggregation over the biggest table in the system. None of that is your problem today —
          but notice how much of a system&apos;s fate is legible in its API contract before a line
          of code exists.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The traffic story — and why observability starts today">
        <p>
          Right now we&apos;re a private beta: a few hundred readers, single-digit requests per
          second. You could serve this from SQLite on a laptop. So why does Ticket 0 demand a
          connection pooler and query statistics? Because the roadmap says a large Islamic app
          directory has agreed to feature us — and when that goes live (milestone 06), traffic jumps
          roughly <strong>40×</strong> in an afternoon. Spoiler from that future incident report:
          homepage p95 goes from 60ms to 4 seconds.
        </p>
        <p>
          Two lessons from every launch-day war story, applied preemptively. First:{' '}
          <strong>you cannot fix what you didn&apos;t measure</strong>. When the spike hits, the
          only way to know which query is drowning you is <code>pg_stat_statements</code> — and it
          only knows about queries run <em>since it was enabled</em>. Enable it on day one and every
          future milestone gets a baseline for free: you&apos;ll watch the naive endpoints of
          milestone 02 show up as the top offenders in milestone 04, with numbers, not vibes.
          Second: <strong>the pieces you add under pressure are the ones that break</strong>. Wiring
          PgBouncer in on launch day — new component, new failure modes, production on fire — is how
          outages compound. Wiring it in today, when nothing depends on it, costs one compose
          service and buys you months of the app already speaking to the pooler by the time it
          matters. That&apos;s also why the stack runs in Docker: your laptop, my laptop, CI, and
          production all run the same Postgres 16 with the same config, so a measurement taken
          locally means something.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Who listens where — the ports you'll type for the next ten milestones"
        columns={['Service', 'Port', 'Role']}
        rows={[
          [
            'Postgres 16',
            '5432 (inside the compose network)',
            'System of record. Only PgBouncer and your psql sessions talk to it directly.',
          ],
          [
            'PgBouncer',
            '6432',
            "The app's database. Django's DATABASES points here — always, starting now.",
          ],
          ['Redis 7', '6379', 'Idle until milestone 06 — then it absorbs launch-day reads.'],
          ['Django dev server', '8000', 'The API. /healthz proves the whole chain works.'],
        ]}
      />

      <KeyTakeaways
        points={[
          'Maktabah is a read-heavy (~95%) reading platform with one relentless write stream: reading_events, headed for 100M rows/year. That shape drives every design decision in the capstone.',
          'The capstone is a ticket queue, not a tutorial: attempt every task in your own repo before revealing solutions — the hidden solutions are an answer key, not a shortcut.',
          'The API contract is fixed from day one. You can read future incidents straight off it: per-item aggregates on lists, retried POSTs, leaderboards over the biggest table.',
          'Observability is cheapest before you need it: pg_stat_statements only records queries run after it was enabled, so day one is the only time it costs nothing.',
          "The app talks to PgBouncer (6432), never Postgres (5432) — adding the pooler now, under zero load, means it's boring old infrastructure by the time launch-day traffic needs it.",
          'Docker-compose is about parity, not convenience: local, CI, and production run the same Postgres 16 with the same flags, so local measurements transfer.',
        ]}
      />

      <PracticeLab
        title="The work"
        intro="Ticket 0, broken into tasks. Do them in order in your own repo — each one assumes the previous. Reveal hints when stuck, solutions to compare."
        exercises={[
          {
            prompt:
              'Write the docker-compose.yml: Postgres 16 with pg_stat_statements preloaded via command flags, PgBouncer in transaction-pooling mode in front of it, and Redis 7. Include the PgBouncer config. Bring the stack up and confirm all three containers are healthy.',
            hint: 'shared_preload_libraries cannot be set with CREATE EXTENSION or SET — it must be in the server command line (or postgresql.conf) at startup. Override the container command with postgres -c flags. For PgBouncer, the edoburu/pgbouncer image configures itself from environment variables; set POOL_MODE=transaction.',
            solution:
              '# docker-compose.yml\nservices:\n  postgres:\n    image: postgres:16\n    command:\n      - "postgres"\n      - "-c"\n      - "shared_preload_libraries=pg_stat_statements"\n      - "-c"\n      - "pg_stat_statements.track=all"\n    environment:\n      POSTGRES_DB: maktabah\n      POSTGRES_USER: maktabah\n      POSTGRES_PASSWORD: maktabah\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n    ports:\n      - "5432:5432"   # for psql from your laptop; the app never uses this\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U maktabah -d maktabah"]\n      interval: 5s\n      timeout: 3s\n      retries: 10\n\n  pgbouncer:\n    image: edoburu/pgbouncer:latest\n    environment:\n      DB_HOST: postgres\n      DB_NAME: maktabah\n      DB_USER: maktabah\n      DB_PASSWORD: maktabah\n      POOL_MODE: transaction\n      MAX_CLIENT_CONN: 500\n      DEFAULT_POOL_SIZE: 20\n      AUTH_TYPE: scram-sha-256\n    ports:\n      - "6432:5432"   # host 6432 -> pgbouncer\'s listen port\n    depends_on:\n      postgres:\n        condition: service_healthy\n\n  redis:\n    image: redis:7\n    ports:\n      - "6379:6379"\n\nvolumes:\n  pgdata:\n\n# The env vars above generate the equivalent of this pgbouncer.ini:\n#   [databases]\n#   maktabah = host=postgres port=5432 dbname=maktabah\n#   [pgbouncer]\n#   listen_addr = 0.0.0.0\n#   listen_port = 5432\n#   pool_mode = transaction\n#   max_client_conn = 500\n#   default_pool_size = 20\n#   auth_type = scram-sha-256\n# ...and a userlist.txt entry for maktabah.\n\n# Bring it up and verify:\n#   docker compose up -d\n#   docker compose ps          # all three Up, postgres healthy\n#   psql "host=localhost port=6432 user=maktabah dbname=maktabah" -c "SELECT 1;"',
            explanation:
              "The command override is the critical line: pg_stat_statements is a preloaded shared library, and preloading only happens at server start — no restart-free path exists. POOL_MODE=transaction is what lets 500 client connections share 20 real ones: a server connection is borrowed per transaction, not per client session. A senior interviewer would probe next: what breaks in transaction mode? Session state — SET commands, advisory locks, and server-side cursors don't survive across transactions, which is exactly why the Django settings in the next task disable server-side cursors.",
          },
          {
            prompt:
              'Scaffold the Django 5 + DRF project: project named config, app named library, with DATABASES pointing at PgBouncer on port 6432 (not Postgres on 5432). Account for transaction pooling in the settings. Run the initial migrate through the stack.',
            hint: 'django-admin startproject, then startapp library. In DATABASES, HOST is the pgbouncer service (or localhost from outside compose) and PORT is 6432. Transaction pooling breaks server-side cursors — Django has a setting for that. What should CONN_MAX_AGE be when a pooler already owns connection reuse?',
            solution:
              "# with uv (pip works identically):\nuv init maktabah && cd maktabah\nuv add \"django>=5.0\" djangorestframework psycopg[binary]\nuv run django-admin startproject config .\nuv run python manage.py startapp library\n\n# config/settings.py\nINSTALLED_APPS = [\n    'django.contrib.admin',\n    'django.contrib.auth',\n    'django.contrib.contenttypes',\n    'django.contrib.sessions',\n    'django.contrib.messages',\n    'django.contrib.staticfiles',\n    'rest_framework',\n    'rest_framework.authtoken',\n    'library',\n]\n\nDATABASES = {\n    'default': {\n        'ENGINE': 'django.db.backends.postgresql',\n        'NAME': 'maktabah',\n        'USER': 'maktabah',\n        'PASSWORD': 'maktabah',\n        'HOST': 'localhost',   # 'pgbouncer' if Django itself runs in compose\n        'PORT': '6432',        # PgBouncer — never 5432\n        # PgBouncer transaction pooling: server-side cursors would be\n        # created on one server connection and fetched on another.\n        'DISABLE_SERVER_SIDE_CURSORS': True,\n        # PgBouncer owns connection reuse; Django should hand back promptly.\n        'CONN_MAX_AGE': 0,\n    }\n}\n\nREST_FRAMEWORK = {\n    'DEFAULT_AUTHENTICATION_CLASSES': [\n        'rest_framework.authentication.TokenAuthentication',\n        'rest_framework.authentication.SessionAuthentication',\n    ],\n}\n\n# prove the whole chain with the first migration:\nuv run python manage.py migrate\n# ...applies django + authtoken migrations through PgBouncer",
            explanation:
              'Two settings encode the PgBouncer contract. DISABLE_SERVER_SIDE_CURSORS matters because QuerySet.iterator() uses named cursors, which are session state — in transaction mode the cursor can vanish between fetches, producing errors that only appear under load. CONN_MAX_AGE=0 avoids double pooling: persistent Django connections would pin PgBouncer client slots while idle. The probe question: why not just raise Postgres max_connections instead of pooling? Because each Postgres connection is a full OS process (~a few MB and scheduler overhead each) — 500 of them competing is slower than 20 busy ones, which is the whole PgBouncer thesis.',
          },
          {
            prompt:
              'Enable pg_stat_statements and prove it works: create the extension, run a few queries, then query the view for the top statements by total execution time. Also demonstrate what happens if the library was not preloaded.',
            setup:
              '-- connect through the pooler, like the app does:\n-- psql "host=localhost port=6432 user=maktabah dbname=maktabah"',
            hint: 'CREATE EXTENSION makes the view exist; shared_preload_libraries makes it collect. You need both, and they fail in different ways when missing.',
            solution:
              'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;\n\n-- generate some traffic:\nSELECT count(*) FROM django_migrations;\nSELECT 42;\n\n-- top statements by total time:\nSELECT\n    calls,\n    round(total_exec_time::numeric, 2) AS total_ms,\n    round(mean_exec_time::numeric, 2)  AS mean_ms,\n    rows,\n    left(query, 60) AS query\nFROM pg_stat_statements\nORDER BY total_exec_time DESC\nLIMIT 10;\n\n-- failure modes, so you recognize them later:\n-- 1. Extension created but library NOT preloaded:\n--    ERROR: pg_stat_statements must be loaded via "shared_preload_libraries"\n--    (raised when you query the view)\n-- 2. Library preloaded but CREATE EXTENSION never run:\n--    ERROR: relation "pg_stat_statements" does not exist\n\n-- reset the counters (you\'ll do this before every measurement\n-- session in milestones 03-04):\nSELECT pg_stat_statements_reset();',
            explanation:
              'The two-part setup trips everyone once: the shared library hooks into the executor to collect timings (must load at server start), while the extension merely creates the SQL view over that data. Queries are normalized — SELECT * FROM books WHERE id = 1 and id = 2 aggregate into one row with $1 — which is what makes the view a triage tool rather than a log. From milestone 04 on, your ritual is: reset, exercise an endpoint, sort by total_exec_time. Interviewer probe: why sort by total time instead of mean? A 5ms query called 100,000 times costs more than a 2s query called 10 times — total time finds the real bill.',
          },
          {
            prompt:
              'Build GET /healthz: it must run a real round-trip query through the Django connection (app → PgBouncer → Postgres) and return JSON. It should fail loudly — 503, not 200 — when the database is unreachable. Verify both states: hit it with the stack up, then stop Postgres and hit it again.',
            hint: 'from django.db import connection, then cursor.execute("SELECT 1") inside a try/except. Keep it unauthenticated — load balancers and uptime checks will call it. Wire it in the root urls.py, outside /api/.',
            solution:
              "# library/views.py\nfrom django.db import connection\nfrom django.http import JsonResponse\n\n\ndef healthz(request):\n    try:\n        with connection.cursor() as cursor:\n            cursor.execute('SELECT 1')\n            cursor.fetchone()\n    except Exception as exc:\n        return JsonResponse(\n            {'status': 'unhealthy', 'database': str(exc)},\n            status=503,\n        )\n    return JsonResponse({'status': 'ok', 'database': 'ok'})\n\n\n# config/urls.py\nfrom django.contrib import admin\nfrom django.urls import path\n\nfrom library.views import healthz\n\nurlpatterns = [\n    path('admin/', admin.site.urls),\n    path('healthz', healthz),\n]\n\n# verify both states:\n#   uv run python manage.py runserver\n#   curl -s localhost:8000/healthz          -> {\"status\": \"ok\", ...}\n#   docker compose stop postgres\n#   curl -s -o /dev/null -w '%{http_code}' localhost:8000/healthz  -> 503\n#   docker compose start postgres",
            explanation:
              "SELECT 1 through connection.cursor() is deliberately minimal but honest: it exercises the exact path every real request takes — Django's connection handling, PgBouncer's pool checkout, a Postgres executor round-trip. A healthz that returns 200 without touching the database is a liveness check wearing a readiness check's badge, and it's how load balancers keep routing traffic to an app whose database is down. Probe: should healthz check Redis too? Once something user-facing depends on Redis (milestone 06), yes — report each dependency separately so a degraded cache doesn't read as a dead app.",
          },
          {
            prompt:
              'Finish the ticket: create a superuser, wire up DRF token auth (the frontend team will authenticate with tokens), issue yourself a token, and prove an authenticated request works. Then write the README run-book.',
            hint: "rest_framework.authtoken is an app with its own migration. drf's obtain_auth_token view gives you a login endpoint for free. The README should be copy-paste runnable by someone who cloned the repo five minutes ago.",
            solution:
              '# create the superuser:\nuv run python manage.py createsuperuser\n#   username: admin / email: admin@maktabah.dev / password: ...\n\n# config/urls.py — add the token endpoint:\nfrom rest_framework.authtoken.views import obtain_auth_token\n\nurlpatterns = [\n    path(\'admin/\', admin.site.urls),\n    path(\'healthz\', healthz),\n    path(\'api/auth/token/\', obtain_auth_token),\n]\n\n# issue + use a token:\n#   curl -s -X POST localhost:8000/api/auth/token/ \\\n#     -d \'username=admin&password=...\'\n#   -> {"token": "9944b09199c62b..."}\n#   curl -s localhost:8000/api/... -H \'Authorization: Token 9944b09...\'\n\n# README.md\n## Maktabah — dev environment\n#\n# ### Run\n# ```\n# docker compose up -d          # postgres 16 + pgbouncer + redis\n# uv run python manage.py migrate\n# uv run python manage.py createsuperuser\n# uv run python manage.py runserver\n# ```\n#\n# ### Verify\n# ```\n# curl localhost:8000/healthz   # {"status": "ok", "database": "ok"}\n# ```\n#\n# ### Ports\n# | service   | port | note                          |\n# |-----------|------|-------------------------------|\n# | postgres  | 5432 | psql/debugging only           |\n# | pgbouncer | 6432 | what the app connects to      |\n# | redis     | 6379 | unused until milestone 06     |\n# | django    | 8000 | API + /healthz                |',
            explanation:
              "Token auth now means milestone 02's endpoints can distinguish authenticated callers from day one — the books detail endpoint needs the caller's progress %, and reviews need a has_voted flag, both per-user. The README table earns its keep the first time you absent-mindedly point psql at 6432 and wonder why SHOW pool_mode works but \\d doesn't — you're talking to PgBouncer's admin-ish surface, not Postgres. Probe: why tokens over sessions for this API? The frontend is a separate origin and mobile clients are coming; a static token per user is the simplest thing that works, and swapping to JWT later is a settings change, not a schema change.",
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              "In the ticket review, a teammate pushes back: 'We have 200 beta users. PgBouncer is premature — add it when we actually need it.' What's the strongest counter?",
            options: [
              'PgBouncer makes every query faster, so the beta benefits immediately',
              'Adding it later means introducing a new component with new failure modes (transaction-mode session-state limits, auth passthrough) during the traffic spike that made it necessary — the worst possible moment; adding it now costs one compose service while nothing is at stake',
              "Postgres can't accept more than 100 connections, so the app won't work without a pooler",
            ],
            answer: 1,
            explanation:
              "PgBouncer doesn't speed up individual queries, and Postgres would handle beta-scale connections fine — options A and C oversell it. The real argument is about when you pay the integration cost. Transaction pooling has sharp edges (server-side cursors, SET commands, prepared statements) that surface only under real load; discovering them on launch day with production down is how one incident becomes three. Wired in today, the app has been speaking to the pooler for months by the time it matters.",
          },
          {
            question:
              "Why does Ticket 0 insist on pg_stat_statements before a single feature exists, rather than adding it 'when we have slow queries'?",
            options: [
              'It only records queries run after it was enabled — enable it at commit one and every future milestone has a baseline; enable it during an incident and you start blind, with empty statistics, while production burns',
              'It must be installed before any tables are created or it cannot track them',
              'CREATE EXTENSION requires an empty database',
            ],
            answer: 0,
            explanation:
              "Options B and C are false — the extension tracks any query against any table from the moment it's active. The real reason is temporal: statistics accumulate from enablement, and requiring a server restart (shared_preload_libraries) makes mid-incident enablement doubly painful — you'd restart a struggling database to install the tool for diagnosing why it's struggling, and then wait for fresh data. Observability is nearly free before you need it and maximally expensive at the moment you do.",
          },
          {
            question:
              "A teammate suggests skipping Docker: 'Everyone installs Postgres with brew, it's faster.' What's the strongest argument for compose in this project specifically?",
            options: [
              'Docker is faster than a native Postgres install',
              'Homebrew Postgres cannot load extensions like pg_stat_statements',
              'Parity: milestones 03–09 are measurement-driven — query plans and p95 latencies against a specific Postgres 16 with specific flags. A brew Postgres on a different version, without shared_preload_libraries, silently invalidates those baselines; compose pins the exact server, flags, and topology (app → PgBouncer → Postgres) for everyone',
            ],
            answer: 2,
            explanation:
              'Docker is not faster (A), and brew Postgres loads extensions fine (B). The capstone-specific argument is that its core loop is measure → change → re-measure. That loop only means something if the database under test is identical run to run — same version, same preloaded libraries, same pooler in the path. Compose makes the whole topology a versioned file in the repo instead of tribal setup knowledge.',
          },
          {
            question:
              "Your DATABASES setting has PORT: '5432'. migrate succeeds, /healthz returns ok, everything works. Is the ticket done?",
            options: [
              'Yes — connectivity is proven end to end, which is what the acceptance criteria ask for',
              'No — the app is talking straight to Postgres, bypassing PgBouncer entirely. Everything works, which is exactly the problem: nothing exercises the pooler, so transaction-pooling incompatibilities stay hidden until the day you actually need the pool',
              'No — port 5432 is reserved for replication traffic',
            ],
            answer: 1,
            explanation:
              'This is the port-of-call trap: 5432 is Postgres, 6432 is PgBouncer, and both accept the same credentials and speak the same protocol, so a wrong port fails silently — by succeeding. The acceptance criterion was app → PgBouncer → Postgres, and the whole point of day-one pooling is that months of development traffic shake out session-state bugs (cursors, SET, prepared statements) for free. Quick check: connect and run SHOW port; through each — or stop the pgbouncer container and see whether the app notices.',
          },
          {
            question:
              'You set shared_preload_libraries=pg_stat_statements in a psql session with SET, get an error, then try ALTER SYSTEM instead — it succeeds. But pg_stat_statements still errors when queried. Why?',
            options: [
              'ALTER SYSTEM writes the setting but shared_preload_libraries only takes effect at server start — the library must be loaded into the postmaster before backends fork; you must restart Postgres (which is why Ticket 0 bakes it into the container command instead)',
              'ALTER SYSTEM only affects new databases, not existing ones',
              'You also need to add it to session_preload_libraries',
            ],
            answer: 0,
            explanation:
              "shared_preload_libraries is a postmaster-startup parameter: the library hooks into shared memory and the executor when the server process boots, which no running system can do retroactively — SET fails immediately, and ALTER SYSTEM merely persists the value for the next restart. Putting the flag in the compose command makes the container's very first boot correct, so no one ever has to remember the restart. The same restart-required class includes max_connections — worth knowing before you're tuning one live.",
          },
          {
            question:
              "The frontend dev asks: 'For local testing, which port do I actually hit for what?' Which answer is right?",
            options: [
              'API on 8000, database debugging with psql on 5432, and 6432 only if you specifically want to observe the app path through PgBouncer; Redis on 6379 does nothing until milestone 06',
              'Everything goes through 6432 — PgBouncer proxies the API, the database, and Redis',
              'API on 5432, database on 8000',
            ],
            answer: 0,
            explanation:
              'PgBouncer speaks only the Postgres wire protocol — it cannot proxy HTTP or Redis. The clean mental model: 8000 is the product (HTTP), 6432 is the database as the app sees it, 5432 is the database as an operator sees it (psql, dumps, EXPLAIN sessions), 6379 is the cache-in-waiting. Knowing which door is which sounds trivial until milestone 04, when an EXPLAIN taken through the wrong path or against the wrong server makes you chase a phantom regression.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
