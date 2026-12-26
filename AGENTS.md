# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository. Read it
before changing code. For the runtime design, data flow and database model, see
[docs/architecture.md](docs/architecture.md); for setup, see
[README.md](README.md).

## What IdeaPick is

IdeaPick turns a founder's skills, interests or problem into researched product
opportunities, then helps them validate and execute one. It runs live at
`https://app.ideapick.app` as a public prototype.

| Feature | What happens | Entry points |
| --- | --- | --- |
| Brainstorm | OpenAI writes search queries, Tavily finds competitors, OpenAI returns 3 grounded ideas. Streams NDJSON. | `app/api/generate`, `hooks/use-research.ts` |
| Validate | Collects real complaints (Reddit via PullPush, web, X, App Store reviews), clusters them into pain themes, scores the idea, finds competitors, builds an action plan and opportunity gap. Streams NDJSON. | `app/api/validate`, `services/validate-*.service.ts`, `lib/evidence/` |
| Refine | Rewrites an idea from a user instruction. | `app/api/refine` |
| Roadmap | Editable dependency graph (React Flow + dagre), expandable node by node. | `app/api/roadmap`, `components/roadmap/` |
| Workspace | Task board, tweet/Reddit drafts and the roadmap for one idea, synced to Supabase. | `app/workspace/`, `hooks/use-workspace-sync.ts` |
| Onboarding | Collects interests and constraints, proposes ideas, quick validation. Sign-in only. | `app/onboarding/`, `app/api/explore-ideas`, `app/api/quick-validate` |

### Guests, limits and the AI switch

- Signed-out visitors can use a subset of the AI routes. The list is
  `PUBLIC_API_ROUTES` in `middleware.ts`; everything else under `/api/` needs a
  Supabase session.
- Every AI route resolves its caller with `resolveCaller` (`lib/api/caller.ts`):
  a user id when signed in, `ip:<address>` otherwise.
- Limits live in `LIMITS` (`lib/rate-limit.ts`) and are applied with
  `checkCallerLimits` (`lib/supabase/auth.ts`) **after** the body validates, so
  bad requests never use quota. Guests also draw from one shared daily budget
  (`GUEST_DAILY_BUDGET`).
- `AI_DISABLED=true` makes middleware answer every API route except
  `/api/health` with `503 AI_DISABLED` (`lib/ai-flag.ts`). Changing it needs a
  redeploy.
- `GET /api/health` runs one DB query; a daily Vercel cron calls it with
  `CRON_SECRET` so the free Supabase project does not pause. Keep it cheap and
  never put it behind auth or the AI switch.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 +
shadcn/ui (Radix) · Framer Motion · Zustand · TanStack Query · Supabase (auth +
Postgres with RLS) · OpenAI · Tavily · Upstash Redis (rate limits) · Zod ·
Pino · Vitest · pnpm. Hosted on Vercel.

## Commands

```bash
pnpm install
pnpm dev              # http://localhost:3000
pnpm test             # Vitest, once
pnpm exec tsc --noEmit
pnpm lint             # must report 0 errors
pnpm build
```

`pnpm build` and route modules need env vars at import time. For a local build
without real services, placeholders work:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=x \
OPENAI_API_KEY=x UPSTASH_REDIS_REST_URL=https://example.upstash.io UPSTASH_REDIS_REST_TOKEN=x \
pnpm build
```

Env vars are documented in `.env.example` and the README. Production values
live in Vercel and are stored as Sensitive, so `vercel env pull` cannot read
them. Never commit `.env*` files (except `.env.example`) or print secrets.

## Repository layout

```text
app/                 Pages, layouts and route handlers (app/api/*)
components/          UI by feature (validate/, workspace/, roadmap/, ...); ui/ holds primitives
context/             Auth provider and the long-running validation runner
hooks/               TanStack Query hooks and workflow orchestration
services/            AI workflows, browser API clients; services/db/ for Supabase access
stores/              Zustand stores
lib/                 Shared infrastructure: supabase/, schemas/, errors/, evidence/,
                     discovery/, validate/, rate limits, logger, OpenAI client
prompts/             OpenAI prompt builders, pure functions
types/               Shared TypeScript contracts, re-exported from types/index.ts
supabase/migrations/ Schema and RLS policies, applied in numeric order
docs/                Architecture
```

Dependency direction: components → hooks/context → services → external systems.
Route handlers authenticate, rate-limit, validate input and delegate to services.

## Conventions

### General

- One file, one responsibility. If a file is hard to read, split it.
- Readability over cleverness. No "temporary" hacks.
- Delete unused code, components and exports instead of leaving them.
- Comments only when the code cannot say it, or to stop a future edit from
  breaking something non-obvious. No comments that restate code or narrate a change.

### TypeScript

- Strict mode; no `any`, no `@ts-ignore`.
- Shared types in `types/`; use `z.infer<typeof Schema>` instead of duplicating a type.
- `import type` for type-only imports. `interface` for object shapes, `type` for
  unions and transformations.

### Naming

| Kind | Convention | Example |
| --- | --- | --- |
| Components | PascalCase | `AuthForm.tsx` |
| Hooks | `use-` kebab-case | `use-generations.ts` |
| Stores | kebab-case `.store.ts` | `research.store.ts` |
| Services | kebab-case `.service.ts`; DB access `.db.ts` | `validate-evidence.service.ts` |
| Types | kebab-case `.types.ts` | `idea.types.ts` |
| lib / utils | kebab-case | `validate-input.ts` |
| Tests | next to the file, `.test.ts` | `rate-limit.test.ts` |
| Constants | UPPER_CASE values | `PRODUCT_TYPE_OPTIONS` |

### Components

- Named exports only. Pages and layouts are the exception (Next requires `export default`).
- `'use client'` only when needed. Props typed with an `interface`.
- No business logic, API or database calls in components; put them in hooks or services.
- No nested component definitions in one file; extract deep JSX into subcomponents.
- Style with Tailwind and CSS variables (`--text-1` … `--text-4`, `--brand-color`);
  never hard-code colors. Use `cn()` to merge classes and CVA for variants.
- The React Compiler lint rules apply: don't call `setState` synchronously in an
  effect (derive the value, or use the store-previous-value pattern), and don't
  read refs during render. Use `useIsClient` for browser-only reads.

### Hooks and state

- Hooks orchestrate: they call `useQuery`/`useMutation`, compose other hooks
  and transform data. Server data goes through TanStack Query, not `useState` + `useEffect`.
- Query keys come from the factories in `lib/api-keys.ts` and are scoped by `userId`.
- Mutations don't retry automatically and invalidate the queries they affect.
  When a page hydrates from a cached row, update that row in `onMutate`.
- Zustand stores are named `use*Store`, persist with `partialize`, and use
  storage keys `ideapick:<feature>`. Browser-persisted data is not keyed by user:
  `services/local-user-data.service.ts` clears it when the account changes.

### API routes (`app/api/`)

1. Resolve the caller: `resolveCaller(req)`, or `requireAuth()` for sign-in-only routes.
2. Parse and validate input with the Zod schemas in `lib/schemas/` or the
   validators in `lib/validate-input.ts`.
3. Apply limits with `checkCallerLimits(caller, LIMITS.<route>)`.
4. Delegate to a service; return JSON, or stream with `ndjsonResponse`.
5. Throw `AppError` factories (`validation` 400, `authRequired` 401, `forbidden`
   403, `notFound` 404, `lengthRequired` 411, `payloadTooLarge` 413,
   `rateLimit` 429, `ai`/`invalidAiResponse`/`internal` 500, `aiDisabled` 503).
   Middleware rejections use the same `{ status, code, message, data }` body. Wrap JSON handlers in `withErrorHandling`; streaming
   routes use `toErrorResponse` before the stream starts.

A new guest-capable route must be added to `PUBLIC_API_ROUTES` and get guest
limits in `LIMITS`. A new non-AI route must be excluded from the AI switch in `middleware.ts`.

### AI calls

- Use the shared client and model: `openai` and `AI_MODEL` from `lib/openai.ts`
  (`OPENAI_MODEL`, default `gpt-4o-mini`). Never hard-code a model name.
- Prompts are pure functions in `prompts/`.
- Request JSON output, parse inside `try/catch`, validate with Zod, and throw
  `AppError.invalidAiResponse()` on bad output.
- Temperature around 0.4 for structured output, 0.7 for creative output.
- Outbound fetches (Tavily, iTunes, PullPush) need a timeout
  (`EXTERNAL_FETCH_TIMEOUT_MS`) and must log failures instead of swallowing them.

### Database (Supabase)

- Server code uses `lib/supabase/server.ts`, browser code `lib/supabase/client.ts`.
- Every table has row-level security scoped to `auth.uid() = user_id`. Keep it
  that way in new migrations.
- Schema changes go in a new numbered file in `supabase/migrations/`; never edit
  an applied migration.
- DB reads return `null` or `[]` on failure; writes throw `AppError`.

### Logging

Pino (`lib/logger.ts`) on the server only. No `console.log` in production code,
and never import the logger into client code.

## Testing

- Vitest, `environment: node`. Tests sit next to the code as `*.test.ts`.
- Cover pure logic: evidence processing, scoring, prompt formatters, schemas,
  stores, rate-limit and caller logic. Mock Upstash and Supabase (see
  `lib/supabase/auth.test.ts`).
- Before a commit: `pnpm test`, `pnpm exec tsc --noEmit` and `pnpm lint` pass.
  Run `pnpm build` when touching routes, middleware or config.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <summary in imperative mood, lower case, no period>

<optional body: why the change was needed and anything non-obvious>
```

**Types**

| Type | Use for |
| --- | --- |
| `feat` | A new user-facing capability |
| `fix` | A bug fix |
| `refactor` | A code change that neither fixes a bug nor adds a feature |
| `perf` | A performance improvement |
| `test` | Adding or fixing tests only |
| `docs` | Documentation only |
| `design` | Visual or UX changes without new behaviour |
| `security` | Hardening that is not a plain bug fix |
| `chore` | Tooling, dependencies, config, housekeeping |

**Scopes** name the feature area: `validate`, `generate`, `roadmap`,
`workspace`, `history`, `auth`, `guest`, `search`, `onboarding`, `sidebar`,
`ui`, `hooks`. Omit the scope when a change spans several areas.

Examples from this repo:

```text
feat(validate): add buy signals and opportunity-gap block
fix(search): log failed Tavily responses instead of failing silently
feat(guest): allow one brainstorm and one validation per day
```

- One logical change per commit; keep the summary under about 72 characters.
- Use the body to explain *why*, not to list files.
- Mark breaking changes with `!` after the type/scope and a `BREAKING CHANGE:` footer.

## Branches and pull requests

- Never commit to `main` directly. Branch with a short kebab-case name
  (`guest-no-workspace`, `ai-kill-switch`) and open a PR.
- PR description: why, what changed, how it was tested, and anything left for
  the reviewer or the deploy (env vars, migrations, dashboard settings).
- Vercel builds a preview for every PR. Previews sit behind Vercel
  Authentication; use `vercel curl` to call them.
- Only a human merges. Merging to `main` deploys production.

## Things to be careful with

- **Production data and services are shared.** Previews use the same Supabase,
  Upstash and API keys as production. Don't create test accounts or rows
  there without asking.
- **AI calls cost money.** Avoid loops of real generate/validate calls; one
  guest run per IP per day is all production allows anyway.
- **Env var changes need a redeploy** to take effect.
- **Free tiers go dormant.** Supabase pauses after about a week idle (the cron
  prevents it). Upstash and Tavily keys have been lost to inactivity before. If
  everything 401s or DNS fails, check the services before the code.
