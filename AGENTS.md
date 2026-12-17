# Hissaab

React + Vite + Tailwind CSS v4 trip expense-sharing PWA backed by Supabase.

## Dev environment

- Node 22 + pnpm, Vite dev server on `$PORT` (default 8443 or 5173)
- Copy `.env.example` → `.env` and set `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` for the real backend
- Without `.env`, the app runs in **demo mode** — localStorage-based auth, no persistence
- The dev server runs with hot reload active

## Project structure

```
src/
  main.tsx              — entrypoint (React.StrictMode, renders App)
  app/                  — router, providers, auth guards, error boundary
  features/             — feature modules: auth/, trips/, expenses/, balances/, activity/, settings/, profile/
  layouts/              — AppLayout (signed-in shell), TripLayout (per-trip shell)
  components/           — shared UI: feedback/, navigation/
  screens/              — composed page-level views (TripDashboard)
  lib/                  — auth, supabase client, queryClient, network, currency, env, demo
  types/database.ts     — full Supabase Database type (tables, views, functions, enums)
index.html             — Vite HTML shell with Figma Make comment slots
```

## Key dependencies

- **React Router v8** — `createBrowserRouter`, lazy routes, guards as layout routes
- **@tanstack/react-query v5** — server state; `queryClient` from `src/lib/queryClient`
- **react-hook-form v7 + zod** — form state + schema validation
- **@supabase/supabase-js v2** — auth + PostgREST + RPC; typed via `Database` from `src/types/database.ts`
- **lucide-react** — icons
- **MSW v2** — API mocking for tests
- **Vitest v3 + @testing-library/react v16** — unit/integration tests (jsdom)
- **Playwright v1** — e2e tests (mobile iPhone 12 + desktop Chrome)

## Build & test commands

```bash
pnpm typecheck                                    # tsc --noEmit (CI: typecheck)
pnpm test                                         # vitest run (CI: test)
pnpm build                                        # vite build (CI: build)
pnpm budget                                       # check initial JS gzip size <= 262144 bytes from dist/index.html (CI: build)
pnpm exec playwright test e2e/flows.spec.ts       # browser flow tests (CI: e2e)
pnpm exec playwright test e2e/a11y.spec.ts        # axe accessibility tests (CI: axe)
pnpm test:e2e                                     # all Playwright tests (needs dev server or built preview)
pnpm verify                                       # typecheck + test + build + budget + e2e
pnpm format                                       # oxfmt (project formatter)
```

### Database & local Supabase CI checks

Requires Docker and `psql`:

```bash
# CI: db — start local Supabase, apply migrations, run SQL security/RLS tests, and stop
pnpm exec supabase start
pnpm exec supabase db reset
for test_file in supabase/tests/*.sql; do
  psql 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' -X -v ON_ERROR_STOP=1 -f "$test_file"
done
pnpm exec supabase stop --no-backup

# CI: local-supabase-e2e — authenticated Playwright fixture against local Supabase
pnpm exec supabase start
pnpm exec supabase db reset
eval "$(pnpm exec supabase status -o env)"
VITE_SUPABASE_URL="$API_URL" \
VITE_SUPABASE_ANON_KEY="$ANON_KEY" \
LOCAL_SUPABASE_SERVICE_KEY="$SERVICE_ROLE_KEY" \
LOCAL_SUPABASE_E2E=1 \
  pnpm exec playwright test e2e/local-supabase.spec.ts
pnpm exec supabase stop --no-backup
```

## Conventions

- Use ESM `import`/`export`. Use `.tsx` for React components, `.ts` for plain modules.
- Export components as **default exports**. Named exports only for hooks and utils.
- Route guards are layout routes: `<AuthGuard>`, `<GuestGuard>`, `<AdminGuard>`, `<TripGuard>`.
- Use the `@/*` path alias (resolves to `src/*`).
- All monetary values are in integer **minor units** (cents) — `amount_minor`, `net_minor`, etc.
- Supabase interaction goes through Postgres functions (RPC) — never direct table INSERT/UPDATE/DELETE from the client.
- Tailwind v4 uses `@theme` in `src/index.css` for custom design tokens — no `tailwind.config.*`.
- Use double quotes for strings containing apostrophes — an unescaped apostrophe in a single-quoted string breaks the build.

## Pitfalls

- `pnpm test:e2e` starts its own build+preview server unless `PLAYWRIGHT_BASE_URL` is set.
- The dev server uses `strictPort: true` on 8443 — it won't fallback if the port is taken.
- TypeScript `noEmit: true` — `tsc` is for typechecking only; Vite handles bundling.
- The Supabase `Database` type in `src/types/database.ts` is the source of truth for all table/function shapes. Keep it in sync with migrations.

<claude-mem-context>
# Memory Context

# [SplitPurse] recent context, 2026-08-22 6:15pm GMT+5:30

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 3 obs (782t read) | 96,621t work | 99% savings

### Aug 20, 2026
2360 11:21p ⚖️ App name "Splitpurse" under consideration
2362 " 🔵 SplitPurse has dual branding: "SplitPurse" in HTML, "TripSplit" in AppHeader and localStorage
2363 " 🔵 Name collision check: TripSum taken; RoamSum, TallyAway, EvenTrip, RoveSum, OweAway appear clear

Access 97k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>