# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
nvm use                  # Node >=24 required; reads .nvmrc
pnpm dev                 # dev server with Turbopack
pnpm build               # production build (type errors fail the build)
pnpm lint                # ESLint check
pnpm lint:fix            # ESLint auto-fix
pnpm format              # Prettier write
pnpm format:check        # Prettier check (CI)
pnpm type-check          # tsc --noEmit
ANALYZE=true pnpm build  # bundle analyzer
```

No test runner is configured yet.

## Architecture

Next.js 16 App Router project with two distinct halves:

1. **`app/learn/`** — a static, content-driven interactive lesson site (networking, databases, NoSQL, and a "Maktabah" capstone track). No backend; progress is tracked client-side in `localStorage`.
2. **`(practice)` route group / `features/sql-practice-hub/`** — a live SQL practice tool backed by a separate Django REST API, gated behind NextAuth credential login.

All source lives at the repo root — `@/*` is the import alias for the root.

### Lesson site (`app/learn/`)

- `app/layout.tsx` — root layout (JetBrains Mono + IBM Plex Sans fonts, dark theme)
- `app/page.tsx` — landing page with curriculum overview
- `app/learn/layout.tsx` — sidebar shell for all lessons
- `app/learn/<section>/<slug>/page.tsx` — one lesson per route (server components; interactivity lives in client components). Sections: `networking`, `databases`, `nosql`, `capstone`.
- `config/curriculum.ts` — single source of truth for sections/lessons/nav; add a lesson here first, `ready: false` shows it as "coming soon"
- `lib/progress.ts` — module-level external store (for `useSyncExternalStore`) persisting lesson visits, quiz results, and practice-lab completion to `localStorage`; sidebar and quiz components subscribe to it for live updates

**Lesson page pattern**: `LessonHeader` → `ConceptBlock` prose interleaved with interactives → `KeyTakeaways` → `Quiz` (5–6 scenario-based questions, not definition recall) → `LessonPager`. Animations use the `motion` package (`motion/react`); always respect `prefers-reduced-motion` (handled globally in `globals.css`).

**Components**

- `components/ui/` — shadcn/ui primitives (Button, Card, Dialog, Input, Badge, Separator)
- `components/features/learn/` — reusable lesson building blocks. Reuse these before creating new ones (sequence diagrams, OSI stack, binary/subnet explorers, header diagrams, B-tree/MVCC/transaction visualizers, firewall/NAT/tunnel sims, quiz, code block, prose structure components)
- `components/layout/` — `sidebar.tsx` (curriculum nav), `lesson-pager.tsx` (prev/next)

### SQL Practice Hub (`features/sql-practice-hub/`, `app/(practice)/practice/`, `app/login/`)

- `features/sql-practice-hub/auth.ts` — NextAuth config; `Credentials` provider calls the Django API's `/auth-token/` endpoint and stores the returned token on the JWT/session (`session.user.token`)
- `proxy.ts` (Next.js middleware) — redirects unauthenticated requests away from `/practice/:path*` to `/login`
- `features/sql-practice-hub/api-client.ts` — `server-only` module; every call reads the session token via `auth()` and sends `Authorization: Token <token>` to `SQL_PRACTICE_HUB_API_URL`. All data fetching for this feature goes through this client (or `actions.ts` for mutations) — never fetch the Django API directly from a component.
- `features/sql-practice-hub/types.ts` — shapes returned by the Django API (domains, topics, questions, sandbox run/submit results, progress, attempts)
- `features/sql-practice-hub/components/` — CodeMirror-based SQL editor, question list/filters/workspace, schema ERD dialog (built on `@xyflow/react` + `@dagrejs/dagre`), progress panel
- `features/sql-practice-hub/topic-lessons.ts` — maps practice-hub topics back to `app/learn` lesson slugs, so a question can link to its related lesson

The Django API contract lives with the backend. Local copies (`FRONTEND_API_GUIDE.md`, `SRS_SQL_Practice_Hub.md`) are gitignored — read them if present.

### Config & types (shared)

- `config/env.ts` — Zod-validated `process.env` (`SQL_PRACTICE_HUB_API_URL`, `AUTH_SECRET`, etc.); extend the schema here before adding new env vars, then import `env` from this file (never read `process.env` directly)
- `config/site.ts` — static site-wide constants
- `types/api.types.ts` — `ApiResponse<T>` and `ApiError` shared types
- `types/ui.types.ts` — shared UI prop types

## Skills

Use these skills when working in this project:

| Skill                         | Invoke                         | When to use                                                                       |
| ----------------------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| `vercel-react-best-practices` | `/vercel-react-best-practices` | React patterns, hooks, component design, performance in Next.js                   |
| `vercel-composition-patterns` | `/vercel-composition-patterns` | Component composition, layout patterns, Server vs Client Component decisions      |
| `ui-ux-pro-max`               | `/ui-ux-pro-max`               | UI/UX design, building or reviewing components, color/typography, shadcn/ui usage |

`ui-ux-pro-max` is a plugin skill — invoke it as `/ui-ux-pro-max` (not `/ui-ux-pro-max:ui-ux-pro-max`).

## Key Conventions

- **Filenames**: kebab-case enforced by ESLint (`unicorn/filename-case`)
- **Imports**: no relative paths outside the same folder — always use `@/` prefix; ESLint will warn on violations
- **Import order**: builtin → external → internal → sibling/parent → index (enforced, alphabetized)
- **Type imports**: must use `import type` for type-only imports (`@typescript-eslint/consistent-type-imports`)
- **React Compiler** is enabled — avoid patterns that break memoization assumptions (manual `useMemo`/`useCallback` wrapping for performance is usually unnecessary)
- Pre-commit hook runs ESLint + Prettier via lint-staged; fix lint before committing
