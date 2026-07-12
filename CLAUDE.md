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

Next.js 16 App Router project. All source lives at the repo root — `@/*` is the import alias for the root.

**What this project is**: an interactive learning website for backend engineering. Lessons are visual and interactive (animated packet diagrams, clickable OSI layers, bit-flipping IP explorer) — not walls of text. Dark developer theme: slate background, green accent (`#22C55E`), JetBrains Mono headings + IBM Plex Sans body.

**Routing**

- `app/layout.tsx` — root layout (JetBrains Mono + IBM Plex Sans fonts, dark theme)
- `app/page.tsx` — landing page with curriculum overview
- `app/learn/layout.tsx` — sidebar shell for all lessons
- `app/learn/networking/<slug>/page.tsx` — one lesson per route (server components; interactivity lives in client components)
- `config/curriculum.ts` — single source of truth for sections/lessons/nav; add a lesson here first, `ready: false` shows it as "coming soon"

**Components**

- `components/ui/` — shadcn/ui primitives (Button, Card, Dialog, Input, Badge, Separator)
- `components/features/learn/` — reusable lesson building blocks. Reuse these before creating new ones:
  - `sequence-player.tsx` — animated packet-exchange diagram (used for TCP/TLS/UDP handshakes; works for any client↔server message flow)
  - `osi-stack.tsx` — interactive OSI layers + encapsulation animation
  - `binary-ip.tsx` — clickable-bit IP/CIDR explorer
  - `header-diagram.tsx` — clickable protocol-header layout (32 bits per row; used for IPv4/TCP/UDP headers)
  - `quiz.tsx` — "Check yourself" multiple-choice quiz with instant feedback; every lesson ends with one
  - `lesson-header.tsx`, `concept-block.tsx`, `key-takeaways.tsx`, `compare-table.tsx` — lesson prose structure
- `components/layout/` — `sidebar.tsx` (curriculum nav), `lesson-pager.tsx` (prev/next)

**Lesson page pattern**: `LessonHeader` → `ConceptBlock` prose interleaved with interactives → `KeyTakeaways` → `Quiz` (5–6 scenario-based questions, not definition recall) → `LessonPager`. Animations use the `motion` package (`motion/react`); always respect `prefers-reduced-motion` (handled globally in `globals.css`).

**Config & types**

- `config/env.ts` — Zod-validated `process.env`; extend the schema here before adding new env vars, then import `env` from this file (never read `process.env` directly)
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
