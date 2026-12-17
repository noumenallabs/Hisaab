import { describe, it, expect, vi, beforeEach } from "vitest"
import * as tripsApi from "@/features/trips/api"
import * as expensesApi from "@/features/expenses/api"
import { demoTrip, demoTripId } from "@/lib/demo"

const mockRpc = vi.fn()
vi.mock("@/lib/supabase", () => ({
  getSupabase: vi.fn()
}))

import { getSupabase } from "@/lib/supabase"

describe("trips api", () => {
  beforeEach(() => vi.clearAllMocks())
  it("fetchTrips returns the read-only sample when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    expect(await tripsApi.fetchTrips()).toEqual([demoTrip])
  })
  it("fetchTrip returns null for non-uuid", async () => {
    (getSupabase as any).mockReturnValue({ from: vi.fn() })
    expect(await tripsApi.fetchTrip("demo")).toBeNull()
  })
  it("createTrip throws when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    await expect(tripsApi.createTrip({name:"a",destination:"b",start_date:"2026-08-14",end_date:"2026-08-15",base_currency:"INR"})).rejects.toThrow()
  })
  it("joinByCode calls rpc", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: "uuid", error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)
    const id = await tripsApi.joinByCode(" code ")
    expect(mockRpc).toHaveBeenCalledWith("join_trip_by_code", { p_code: "CODE" })
    expect(id).toBe("uuid")
  })
  it("accepts only the sample code without a backend", async () => {
    ;(getSupabase as any).mockReturnValue(null)
    await expect(tripsApi.joinByCode(" lisbon24 ")).resolves.toBe(demoTripId)
    await expect(tripsApi.joinByCode("INVALID")).rejects.toThrow(/invalid/i)
  })
  it("listInvites returns [] when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    expect(await tripsApi.listInvites("t1")).toEqual([])
  })
})

describe("expenses api", () => {
  beforeEach(() => vi.clearAllMocks())
  it("saveExpense throws when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    await expect(expensesApi.saveExpense({description:"a",amountMinor:100,currency:"INR",category:"food",expenseDate:"2026-08-14",payers:[{userId:"u1",amountPaidMinor:100}],splits:[{userId:"u1",amountOwedMinor:100}],requestId:"00000000-0000-0000-0000-000000000000",tripId:"t1"} as any)).rejects.toThrow()
  })
  it("fetchExpenses returns [] when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    expect(await expensesApi.fetchExpenses("t1")).toEqual([])
  })
  it("fetchExpense calls get_expense_detail and does not invoke get_trip_expenses_list", async () => {
    const expense = {
      id: "exp-1",
      trip_id: "trip-1",
      description: "Dinner",
      amount_minor: 5000,
      deleted_at: "2026-08-21T00:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 5000 }],
      expense_splits: [{ user_id: "u1", amount_owed_minor: 5000 }],
    }
    const supa = { rpc: mockRpc.mockResolvedValue({ data: expense, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const result = await expensesApi.fetchExpense("trip-1", "exp-1")
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith("get_expense_detail", {
      p_trip_id: "trip-1",
      p_expense_id: "exp-1",
    })
    expect(mockRpc).not.toHaveBeenCalledWith("get_trip_expenses_list", expect.anything())
    expect(result).toEqual(expense)
  })
  it("fetchExpense returns null when expense is missing or belongs to another trip", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: null, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const result = await expensesApi.fetchExpense("trip-1", "other-trip-exp")
    expect(mockRpc).toHaveBeenCalledWith("get_expense_detail", {
      p_trip_id: "trip-1",
      p_expense_id: "other-trip-exp",
    })
    expect(result).toBeNull()
  })
  it("fetchExpense throws when get_expense_detail returns an error", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: null, error: { message: "PERMISSION_DENIED" } }) }
    ;(getSupabase as any).mockReturnValue(supa)

    await expect(expensesApi.fetchExpense("trip-1", "exp-1")).rejects.toEqual({ message: "PERMISSION_DENIED" })
  })
  it("fetchExpense preserves demo mode lookup when no supabase", async () => {
    ;(getSupabase as any).mockReturnValue(null)
    const found = await expensesApi.fetchExpense(demoTripId, "demo-expense-stay")
    expect(found?.id).toBe("demo-expense-stay")
    expect(await expensesApi.fetchExpense(demoTripId, "missing-id")).toBeNull()
    expect(await expensesApi.fetchExpense("other-trip", "demo-expense-stay")).toBeNull()
  })
})

describe("settings and membership api", () => {
  it("addTripMember invokes add_trip_member rpc", async () => {
    const { addTripMember } = await import("@/features/settings/api")
    const supa = { rpc: mockRpc.mockResolvedValue({ data: { userId: "u2", email: "bob@test.local", name: "Bob" }, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const res = await addTripMember("trip-1", "Bob@test.local", "member")
    expect(mockRpc).toHaveBeenCalledWith("add_trip_member", expect.objectContaining({
      p_trip_id: "trip-1",
      p_email: "bob@test.local",
      p_role: "member"
    }))
    expect(res).toEqual({ userId: "u2", email: "bob@test.local", name: "Bob" })
  })
})

