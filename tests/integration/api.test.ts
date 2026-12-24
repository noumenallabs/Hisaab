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
  it("fetchExpense invokes get_trip_expense_detail with p_trip_id and p_expense_id and never calls get_trip_expenses_list", async () => {
    const detail = { id: "e1", trip_id: "t1", description: "Dinner", amount_minor: 5000, expense_payers: [], expense_splits: [] }
    const supa = { rpc: mockRpc.mockResolvedValue({ data: detail, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const res = await expensesApi.fetchExpense("t1", "e1")
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith("get_trip_expense_detail", {
      p_trip_id: "t1",
      p_expense_id: "e1",
    })
    expect(mockRpc).not.toHaveBeenCalledWith("get_trip_expenses_list", expect.anything())
    expect(res).toEqual(detail)
  })
  it("fetchExpense returns null when get_trip_expense_detail returns null", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: null, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    expect(await expensesApi.fetchExpense("t1", "missing")).toBeNull()
  })
  it("fetchExpense returns demo expense in demo mode when no supabase", async () => {
    ;(getSupabase as any).mockReturnValue(null)
    const found = await expensesApi.fetchExpense(demoTripId, "demo-expense-dinner")
    expect(found?.id).toBe("demo-expense-dinner")
    expect(await expensesApi.fetchExpense(demoTripId, "nonexistent")).toBeNull()
    expect(await expensesApi.fetchExpense("other-trip", "demo-expense-dinner")).toBeNull()
  })
  it("fetchExpensesPage invokes get_trip_expenses_page with cursor, limit, and filters", async () => {
    const page = [{ id: "e2", expense_date: "2026-08-20", created_at: "2026-08-20T10:00:00Z" }]
    const supa = { rpc: mockRpc.mockResolvedValue({ data: page, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const res = await expensesApi.fetchExpensesPage("t1", {
      includeDeleted: true,
      limit: 50,
      cursor: { expense_date: "2026-08-21", created_at: "2026-08-21T10:00:00Z", id: "e1" },
      category: "food",
      payerId: "u1",
      dateFrom: "2026-08-01",
      dateTo: "2026-08-31",
      search: "dinner",
      sortBy: "amount",
    })

    expect(mockRpc).toHaveBeenCalledWith("get_trip_expenses_page", {
      p_trip_id: "t1",
      p_include_deleted: true,
      p_limit: 50,
      p_cursor_date: "2026-08-21",
      p_cursor_created_at: "2026-08-21T10:00:00Z",
      p_cursor_id: "e1",
      p_category: "food",
      p_payer_id: "u1",
      p_date_from: "2026-08-01",
      p_date_to: "2026-08-31",
      p_search: "dinner",
      p_sort_by: "amount",
    })
    expect(res).toEqual(page)
  })
  it("fetchAllFilteredExpenses fetches remaining pages on demand without duplicates", async () => {
    const first = Array.from({ length: 2 }, (_, i) => ({
      id: `e${i + 1}`,
      expense_date: "2026-08-20",
      created_at: `2026-08-20T10:0${i}:00Z`,
    }))
    const second = [
      { id: "e2", expense_date: "2026-08-20", created_at: "2026-08-20T10:01:00Z" }, // duplicate
      { id: "e3", expense_date: "2026-08-19", created_at: "2026-08-19T10:00:00Z" },
    ]
    const supa = { rpc: mockRpc.mockResolvedValueOnce({ data: second, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const all = await expensesApi.fetchAllFilteredExpenses("t1", { category: "food" }, first)
    expect(all.map((e) => e.id)).toEqual(["e1", "e2", "e3"])
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith(
      "get_trip_expenses_page",
      expect.objectContaining({
        p_trip_id: "t1",
        p_category: "food",
        p_cursor_id: "e2",
      }),
    )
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

