# Hissaab

> Shared trip expense tracking, smart debt simplification, and easy settlements.

Built with **React 19**, **Vite**, **Tailwind CSS v4**, **TypeScript**, and **Supabase**.

## Features

- ✈️ **Trip Workspaces:** Group expenses by trip with multi-currency support.
- 💸 **Flexible Expense Splitting:** Equal, percentage, custom shares, or exact amounts.
- ⚖️ **Smart Debt Simplification:** Automatic minimization of total transactions needed to settle up.
- 🤝 **Invite Codes & Passwordless Guest Join:** Seamlessly invite travelers via unique invite codes.
- 🔒 **Row-Level Security & Audit Trails:** Real-time immutable audit logging for all changes.
- 📱 **Mobile-First Design:** Responsive desktop/mobile UI with native feel.

## Tech Stack

- **Frontend:** React 19, React Router v8, TanStack Query v5, Tailwind CSS v4, Lucide Icons
- **Forms & Validation:** React Hook Form, Zod
- **Backend & Database:** Supabase (PostgreSQL, Row-Level Security, RPC Functions)
- **Testing:** Vitest, Testing Library, Playwright

## Getting Started

```bash
# Install dependencies
pnpm install

# Start development server
pnpm dev

# Run test suite
pnpm test

# Build for production
pnpm build
```

## Database migrations

The ordered files in `supabase/migrations/` are the authoritative database schema and upgrade path. Apply new schema changes as forward migrations and validate them on a fresh local stack with `pnpm exec supabase start` followed by `pnpm exec supabase db reset`. `combined.sql` is a historical reference only; it does not include all subsequent security fixes and must not be used to provision a database.

CI also runs the SQL security checks against a freshly reset local database. The authenticated browser fixture uses only the disposable local Supabase stack and creates its own verified accounts; no hosted project or secret is required.

For an upgrade rehearsal, use a disposable local stack and reset it to migration `20260820000023` with `pnpm exec supabase db reset --version 20260820000023`. Confirm that `supabase_migrations.schema_migrations` ends at that version before continuing; older CLI releases have had a conflicting `--version` flag. Seed a representative owner, member, trip, unequal expense and partial settlement, recording their IDs and amounts. Run `pnpm exec supabase migration up --local`, verify those rows and amounts remain unchanged, then run both files in `supabase/tests/` with `psql -X -v ON_ERROR_STOP=1` against the local database to check permissions. Finish with a fresh `pnpm exec supabase db reset` before other tests. This upgrade rehearsal has not yet been run in this environment and is not currently a CI gate.
