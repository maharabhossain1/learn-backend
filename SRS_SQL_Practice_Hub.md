# Software Requirements Specification (SRS)
## SQL Practice Hub

**Version:** 1.0
**Status:** Draft — ready for project scaffolding
**Owner:** Maharab Hossain Opi
**Source data:** `data-analysis-learning` repo (6 Postgres schemas, `init/*.sql`, `questions/*.md`, `PRACTICE_QUESTIONS.md`)

---

## 1. Introduction

### 1.1 Purpose

This document specifies requirements for **SQL Practice Hub**, a self-hosted, LeetCode-style web application for practicing SQL against realistic, multi-domain database schemas. It replaces the current workflow (Docker + `psql` + reading markdown question files) with a browser-based editor, schema explorer, and automated answer validation.

### 1.2 Scope

In scope:
- A local-first web app (Docker Compose) with a Django/DRF backend and a Next.js frontend.
- Reuse of the existing 6 schemas (`ecom`, `hc`, `wa`, `proc`, `gmt`, `fin`) as the initial question domains.
- A read-only SQL sandbox for executing arbitrary user queries safely.
- A question bank seeded from the existing `questions/*.md` files, extensible via an "Add Schema" / "Add Question" flow.
- Correctness-based answer validation (result-set diff). Query-plan/optimization assertions are explicitly **out of scope for v1** (see §1.3).
- Per-user progress tracking (solved/attempted, streaks, topic mastery), even for a single-user deployment.

Out of scope (v1):
- Multi-tenant / hosted SaaS deployment.
- Query-plan assertions (`EXPLAIN ANALYZE`-based grading) — noted as a v2 candidate.
- Non-Postgres engines (MySQL, SQLite, etc.).
- Real-time multiplayer/competitive modes.

### 1.3 Deferred decisions (v2 candidates)

| Item | v1 behavior | v2 candidate |
|---|---|---|
| Answer validation | Result-set diff only | Add `EXPLAIN ANALYZE` plan assertions (e.g. "must use index scan") per question |
| Deployment | Single local Docker Compose, single user | Multi-user auth, hosted deployment |
| Schemas | The existing 6 domains | User-uploaded "bring your own schema" from a company-like SQL dump |

### 1.4 Definitions

| Term | Meaning |
|---|---|
| Domain | One of the 6 business schemas (e.g. `ecom`, `hc`) |
| Question | A single practice problem tied to one domain, with a prompt and an expected result |
| Sandbox role | A Postgres role with `SELECT`-only grants used to execute user-submitted SQL |
| Attempt | One run or submit action by a user against a question |
| Topic | A cross-cutting tag (e.g. `window_functions`, `n_plus_one`, `cte`) independent of domain |

### 1.5 References

- Current repo: `data-analysis-learning/init/0N_*.sql`, `questions/0N_*.md`, `PRACTICE_QUESTIONS.md`, `docs/*.md`
- GTAF cookiecutter-django convention (existing GTAF backend repos) for Django project layout

---

## 2. Overall Description

### 2.1 Product perspective

SQL Practice Hub is a standalone project (new repo, e.g. `sql-practice-hub`), independent of `data-analysis-learning`. It **consumes** the schemas and question content from that repo as seed data but does not depend on it at runtime — once imported, the practice DB and question bank are self-contained.

### 2.2 Product functions (summary)

1. Browse domains and their schemas (tables, columns, FKs) without leaving the app.
2. Browse/filter questions by domain, difficulty, and topic tag.
3. Write SQL in an in-browser editor, run it, see results instantly.
4. Submit an answer; get pass/fail based on result-set comparison against the expected output.
5. Track solved/attempted state and topic-level progress over time.
6. Add new domains (schema + seed data) and new questions without code changes.

### 2.3 User classes

- **Primary user (v1):** Maharab, single local user, no auth complexity required but modeled as a real `User` for parity with production systems.
- **Future users (v2):** Additional individuals if the tool is shared; would need auth/session separation.

### 2.4 Operating environment

- Local machine, Docker Desktop, macOS (per current environment).
- Postgres 15+ (matches current `docker-compose.yml`), Django 5.x, Next.js 14+, Node 24 LTS (per user's global Node convention).

### 2.5 Constraints

- User-submitted SQL must **never** be able to mutate data or schema. Enforced at the DB role level, not just application logic (defense in depth: read-only role + statement timeout + `search_path` locked to the question's domain schema).
- Must run fully offline/local — no external services required for core functionality.

---

## 3. System Architecture

```
sql-practice-hub/
├── docker-compose.local.yml        # postgres + django + frontend
├── backend/
│   ├── config/
│   │   └── settings/
│   │       ├── base.py
│   │       ├── local.py
│   │       └── production.py       # stubbed for future use, not wired to infra
│   ├── sql_practice_hub/
│   │   ├── domains/                # Domain model, schema introspection
│   │   │   ├── models.py           # Domain(name, schema_name, description)
│   │   │   ├── services.py         # information_schema introspection
│   │   │   └── api.py
│   │   ├── questions/              # Question, Topic models + import script
│   │   │   ├── models.py           # Question, Topic, QuestionTopic (M2M)
│   │   │   ├── management/commands/import_questions.py
│   │   │   └── api.py
│   │   ├── sandbox/                # query execution + validation
│   │   │   ├── executor.py         # read-only connection, timeout, search_path lock
│   │   │   ├── validator.py        # result-set diff (order-insensitive multiset)
│   │   │   └── api.py              # POST /run, POST /submit
│   │   ├── progress/               # Attempt, per-user solved state
│   │   │   ├── models.py           # Attempt(user, question, status, submitted_sql, ran_at)
│   │   │   └── api.py
│   │   └── users/                  # thin User model (email, name)
│   └── manage.py
├── frontend/
│   ├── app/
│   │   ├── domains/[slug]/         # schema browser: tables, columns, FKs
│   │   ├── questions/              # filterable question list
│   │   ├── questions/[id]/         # editor + run/submit + result table
│   │   └── progress/               # solved/unsolved dashboard, topic mastery
│   ├── components/
│   │   ├── editor/                 # Monaco SQL editor wrapper
│   │   ├── schema-browser/
│   │   └── results-table/
│   └── lib/api-client.ts
└── seed/
    ├── schemas/                    # copied from data-analysis-learning/init/*.sql
    └── questions/                  # copied + restructured from questions/*.md
```

### 3.1 Data flow — running a query

1. Frontend sends `{question_id, sql}` to `POST /api/sandbox/run`.
2. Backend resolves the question's `Domain`, opens a connection **as the sandbox role**, sets `SET search_path TO <schema>`, sets `statement_timeout` (e.g. 5s).
3. Executes the user's SQL as-is (no rewriting) inside a `READ ONLY` transaction.
4. Returns `{columns, rows, duration_ms}` or a structured error (`{error_type, message}`).
5. `POST /api/sandbox/submit` does the same, then diffs the result against `question.expected_result` and records an `Attempt`.

### 3.2 Security model

- Dedicated Postgres role `sandbox_ro`: `GRANT SELECT ON ALL TABLES IN SCHEMA <each domain> TO sandbox_ro;` — no `INSERT`/`UPDATE`/`DELETE`/`CREATE`/`DROP` grants anywhere, no superuser.
- Every sandbox query wrapped in `BEGIN TRANSACTION READ ONLY; ... ROLLBACK;` as a second layer.
- `statement_timeout` set per-session to prevent runaway queries (e.g. accidental cross join on large tables).
- Basic static check rejects obvious multi-statement injection (`;` followed by non-whitespace) before it ever reaches Postgres — defense in depth, not the primary control.

---

## 4. Functional Requirements

### FR-1 Domain & Schema Browser
- FR-1.1 System shall list all `Domain` records (name, description, table count).
- FR-1.2 System shall introspect `information_schema.tables`/`columns`/`key_column_usage` for a domain's schema and render tables, columns (name, type, nullable), and foreign keys.
- FR-1.3 Schema metadata shall be cached (e.g. 1 hour) and invalidated on new-domain import, not queried live on every page load.

### FR-2 Question Bank
- FR-2.1 `Question` shall have: `domain` (FK), `title`, `prompt` (markdown), `difficulty` (Basic/Intermediate/Advanced), `expected_result` (JSON: columns + rows), `topics` (M2M to `Topic`), `hints` (ordered list, optional), `reference_solution` (optional, hidden from user by default).
- FR-2.2 System shall provide a management command `import_questions` that parses `questions/*.md` + `PRACTICE_QUESTIONS.md` from the source repo and creates `Question` rows, deriving `expected_result` by running the reference query against seeded data at import time.
- FR-2.3 Users shall filter questions by domain, difficulty, and topic; combinable filters (e.g. `ecom` + `Advanced` + `window_functions`).
- FR-2.4 Users shall search questions by title/keyword.

### FR-3 Sandbox Execution
- FR-3.1 `POST /api/sandbox/run` executes arbitrary read-only SQL scoped to the question's domain and returns rows + timing.
- FR-3.2 `POST /api/sandbox/submit` executes the SQL, diffs against `expected_result` (order-insensitive by default; order-sensitive if the question sets `require_order=true`, e.g. for `ORDER BY`/`LIMIT` questions), and returns `pass`/`fail` + row-level diff on failure.
- FR-3.3 System shall enforce a statement timeout (default 5s, configurable per question for known-expensive ones) and a max row return cap (e.g. 1000) to protect the UI.
- FR-3.4 System shall surface Postgres errors (syntax errors, unknown columns) verbatim in the UI, not swallow them.

### FR-4 Progress Tracking
- FR-4.1 Every run/submit shall create an `Attempt` record (user, question, sql text, status, timestamp).
- FR-4.2 System shall expose per-question status: Unattempted / Attempted / Solved.
- FR-4.3 System shall expose per-topic mastery: `solved / total` per `Topic`.
- FR-4.4 System shall show a solve streak (consecutive days with ≥1 `Solved` attempt).

### FR-5 Domain/Question Authoring (extensibility)
- FR-5.1 System shall support adding a new `Domain` by pointing at a SQL file (schema + seed data); on import, the file runs against a fresh schema and `Domain` + cached metadata are created.
- FR-5.2 System shall support creating a `Question` via API/admin without redeploying code (Django admin is sufficient for v1 — no custom authoring UI required).

---

## 5. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Performance | Query run/submit round-trip < 2s for queries under the timeout; schema browser loads < 500ms from cache |
| Security | Sandbox connection uses a role with `SELECT`-only grants; no write path exists from the sandbox execution code path |
| Reliability | A malformed/expensive user query must never take down the shared Postgres connection pool — use a dedicated, small connection pool for sandbox execution, separate from the app's own ORM pool |
| Usability | SQL editor supports syntax highlighting, keyboard run-shortcut (Cmd+Enter), and persists the user's last-typed query per question across reloads (local storage is sufficient for v1) |
| Portability | Entire stack runs via `docker compose up` with no external service dependencies |
| Maintainability | Adding a domain or question requires no backend code changes — data-only via management command or admin |

---

## 6. Data Model (core entities)

```
Domain
  id, name, schema_name, description, created_at

Topic
  id, name, slug

Question
  id, domain_id (FK Domain), title, slug, prompt (markdown),
  difficulty (enum: basic|intermediate|advanced),
  expected_result (jsonb: {columns: [...], rows: [[...]]}),
  require_order (bool, default false),
  hints (jsonb: [str]), reference_solution (text, nullable),
  created_at

QuestionTopic (M2M through table)
  question_id, topic_id

User
  id, email, name, created_at

Attempt
  id, user_id (FK User), question_id (FK Question),
  submitted_sql (text), status (enum: run|pass|fail|error),
  duration_ms, created_at
```

---

## 7. API Surface (v1)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/domains/` | List domains |
| GET | `/api/domains/:slug/schema/` | Tables/columns/FKs for a domain |
| GET | `/api/questions/?domain=&difficulty=&topic=&q=` | List/filter questions |
| GET | `/api/questions/:id/` | Question detail (prompt, hints, topics) |
| POST | `/api/sandbox/run/` | `{question_id, sql}` → `{columns, rows, duration_ms}` or error |
| POST | `/api/sandbox/submit/` | `{question_id, sql}` → `{status, diff?}` + records `Attempt` |
| GET | `/api/progress/` | Solved/attempted counts, topic mastery, streak |
| GET | `/api/progress/attempts/?question=` | Attempt history for a question |

---

## 8. Milestones / Build Order

1. **M1 — Foundation**: Django project (cookiecutter-django layout) + Postgres in Docker + sandbox role + domain models seeded from `data-analysis-learning/init/*.sql`.
2. **M2 — Schema Browser**: `information_schema` introspection API + Next.js schema browser page.
3. **M3 — Question Bank**: `Question`/`Topic` models + `import_questions` command parsing existing `questions/*.md`.
4. **M4 — Sandbox**: `/run` and `/submit` endpoints, Monaco editor page, result-set diff validator.
5. **M5 — Progress**: `Attempt` model, progress dashboard, streaks, topic mastery.
6. **M6 — Authoring polish**: Django admin for questions, "Add Domain" import flow.
7. **v2 backlog**: query-plan assertions, multi-user auth, hosted deployment.

---

## 9. Acceptance Criteria (v1 done-when)

- [ ] All 6 existing domains are browsable with correct table/column/FK metadata.
- [ ] All questions from `PRACTICE_QUESTIONS.md` exist as `Question` rows with a validated `expected_result`.
- [ ] A user can run and submit SQL for any question and get correct pass/fail feedback.
- [ ] A destructive statement (`DROP TABLE`, `DELETE`, `UPDATE`) submitted through the sandbox fails at the DB permission level, not just app validation.
- [ ] Progress dashboard shows accurate solved/attempted counts and a topic breakdown.
- [ ] `docker compose up` brings up the full stack (Postgres + Django + Next.js) with no manual steps beyond `import_questions` seeding.
