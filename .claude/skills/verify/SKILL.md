---
name: verify
description: Check a change to Hissaab with its tests, build, browser flows and database security tests. Use after changing code, styles or migrations, and before calling work finished.
---

# Verify Hissaab

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e     # builds and serves the app itself, port 8443
```

Without a `.env` file the app runs in demo mode, which is enough for most interface work.

## Known failures

`main` was already failing on 24 December 2026, so compare with this instead of expecting green:

- Type check: 24 errors, mostly Supabase calls whose arguments are typed `undefined`.
- Unit tests: about 30 failures, mainly in the settlement, trip overview, trip layout and form tests.
- Browser tests: 2 accessibility failures for colour contrast on the sign-in and sample overview pages. Five others passed and one was skipped, in Chromium.

The build passed. Never add to these failures, and do not hide them by skipping tests. Remove this section once `main` is green.

## Migrations and security

Needs Docker. Start and reset a local Supabase, then run both files in `supabase/tests/` as the README describes:

```sh
pnpm exec supabase start && pnpm exec supabase db reset
```

These were not run when this file was written.

## By hand

Add an uneven expense, check that the balances add up to zero, and record a partial settlement. Check at phone width.

## Never

- Use a hosted Supabase project for tests.
- Provision from `combined.sql`. It is out of date.
