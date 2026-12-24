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
  it("createTrip forwards structured participants to create_trip rpc", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: "trip-uuid", error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)
    const id = await tripsApi.createTrip({
      name: "Goa",
      destination: "Goa",
      start_date: "2026-08-14",
      end_date: "2026-08-15",
      base_currency: "INR",
      participants: [{ name: " Priya " }, { name: "Dev", email: "Dev@Test.Local" }],
    })
    expect(mockRpc).toHaveBeenCalledWith("create_trip", expect.objectContaining({
      p_name: "Goa",
      p_participants: [{ name: "Priya" }, { name: "Dev", email: "dev@test.local" }],
    }))
    expect(id).toBe("trip-uuid")
  })
  it("listInvitePlaceholders calls list_invite_placeholders rpc", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: [{ user_id: "p1", name: "Priya" }], error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)
    const list = await tripsApi.listInvitePlaceholders(" abc123 ")
    expect(mockRpc).toHaveBeenCalledWith("list_invite_placeholders", { p_code: "ABC123" })
    expect(list).toEqual([{ user_id: "p1", name: "Priya" }])
  })
  it("claimPlaceholderByCode calls claim_placeholder_by_code rpc", async () => {
    const supa = { rpc: mockRpc.mockResolvedValue({ data: "trip-1", error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)
    const id = await tripsApi.claimPlaceholderByCode(" abc123 ", "p1")
    expect(mockRpc).toHaveBeenCalledWith("claim_placeholder_by_code", {
      p_code: "ABC123",
      p_placeholder_user_id: "p1",
    })
    expect(id).toBe("trip-1")
  })
  it("listInvites returns [] when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    expect(await tripsApi.listInvites("t1")).toEqual([])
  })
})

describe("expenses api", () => {
  it("saveExpense throws when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    await expect(expensesApi.saveExpense({description:"a",amountMinor:100,currency:"INR",category:"food",expenseDate:"2026-08-14",payers:[{userId:"u1",amountPaidMinor:100}],splits:[{userId:"u1",amountOwedMinor:100}],requestId:"00000000-0000-0000-0000-000000000000",tripId:"t1"} as any)).rejects.toThrow()
  })
  it("fetchExpenses returns [] when no supabase", async () => {
    (getSupabase as any).mockReturnValue(null)
    expect(await expensesApi.fetchExpenses("t1")).toEqual([])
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
  it("addTripMember supports name-only placeholders without email", async () => {
    const { addTripMember } = await import("@/features/settings/api")
    const supa = { rpc: mockRpc.mockResolvedValue({ data: { userId: "p1", email: "", name: "Priya", isPlaceholder: true }, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const res = await addTripMember("trip-1", "", "member", "Priya")
    expect(mockRpc).toHaveBeenCalledWith("add_trip_member", expect.objectContaining({
      p_trip_id: "trip-1",
      p_email: null,
      p_role: "member",
      p_name: "Priya",
    }))
    expect(res).toEqual({ userId: "p1", email: "", name: "Priya", isPlaceholder: true })
  })
  it("attachPlaceholderEmail invokes attach_placeholder_email rpc", async () => {
    const { attachPlaceholderEmail } = await import("@/features/settings/api")
    const supa = { rpc: mockRpc.mockResolvedValue({ data: { userId: "p1", email: "priya@test.local" }, error: null }) }
    ;(getSupabase as any).mockReturnValue(supa)

    const res = await attachPlaceholderEmail("trip-1", "p1", " Priya@Test.Local ")
    expect(mockRpc).toHaveBeenCalledWith("attach_placeholder_email", expect.objectContaining({
      p_trip_id: "trip-1",
      p_placeholder_user_id: "p1",
      p_email: "priya@test.local",
    }))
    expect(res).toEqual({ userId: "p1", email: "priya@test.local" })
  })
})

