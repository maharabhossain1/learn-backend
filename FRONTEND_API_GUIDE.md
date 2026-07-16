# SQL Practice Hub — Frontend API Guide

Everything a frontend (Next.js or otherwise) needs to build against this backend: features as user stories, every endpoint, exact request/response shapes, auth, and TypeScript types. Every response shape below was captured live from the running API, not hand-written — copy-paste them straight into your frontend types.

**Base URL (local dev):** `http://localhost:8000/api/`
**Content-Type:** `application/json` for all POST bodies.
**CORS:** `http://localhost:3000` and `http://127.0.0.1:3000` are allowed by default (`CORS_ALLOWED_ORIGINS` in `config/settings/local.py`) — add your dev port there if different.

---

## 1. Authentication

Token-based. No JSON registration endpoint exists yet — create your user via `python manage.py createsuperuser` (or Django admin at `/admin/`) for now.

### `POST /api/auth-token/`

Not paginated, not authenticated (this is how you get authenticated).

**Request:**
```json
{ "username": "maharab", "password": "..." }
```

**Response — 200:**
```json
{ "token": "61b1cd2c17bb356b75865356a884910de72aa59a" }
```

**Response — 400 (bad credentials):**
```json
{ "non_field_errors": ["Unable to log in with provided credentials."] }
```

### Using the token

Every other endpoint requires this header:
```
Authorization: Token 61b1cd2c17bb356b75865356a884910de72aa59a
```

**Unauthenticated request behavior — important gotcha:** this API returns **403**, not 401, when no credentials are provided (a well-known DRF quirk: `SessionAuthentication` is listed before `TokenAuthentication` and doesn't set a `WWW-Authenticate` challenge header, so DRF falls back to 403). Don't branch your auth-redirect logic on 401 only.
```json
{ "detail": "Authentication credentials were not provided." }
```

### `GET /api/users/me/`

Current user's profile.

**Response — 200:**
```json
{ "username": "doc_snapshot3", "name": "", "url": "http://localhost/api/users/doc_snapshot3/" }
```

```ts
interface User {
  username: string;
  name: string;
  url: string;
}
```

---

## 2. Common conventions

### Pagination

Every list endpoint (`/domains/`, `/questions/`, `/topics/`, `/progress/attempts/`) is paginated (`PageNumberPagination`, page size 25). Use `?page=2` to page through.

```ts
interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
```

### Enums

```ts
type Difficulty = "basic" | "intermediate" | "advanced";
type Language = "sql" | "orm"; // "orm" is reserved for a future milestone — every question today is "sql"
type AttemptStatus = "run" | "pass" | "fail" | "error";
```

### Error shapes you'll actually see

| Status | When | Shape |
|---|---|---|
| 400 | Validation error (missing/invalid field) | `{"<field>": ["This field is required."]}` |
| 400 | SQL error from the sandbox (bad syntax, permission denied, etc.) | `{"error_type": "ProgrammingError", "message": "..."}` |
| 403 | No/invalid auth token | `{"detail": "Authentication credentials were not provided."}` |
| 404 | Object doesn't exist | `{"detail": "No Question matches the given query."}` |

---

## 3. Features (user stories)

### Feature: Browse domains and their schema

> As a user, I want to see the list of practice domains (e-commerce, healthcare, etc.) and explore a domain's tables/columns/foreign keys before I start answering questions in it.

**`GET /api/domains/`** — list all domains.

```json
{
  "count": 6,
  "next": null,
  "previous": null,
  "results": [
    { "id": 1, "name": "E-Commerce", "slug": "ecom", "schema_name": "ecom", "description": "" },
    { "id": 6, "name": "Financial Analytics", "slug": "fin", "schema_name": "fin", "description": "" }
  ]
}
```

```ts
interface Domain {
  id: number;
  name: string;
  slug: string;
  schema_name: string;
  description: string;
}
```

**`GET /api/domains/{slug}/`** — single domain, same shape as one item above.

**`GET /api/domains/{slug}/schema/`** — the actual table/column/FK structure for that domain. Cached server-side for 1 hour. This is what you'd feed into an ERD diagram component (React Flow, Mermaid, etc.) — `foreign_keys` already gives you the edges.

```json
{
  "tables": [
    {
      "name": "addresses",
      "columns": [
        { "name": "id", "data_type": "integer", "nullable": false },
        { "name": "customer_id", "data_type": "integer", "nullable": false }
      ],
      "foreign_keys": [
        { "column": "customer_id", "references_table": "customers", "references_column": "id" }
      ]
    }
  ]
}
```

```ts
interface SchemaColumn {
  name: string;
  data_type: string;
  nullable: boolean;
}
interface SchemaForeignKey {
  column: string;
  references_table: string;
  references_column: string;
}
interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
  foreign_keys: SchemaForeignKey[];
}
interface DomainSchema {
  tables: SchemaTable[];
}
```

---

### Feature: Browse and filter questions

> As a user, I want a LeetCode-style question list — filterable by domain, difficulty, and topic, with search — so I can pick what to practice.

**`GET /api/questions/`** — list, filterable via query params (combinable):

| Param | Example | Effect |
|---|---|---|
| `domain` | `?domain=ecom` | filters by domain slug |
| `difficulty` | `?difficulty=advanced` | `basic` \| `intermediate` \| `advanced` |
| `topic` | `?topic=window_functions` | filters by topic slug |
| `q` | `?q=customer` | case-insensitive title search |
| `page` | `?page=2` | pagination |

```json
{
  "count": 8,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 18,
      "slug": "ecom-18",
      "title": "Build a cohort analysis: group customers by the month they joined...",
      "domain": { "id": 1, "name": "E-Commerce", "slug": "ecom", "schema_name": "ecom", "description": "" },
      "difficulty": "advanced",
      "language": "sql",
      "topics": [
        { "id": 14, "name": "Cohort Analysis", "slug": "cohort_analysis" },
        { "id": 11, "name": "Cte", "slug": "cte" },
        { "id": 6, "name": "Date Time", "slug": "date_time" }
      ]
    }
  ]
}
```

**`GET /api/questions/{slug}/`** — detail view. Adds `prompt` and `hints`. **Never includes `expected_result` or `reference_solution`** — those stay server-side, by design, so the answer key can't leak through the API.

```json
{
  "id": 18,
  "slug": "ecom-18",
  "title": "Build a cohort analysis: ...",
  "domain": { "id": 1, "name": "E-Commerce", "slug": "ecom", "schema_name": "ecom", "description": "" },
  "difficulty": "advanced",
  "language": "sql",
  "topics": [ { "id": 14, "name": "Cohort Analysis", "slug": "cohort_analysis" } ],
  "prompt": "Build a cohort analysis: group customers by the month they joined, and show average orders per cohort in their first 3 months.",
  "hints": []
}
```

```ts
interface Topic {
  id: number;
  name: string;
  slug: string;
}
interface QuestionListItem {
  id: number;
  slug: string;
  title: string;
  domain: Domain;
  difficulty: Difficulty;
  language: Language;
  topics: Topic[];
}
interface QuestionDetail extends QuestionListItem {
  prompt: string;
  hints: string[];
}
```

**`GET /api/topics/`** and **`GET /api/topics/{slug}/`** — same `Topic` shape, for building a topic filter chip list. 20 canonical topics exist across all domains: `joins`, `aggregation`, `group_by`, `having`, `subqueries`, `correlated_subquery`, `cte`, `window_functions`, `ranking`, `running_totals`, `self_join`, `date_time`, `string_functions`, `case_when`, `null_handling`, `set_operations`, `deduplication`, `cohort_analysis`, `funnel_analysis`, `pivoting`.

---

### Feature: Write, run, and submit SQL

> As a user, I want to write SQL in an editor, hit "Run" to see results without it counting as an attempt, and hit "Submit" to check my answer and have it recorded.

Both endpoints take the same request body — `question_id` (from `QuestionListItem.id` / `QuestionDetail.id`, **not** the slug) and `sql` (the raw text from your editor, unmodified — don't schema-qualify table names, the server sets `search_path` for you).

```ts
interface SandboxRequest {
  question_id: number;
  sql: string;
}
```

**`POST /api/sandbox/run/`** — executes read-only, does **not** create an `Attempt` record. Use this for the "Run" button.

Request:
```json
{ "question_id": 18, "sql": "SELECT 1 AS x, NOW()::date AS today" }
```

Response — 200:
```json
{
  "columns": ["x", "today"],
  "rows": [[1, "2026-07-16"]],
  "duration_ms": 5.38
}
```

Response — 400 (any SQL error, including a rejected write):
```json
{ "error_type": "InternalError", "message": "cannot execute DROP TABLE in a read-only transaction" }
```

```ts
interface SandboxRunResult {
  columns: string[];
  rows: unknown[][]; // row-major; each inner array aligns positionally with `columns`
  duration_ms: number;
}
interface SandboxError {
  error_type: string;
  message: string;
}
```

**`POST /api/sandbox/submit/`** — executes the same way, diffs the result against the answer key, and **always** records an `Attempt` (status `pass` / `fail` / `error`). Use this for the "Submit" button.

Response — 200 (pass):
```json
{
  "status": "pass",
  "expected_row_count": 24,
  "actual_row_count": 24,
  "missing_rows": [],
  "unexpected_rows": []
}
```

On `fail`, `missing_rows` (rows the answer key has that you didn't return) and `unexpected_rows` (rows you returned that shouldn't be there) are populated — good for building a diff view. On a SQL error, the response is the same `SandboxError` shape as `/run/`, status 400, and the attempt is still recorded with `status: "error"`.

```ts
interface SandboxSubmitResult {
  status: AttemptStatus; // "pass" | "fail" (never "run"/"error" in a 200 response — those come back as SandboxError with a 400)
  expected_row_count: number;
  actual_row_count: number;
  missing_rows: unknown[][];
  unexpected_rows: unknown[][];
}
```

**Row ordering:** by default, row order doesn't matter for pass/fail (multiset comparison). A handful of questions require exact order (e.g. explicit `ORDER BY`/`LIMIT` questions) — that's server-side (`Question.require_order`), invisible to the frontend; you don't need to do anything differently.

---

### Feature: Track progress

> As a user, I want to see how many questions I've solved, my per-topic mastery, and my attempt history — overall and per-question.

**`GET /api/progress/`** — not paginated, single object.

```json
{
  "solved": 1,
  "attempted": 1,
  "total": 120,
  "topics": {
    "null_handling": { "name": "Null Handling", "solved": 0, "total": 14 },
    "ranking": { "name": "Ranking", "solved": 0, "total": 10 }
  }
}
```

```ts
interface TopicProgress {
  name: string;
  solved: number;
  total: number;
}
interface Progress {
  solved: number;
  attempted: number;
  total: number;
  topics: Record<string, TopicProgress>; // keyed by topic slug
}
```

**`GET /api/progress/attempts/`** — paginated attempt history, newest first. Optional `?question={slug}` to scope to one question (e.g. for a "your past attempts" panel on the question page).

```json
{
  "count": 1,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 8,
      "question": { "id": 18, "slug": "ecom-18", "title": "...", "domain": { "...": "..." }, "difficulty": "advanced", "language": "sql", "topics": [] },
      "submitted_sql": "WITH cohorts AS (...) SELECT ...",
      "status": "pass",
      "duration_ms": 2.61,
      "created_at": "2026-07-16T00:34:59.793732Z"
    }
  ]
}
```

```ts
interface Attempt {
  id: number;
  question: QuestionListItem;
  submitted_sql: string;
  status: AttemptStatus;
  duration_ms: number;
  created_at: string; // ISO 8601
}
```

---

## 4. Endpoint summary

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth-token/` | none | Get a token |
| GET | `/api/users/me/` | token | Current user |
| GET | `/api/domains/` | token | List domains |
| GET | `/api/domains/{slug}/` | token | Domain detail |
| GET | `/api/domains/{slug}/schema/` | token | Table/column/FK structure |
| GET | `/api/questions/` | token | List/filter questions |
| GET | `/api/questions/{slug}/` | token | Question detail (prompt, hints) |
| GET | `/api/topics/` | token | List topics |
| GET | `/api/topics/{slug}/` | token | Topic detail |
| POST | `/api/sandbox/run/` | token | Run SQL, no attempt recorded |
| POST | `/api/sandbox/submit/` | token | Run + grade SQL, attempt recorded |
| GET | `/api/progress/` | token | Solved/attempted counts + topic mastery |
| GET | `/api/progress/attempts/` | token | Attempt history |

Interactive schema browser (Swagger UI): `GET /api/docs/` (admin-only per `SPECTACULAR_SETTINGS.SERVE_PERMISSIONS`). Raw OpenAPI schema: `GET /api/schema/`. Note: the three plain `APIView`s (`sandbox/run`, `sandbox/submit`, `progress`) aren't auto-documented there — this file is the source of truth for those three.

---

## 5. What's intentionally not built yet

- No self-serve JSON registration/signup flow — single-user assumption for now, admin creates accounts.
- No `tables_used` hint per question — the frontend is expected to show the full domain schema (via `/api/domains/{slug}/schema/`) alongside every question, not a narrowed-down subset.
- `language: "orm"` exists in the type but no question currently uses it, and there's no ORM execution endpoint — reserved for a future milestone with its own (much stricter) sandboxing model.
