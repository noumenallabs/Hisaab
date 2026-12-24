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
  it("consolidates trip balance scans and membership checks in a forward migration", () => {
    const idx24 = migFiles.indexOf("20260821000024_restore_rpc_security.sql")
    expect(idx24).toBeGreaterThanOrEqual(0)
    const forwardFiles = migFiles.slice(idx24 + 1)
    expect(forwardFiles.length).toBeGreaterThan(0)

    const targetFile = forwardFiles.find((f) => {
      const sql = fs.readFileSync(path.resolve(migDir, f), "utf-8").toLowerCase()
      return (
        sql.includes("create or replace function public.get_trip_balances") &&
        sql.includes("create or replace function public.save_expense") &&
        sql.includes("create or replace function public.record_settlement")
      )
    })
    expect(targetFile).toBeDefined()

    const sql = fs.readFileSync(path.resolve(migDir, targetFile!), "utf-8").toLowerCase()

    // Preserves security definer, search_path, stable volatility, and authenticated grants
    expect(sql).toMatch(/create or replace function public\.get_trip_balances[\s\S]*security definer set search_path = public, pg_temp stable/)
    expect(sql).toMatch(/revoke all on function[\s\S]*public\.get_trip_balances\(uuid\)[\s\S]*public\.save_expense\(jsonb\)[\s\S]*public\.record_settlement\(jsonb\)[\s\S]*from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function[\s\S]*public\.get_trip_balances\(uuid\)[\s\S]*public\.save_expense\(jsonb\)[\s\S]*public\.record_settlement\(jsonb\)[\s\S]*to authenticated/)

    // get_trip_balances: single active_expenses materialized CTE + single settlements scan with lateral values
    expect(sql).toContain("active_expenses as materialized")
    expect(sql).toContain("cross join lateral")
    expect(sql).toContain("from public.settlements")

    // record_settlement: single get_trip_balances lookup with conditional FILTER aggregation
    const recordSettlementStart = sql.indexOf("create or replace function public.record_settlement")
    const recordSettlementEnd = sql.indexOf("revoke all on function", recordSettlementStart)
    const recordSettlementBody = sql.slice(recordSettlementStart, recordSettlementEnd)
    const balanceCallMatches = recordSettlementBody.match(/public\.get_trip_balances\s*\(/g) ?? []
    expect(balanceCallMatches.length).toBe(1)
    expect(recordSettlementBody).toMatch(/filter\s*\(\s*where user_id = v_from\s*\)/)
    expect(recordSettlementBody).toMatch(/filter\s*\(\s*where user_id = v_to\s*\)/)

    // save_expense: set-based trip_members lookup instead of per-row is_trip_member loops
    const saveExpenseStart = sql.indexOf("create or replace function public.save_expense")
    const saveExpenseEnd = sql.indexOf("create or replace function public.record_settlement")
    const saveExpenseBody = sql.slice(saveExpenseStart, saveExpenseEnd)
    expect(saveExpenseBody).toContain("left join public.trip_members")
    expect(saveExpenseBody).not.toMatch(/for\s+v_row\s+in\s+select/i)
    expect(saveExpenseBody).toContain("validation_failed payer_not_member")
    expect(saveExpenseBody).toContain("validation_failed payer_amount")
    expect(saveExpenseBody).toContain("validation_failed split_not_member")
    expect(saveExpenseBody).toContain("validation_failed split_amount")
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
})
