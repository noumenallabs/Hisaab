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
    for (const fn of ["create_trip","join_trip_by_code","save_expense","soft_delete_expense","restore_expense","record_settlement","get_trip_balances","get_expense_detail","list_trip_invites","create_trip_invite","revoke_trip_invite","resolve_invite_code"]) {
      expect(combined.toLowerCase()).toContain(fn)
    }
  })
  it("defines get_expense_detail with security definer, membership guard, cross-trip filter, and non-partial trip index", () => {
    const detailMig = migFiles
      .map((f) => fs.readFileSync(path.resolve(migDir, f), "utf-8"))
      .find((sql) => sql.toLowerCase().includes("create or replace function public.get_expense_detail"))
    expect(detailMig).toBeDefined()
    const lower = detailMig!.toLowerCase()
    expect(lower).toContain("security definer")
    expect(lower).toContain("set search_path = public, pg_temp")
    expect(lower).toContain("if auth.uid() is null or not public.is_trip_member(p_trip_id)")
    expect(lower).toContain("permission_denied")
    expect(lower).toContain("e.id = p_expense_id")
    expect(lower).toContain("e.trip_id = p_trip_id")
    expect(lower).toContain("revoke all on function public.get_expense_detail(uuid, uuid) from public, anon, authenticated")
    expect(lower).toContain("grant execute on function public.get_expense_detail(uuid, uuid) to authenticated")
    expect(lower).toMatch(/create index if not exists \w+\s+on public\.expenses\s*\(trip_id,\s*expense_date desc,\s*created_at desc\)\s*;/)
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

      // 3. Unauthenticated call to get_expense_detail must be denied
      const { error: detailErr } = await anon.rpc("get_expense_detail", {
        p_trip_id: "00000000-0000-0000-0000-00000000a001",
        p_expense_id: "00000000-0000-0000-0000-00000000e001",
      })
      expect(detailErr).not.toBeNull()
      expect(detailErr?.message ?? "").toMatch(/permission|PERMISSION_DENIED/i)
    } catch (err: any) {
      throw err
    }
  }, 20000)

  it("get_expense_detail enforces membership, blocks cross-trip access, and returns soft-deleted expenses", async () => {
    const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY
    if (!serviceKey) return
    const { createClient } = await import("@supabase/supabase-js")
    const url = process.env.VITE_SUPABASE_URL!
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY!
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

    const suffix = crypto.randomUUID().slice(0, 8)
    const password = "TestPassword123!"
    const memberEmail = `member-${suffix}@test.local`
    const outsiderEmail = `outsider-${suffix}@test.local`

    const { data: u1, error: u1Err } = await admin.auth.admin.createUser({ email: memberEmail, password, email_confirm: true, user_metadata: { name: "Member" } })
    expect(u1Err).toBeNull()
    const { data: u2, error: u2Err } = await admin.auth.admin.createUser({ email: outsiderEmail, password, email_confirm: true, user_metadata: { name: "Outsider" } })
    expect(u2Err).toBeNull()

    const memberId = u1.user!.id
    const outsiderId = u2.user!.id

    const memberClient = createClient(url, anonKey, { auth: { persistSession: false } })
    const outsiderClient = createClient(url, anonKey, { auth: { persistSession: false } })
    expect((await memberClient.auth.signInWithPassword({ email: memberEmail, password })).error).toBeNull()
    expect((await outsiderClient.auth.signInWithPassword({ email: outsiderEmail, password })).error).toBeNull()

    const { data: tripA, error: tAErr } = await memberClient.rpc("create_trip", {
      p_name: "Trip A", p_destination: "Goa", p_start_date: "2026-01-01", p_end_date: "2026-01-05", p_base_currency: "INR",
    })
    expect(tAErr).toBeNull()
    const { data: tripB, error: tBErr } = await memberClient.rpc("create_trip", {
      p_name: "Trip B", p_destination: "Delhi", p_start_date: "2026-02-01", p_end_date: "2026-02-05", p_base_currency: "INR",
    })
    expect(tBErr).toBeNull()

    const { data: expARes, error: expAErr } = await memberClient.rpc("save_expense", {
      p_payload: {
        tripId: tripA,
        description: "Soft Deleted Dinner",
        amountMinor: 1500,
        currency: "INR",
        category: "food",
        expenseDate: "2026-01-02",
        payers: [{ userId: memberId, amountPaidMinor: 1500 }],
        splits: [{ userId: memberId, amountOwedMinor: 1500 }],
        requestId: crypto.randomUUID(),
      },
    })
    expect(expAErr).toBeNull()
    const expAId = (expARes as any).id as string

    const { error: delErr } = await memberClient.rpc("soft_delete_expense", {
      p_expense_id: expAId,
      p_request_id: crypto.randomUUID(),
    })
    expect(delErr).toBeNull()

    const { data: expBRes, error: expBErr } = await memberClient.rpc("save_expense", {
      p_payload: {
        tripId: tripB,
        description: "Other Trip Taxi",
        amountMinor: 900,
        currency: "INR",
        category: "transport",
        expenseDate: "2026-02-02",
        payers: [{ userId: memberId, amountPaidMinor: 900 }],
        splits: [{ userId: memberId, amountOwedMinor: 900 }],
        requestId: crypto.randomUUID(),
      },
    })
    expect(expBErr).toBeNull()
    const expBId = (expBRes as any).id as string

    // 1. Non-member is rejected with PERMISSION_DENIED
    const { error: nonMemberErr } = await outsiderClient.rpc("get_expense_detail", {
      p_trip_id: tripA as string,
      p_expense_id: expAId,
    })
    expect(nonMemberErr).not.toBeNull()
    expect(nonMemberErr?.message ?? "").toContain("PERMISSION_DENIED")

    // 2. Cross-trip expense ID returns null
    const { data: crossTrip, error: crossTripErr } = await memberClient.rpc("get_expense_detail", {
      p_trip_id: tripA as string,
      p_expense_id: expBId,
    })
    expect(crossTripErr).toBeNull()
    expect(crossTrip).toBeNull()

    // 3. Soft-deleted expense in member's trip is returned with payers and splits
    const { data: detail, error: detailErr } = await memberClient.rpc("get_expense_detail", {
      p_trip_id: tripA as string,
      p_expense_id: expAId,
    })
    expect(detailErr).toBeNull()
    expect(detail).toMatchObject({
      id: expAId,
      trip_id: tripA,
      description: "Soft Deleted Dinner",
      amount_minor: 1500,
      expense_payers: [{ user_id: memberId, amount_paid_minor: 1500 }],
      expense_splits: [{ user_id: memberId, amount_owed_minor: 1500 }],
    })
    expect((detail as any).deleted_at).not.toBeNull()
  }, 20000)
})
