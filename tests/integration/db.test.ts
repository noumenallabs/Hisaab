import { describe, it, expect } from "vitest"
import fs from "node:fs"
import path from "node:path"

// Static verification that migrations contain required RLS/policies per spec §10
// Executable database checks are run separately against the disposable local stack in CI.

const migDir = path.resolve("supabase/migrations")
const migFiles = fs.existsSync(migDir)
  ? fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
  : []
const combined = migFiles
  .map((f) => fs.readFileSync(path.resolve(migDir, f), "utf-8"))
  .join("\n")

describe("DB migration static checks", () => {
  it("has enums", () => {
    expect(combined).toContain("create type public.trip_role")
    expect(combined).toContain("create type public.trip_status")
    expect(combined).toContain("create type public.expense_category")
    expect(combined).toContain("create type public.audit_action")
  })
  it("has tables", () => {
    for (const t of ["profiles","trips","trip_members","trip_invites","expenses","expense_payers","expense_splits","settlements","audit_logs"]) {
      expect(combined).toContain(`create table if not exists public.${t}`)
    }
  })
  it("enables RLS on all public tables", () => {
    for (const t of ["profiles","trips","trip_members","trip_invites","expenses","expense_payers","expense_splits","settlements","audit_logs"]) {
      expect(combined).toContain(`alter table public.${t} enable row level security`)
    }
  })
  it("has authorization helpers", () => {
    expect(combined).toContain("is_trip_member")
    expect(combined).toContain("is_trip_owner")
    expect(combined).toContain("is_trip_writable")
    expect(combined).toContain("is_platform_admin")
  })
  it("has required RPCs", () => {
    for (const fn of ["create_trip","join_trip_by_code","save_expense","soft_delete_expense","restore_expense","record_settlement","get_trip_balances","list_trip_invites","create_trip_invite","revoke_trip_invite","resolve_invite_code"]) {
      expect(combined.toLowerCase()).toContain(fn)
    }
  })
  it("no client direct writes to audit_logs", () => {
    expect(combined).toContain("audit_logs")
    // audit_logs has no insert policy for anon/authenticated — only via RPC
    expect(combined).not.toMatch(/create policy.*audit_logs.*for insert/i)
  })
  it("has storage buckets documented", () => {
    expect(combined.toLowerCase()).toContain("avatars")
    expect(combined.toLowerCase()).toContain("receipts")
  })
  it("update_trip supports start_date, end_date, base_currency with expense lock and dynamic changed_fields", () => {
    const latestMig = fs.readFileSync(
      path.resolve(migDir, "20260822000025_trip_edit_and_self_leave.sql"),
      "utf-8",
    )
    expect(latestMig).toContain("array['name', 'destination', 'start_date', 'end_date', 'base_currency']")
    expect(latestMig).toContain("v_end_date < v_start_date")
    expect(latestMig).toContain("public.currency_metadata")
    expect(latestMig).toContain("currency_locked_expenses_exist")
    expect(latestMig).toContain("v_changed_fields")
    expect(latestMig).not.toContain("array['name']")
  })
  it("remove_trip_member permits self-leave on active and settled trips while keeping archived, LAST_OWNER, and MEMBER_HAS_BALANCE guards", () => {
    const latestMig = fs.readFileSync(
      path.resolve(migDir, "20260822000025_trip_edit_and_self_leave.sql"),
      "utf-8",
    )
    expect(latestMig).toContain("v_is_self := (p_user_id = auth.uid())")
    expect(latestMig).toContain("v_status not in ('active', 'settled')")
    expect(latestMig).toContain("TRIP_ARCHIVED")
    expect(latestMig).toContain("LAST_OWNER")
    expect(latestMig).toContain("MEMBER_HAS_BALANCE")
  })
})

// Live DB checks — one real security assertion that fails the build on regression
// Runs when Supabase env is present; otherwise skipped.
// Phase 0 gate: at least one executable RLS proof, not expect(true).
// Uses 20s timeout to tolerate cold-start latency on remote Supabase.
describe.skipIf(process.env.LOCAL_SUPABASE_E2E !== "1")("DB live RLS - executable", () => {
  it("anon cannot insert into audit_logs and cannot read trips without membership", async () => {
    const { createClient } = await import("@supabase/supabase-js")
    const url = process.env.VITE_SUPABASE_URL!
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY!
    const endpoint = new URL(url)
    if (endpoint.protocol !== "http:" || endpoint.hostname !== "127.0.0.1" || endpoint.port !== "54321") throw new Error("Local Supabase required")
    const anon = createClient(url, anonKey)

    try {
      // 1. Direct insert into audit_logs must be denied (no insert policy; only RPCs may write)
      const { error: auditErr } = await anon.from("audit_logs").insert({
        trip_id: "00000000-0000-0000-0000-000000000000",
        actor_user_id: "00000000-0000-0000-0000-000000000000",
        entity_type: "trip",
        entity_id: "00000000-0000-0000-0000-000000000000",
        action: "create",
        request_id: "00000000-0000-0000-0000-000000000000",
      } as any)
      // Must fail with RLS/policy error, not succeed
      expect(auditErr).not.toBeNull()
      expect(auditErr?.message ?? "").toMatch(/row-level security|policy|permission|not allowed|restrict/i)

      // 2. Unauthenticated select on trips must return 0 rows (RLS: is_trip_member fails)
      const { data: trips, error: selErr } = await anon.from("trips").select("id").limit(1)
      if (selErr) {
        expect(selErr.message).toMatch(/row-level security|policy|permission/i)
      } else {
        expect(Array.isArray(trips)).toBe(true)
        expect(trips?.length ?? 0).toBe(0)
      }
    } catch (err: any) {
      throw err
    }
  }, 20000)

  it("update_trip enforces date and currency guards and remove_trip_member permits self-leave on active and settled trips", async () => {
    const { createClient } = await import("@supabase/supabase-js")
    const url = process.env.VITE_SUPABASE_URL!
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY!
    const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY!
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

    const suffix = crypto.randomUUID().slice(0, 8)
    const password = "TestPassword123!"
    const ownerEmail = `owner-${suffix}@example.com`
    const memberEmail = `member-${suffix}@example.com`

    const { data: ownerCreated, error: ownerErr } = await admin.auth.admin.createUser({
      email: ownerEmail,
      password,
      email_confirm: true,
      user_metadata: { name: "Owner Test" },
    })
    expect(ownerErr).toBeNull()
    const { data: memberCreated, error: memberErr } = await admin.auth.admin.createUser({
      email: memberEmail,
      password,
      email_confirm: true,
      user_metadata: { name: "Member Test" },
    })
    expect(memberErr).toBeNull()

    const ownerClient = createClient(url, anonKey, { auth: { persistSession: false } })
    const memberClient = createClient(url, anonKey, { auth: { persistSession: false } })
    await ownerClient.auth.signInWithPassword({ email: ownerEmail, password })
    await memberClient.auth.signInWithPassword({ email: memberEmail, password })

    // Create trip with member invited
    const { data: tripId, error: createErr } = await ownerClient.rpc("create_trip", {
      p_name: "Guard Trip",
      p_destination: "Goa",
      p_start_date: "2026-07-01",
      p_end_date: "2026-07-05",
      p_base_currency: "INR",
      p_invitee_emails: [memberEmail],
    })
    expect(createErr).toBeNull()

    // 1. update_trip rejects end_date < start_date
    const { error: badDateErr } = await ownerClient.rpc("update_trip", {
      p_trip_id: tripId,
      p_patch: { start_date: "2026-07-10", end_date: "2026-07-05" },
      p_request_id: crypto.randomUUID(),
    })
    expect(badDateErr?.message ?? "").toContain("VALIDATION_FAILED")

    // 2. update_trip rejects unknown currency
    const { error: badCurErr } = await ownerClient.rpc("update_trip", {
      p_trip_id: tripId,
      p_patch: { base_currency: "ZZZ" },
      p_request_id: crypto.randomUUID(),
    })
    expect(badCurErr?.message ?? "").toContain("VALIDATION_FAILED")

    // 3. update_trip allows date + currency update when zero expenses exist
    const { error: okUpdErr } = await ownerClient.rpc("update_trip", {
      p_trip_id: tripId,
      p_patch: {
        name: "Updated Trip",
        start_date: "2026-07-02",
        end_date: "2026-07-08",
        base_currency: "USD",
      },
      p_request_id: crypto.randomUUID(),
    })
    expect(okUpdErr).toBeNull()

    // 4. Member self-leave succeeds on active trip with zero balance
    const { error: leaveActiveErr } = await memberClient.rpc("remove_trip_member", {
      p_trip_id: tripId,
      p_user_id: memberCreated.user!.id,
      p_request_id: crypto.randomUUID(),
    })
    expect(leaveActiveErr).toBeNull()

    // Re-add member, add an expense, verify currency change is blocked
    const { error: reAddErr } = await ownerClient.rpc("add_trip_member", {
      p_trip_id: tripId,
      p_email: memberEmail,
      p_role: "member",
      p_request_id: crypto.randomUUID(),
    })
    expect(reAddErr).toBeNull()

    const { error: expErr } = await ownerClient.rpc("save_expense", {
      p_payload: {
        tripId,
        description: "Lunch",
        amountMinor: 1000,
        currency: "USD",
        category: "food",
        expenseDate: "2026-07-03",
        payers: [{ userId: ownerCreated.user!.id, amountPaidMinor: 1000 }],
        splits: [{ userId: ownerCreated.user!.id, amountOwedMinor: 1000 }],
        requestId: crypto.randomUUID(),
      },
    })
    expect(expErr).toBeNull()

    const { error: lockedCurErr } = await ownerClient.rpc("update_trip", {
      p_trip_id: tripId,
      p_patch: { base_currency: "EUR" },
      p_request_id: crypto.randomUUID(),
    })
    expect(lockedCurErr?.message ?? "").toContain("VALIDATION_FAILED")

    // 5. Mark trip settled and verify zero-balance member can self-leave settled trip
    const { error: settleErr } = await ownerClient.rpc("mark_trip_settled", {
      p_trip_id: tripId,
      p_request_id: crypto.randomUUID(),
    })
    expect(settleErr).toBeNull()

    const { error: leaveSettledErr } = await memberClient.rpc("remove_trip_member", {
      p_trip_id: tripId,
      p_user_id: memberCreated.user!.id,
      p_request_id: crypto.randomUUID(),
    })
    expect(leaveSettledErr).toBeNull()
  }, 30000)
})
