import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import React from "react"
import { render, screen, waitFor, act, fireEvent, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router"
import {
  createTripInvalidationCoordinator,
  tripInvalidation,
  DEFAULT_COALESCE_WINDOW_MS,
  DEFAULT_LOCAL_SUPPRESSION_WINDOW_MS,
} from "@/lib/tripInvalidation"
import { tripKeys } from "@/features/trips/hooks"
import { expenseKeys, useSaveExpense, useSoftDelete } from "@/features/expenses/hooks"
import { tripMembersKeys } from "@/features/trips/useMembers"
import { ToastProvider } from "@/components/feedback/ToastProvider"

type PostgresHandler = () => void

const realtimeHandlers = new Map<string, PostgresHandler>()
const mockRpc = vi.fn()
const mockRemoveChannel = vi.fn()
let supabaseMock: any = null

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => supabaseMock,
  isSupabaseEnabled: () => !!supabaseMock,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u-owner", email: "owner@example.com" },
    session: { user: { id: "u-owner", email: "owner@example.com" } },
    loading: false,
  }),
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => ({ data: false }),
}))

function createSupabaseMock() {
  realtimeHandlers.clear()
  const channel: any = {
    on: vi.fn((_event: string, filter: { table: string }, cb: PostgresHandler) => {
      realtimeHandlers.set(filter.table, cb)
      return channel
    }),
    subscribe: vi.fn((cb?: (status: string) => void) => {
      cb?.("SUBSCRIBED")
      return channel
    }),
  }
  return {
    channel: vi.fn(() => channel),
    removeChannel: mockRemoveChannel,
    rpc: mockRpc,
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  }
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 60_000 },
      mutations: { retry: false },
    },
  })
}

function countInvalidationsForKey(
  spy: ReturnType<typeof vi.spyOn>,
  expectedKey: readonly unknown[],
) {
  const serialized = JSON.stringify(expectedKey)
  return spy.mock.calls.filter(
    ([arg]) => JSON.stringify((arg as { queryKey?: unknown })?.queryKey) === serialized,
  ).length
}

describe("tripInvalidation coordinator (unit)", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    tripInvalidation.reset()
  })

  afterEach(() => {
    tripInvalidation.reset()
    vi.useRealTimers()
  })

  it("coalesces burst realtime invalidations within the 150 ms trailing window into one call per key", () => {
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")
    const coordinator = createTripInvalidationCoordinator()
    const tripId = "trip-1"

    coordinator.invalidateFromRealtime(qc, [
      ["expenses", tripId],
      ["balances", tripId],
    ])
    vi.advanceTimersByTime(50)
    coordinator.invalidateFromRealtime(qc, [
      ["expenses", tripId],
      ["balances", tripId],
      ["activity", tripId],
    ])
    vi.advanceTimersByTime(50)
    coordinator.invalidateFromRealtime(qc, [["activity", tripId]])

    // Still inside trailing window — nothing invalidated yet
    expect(spy).toHaveBeenCalledTimes(0)

    vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS)

    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("suppresses realtime re-invalidations within 500 ms of a local invalidation and resumes afterward", () => {
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")
    const coordinator = createTripInvalidationCoordinator()
    const tripId = "trip-2"

    coordinator.invalidateLocal(qc, [["expenses", tripId], ["balances", tripId]])
    expect(spy).toHaveBeenCalledTimes(2)

    // Realtime arrives 100 ms later — must be suppressed
    vi.advanceTimersByTime(100)
    coordinator.invalidateFromRealtime(qc, [["expenses", tripId], ["balances", tripId]])
    vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS + 50)
    expect(spy).toHaveBeenCalledTimes(2)

    // Advance past 500 ms local suppression window — remote update must now invalidate
    vi.advanceTimersByTime(DEFAULT_LOCAL_SUPPRESSION_WINDOW_MS)
    coordinator.invalidateFromRealtime(qc, [["expenses", tripId]])
    vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS)
    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(2)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("cancels a queued realtime invalidation when a local invalidation occurs before flush", () => {
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")
    const coordinator = createTripInvalidationCoordinator()
    const tripId = "trip-3"

    coordinator.invalidateFromRealtime(qc, [["balances", tripId]])
    vi.advanceTimersByTime(50)
    coordinator.invalidateLocal(qc, [["balances", tripId]])
    vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS + 50)

    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it("invalidates locally immediately when Supabase/realtime is unavailable (offline/demo fallback)", () => {
    supabaseMock = null
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")
    const tripId = "demo-trip"

    tripInvalidation.invalidateLocal(qc, [
      ["balances", tripId],
      ["settlements", tripId],
      ["activity", tripId],
      tripKeys.detail(tripId),
    ])

    // Immediate synchronous invalidation without waiting for any timers
    expect(spy).toHaveBeenCalledTimes(4)
    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, tripKeys.detail(tripId))).toBe(1)
  })
})

describe("TripLayout realtime & mutation integration regressions", () => {
  const tripId = "11111111-1111-4111-8111-111111111111"

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    tripInvalidation.reset()
    mockRpc.mockReset()
    mockRemoveChannel.mockReset()
    supabaseMock = createSupabaseMock()
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "get_trip_details") {
        return {
          data: {
            id: tripId,
            name: "Goa Trip",
            destination: "Goa",
            base_currency: "INR",
            status: "active",
            start_date: "2026-01-01",
            end_date: "2026-01-05",
          },
          error: null,
        }
      }
      if (fn === "save_expense") return { data: { id: "exp-1" }, error: null }
      if (fn === "soft_delete_expense") return { data: null, error: null }
      if (fn === "record_settlement") return { data: { id: "set-1" }, error: null }
      if (fn === "change_member_role") return { data: null, error: null }
      if (fn === "get_trip_members_list") {
        return {
          data: [
            { user_id: "u-owner", role: "owner", name: "Alice", email: "alice@example.com", avatar_path: null, joined_at: "2026-01-01", is_pending: false },
            { user_id: "u-member", role: "member", name: "Bob", email: "bob@example.com", avatar_path: null, joined_at: "2026-01-01", is_pending: false },
          ],
          error: null,
        }
      }
      if (fn === "get_trip_balances") {
        return {
          data: [
            { user_id: "u-owner", net_minor: 50000 },
            { user_id: "u-member", net_minor: -50000 },
          ],
          error: null,
        }
      }
      if (fn === "get_trip_expenses_list") {
        return {
          data: [
            {
              id: "exp-1",
              trip_id: tripId,
              description: "Hotel",
              amount_minor: 100000,
              currency: "INR",
              category: "accommodation",
              expense_date: "2026-01-01",
              created_by: "u-owner",
              expense_payers: [{ user_id: "u-owner", amount_minor: 100000 }],
              expense_splits: [
                { user_id: "u-owner", share_minor: 50000 },
                { user_id: "u-member", share_minor: 50000 },
              ],
            },
          ],
          error: null,
        }
      }
      return { data: [], error: null }
    })
  })

  afterEach(() => {
    tripInvalidation.reset()
    vi.useRealTimers()
  })

  it("local useSaveExpense followed within 100 ms by expenses + audit_logs realtime triggers at most 1 invalidation each", async () => {
    const { TripLayout } = await import("@/layouts/TripLayout")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    let triggerSave!: () => Promise<unknown>
    function Harness() {
      const save = useSaveExpense(tripId)
      triggerSave = () =>
        save.mutateAsync({
          tripId,
          description: "Dinner",
          amountMinor: 10000,
          currency: "INR",
          category: "food",
          expenseDate: "2026-01-02",
          payers: [{ userId: "u-owner", amountMinor: 10000 }],
          splits: [
            { userId: "u-owner", shareMinor: 5000 },
            { userId: "u-member", shareMinor: 5000 },
          ],
          requestId: "req-1",
        } as any)
      return null
    }

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<Harness />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(realtimeHandlers.has("expenses")).toBe(true)
    expect(realtimeHandlers.has("audit_logs")).toBe(true)

    await act(async () => {
      await triggerSave()
    })

    // Simulate Supabase realtime events arriving 50 ms and 80 ms after local mutation
    await act(async () => {
      vi.advanceTimersByTime(50)
      realtimeHandlers.get("expenses")?.()
      vi.advanceTimersByTime(30)
      realtimeHandlers.get("audit_logs")?.()
      vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS + 100)
    })

    expect(countInvalidationsForKey(spy, expenseKeys.list(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("local useSoftDelete followed within 100 ms by expenses + audit_logs realtime triggers at most 1 invalidation each", async () => {
    const { TripLayout } = await import("@/layouts/TripLayout")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    let triggerDelete!: () => Promise<unknown>
    function Harness() {
      const del = useSoftDelete(tripId)
      triggerDelete = () => del.mutateAsync({ id: "exp-1", req: "req-del-1" })
      return null
    }

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<Harness />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await act(async () => {
      await triggerDelete()
    })

    await act(async () => {
      vi.advanceTimersByTime(60)
      realtimeHandlers.get("expenses")?.()
      realtimeHandlers.get("audit_logs")?.()
      vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS + 100)
    })

    expect(countInvalidationsForKey(spy, expenseKeys.list(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("remote-only expenses + audit_logs realtime burst triggers exactly 1 invalidation each after the coalescing window", async () => {
    const { TripLayout } = await import("@/layouts/TripLayout")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<div>child</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // Burst of 3 expenses events + 3 audit_logs events from a remote peer
    act(() => {
      realtimeHandlers.get("expenses")?.()
      realtimeHandlers.get("audit_logs")?.()
      vi.advanceTimersByTime(40)
      realtimeHandlers.get("expenses")?.()
      realtimeHandlers.get("audit_logs")?.()
      vi.advanceTimersByTime(40)
      realtimeHandlers.get("expenses")?.()
      realtimeHandlers.get("audit_logs")?.()
    })

    expect(spy).toHaveBeenCalledTimes(0)

    act(() => {
      vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS)
    })

    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("TripLayout settlements listener narrows tripKeys.all to tripKeys.detail and excludes activity/list", async () => {
    const { TripLayout } = await import("@/layouts/TripLayout")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<div>child</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    act(() => {
      realtimeHandlers.get("settlements")?.()
      vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS)
    })

    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, tripKeys.detail(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.all)).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.list())).toBe(0)
    expect(spy).toHaveBeenCalledTimes(3)

    // Verify trips table listener is the only realtime listener invalidating tripKeys.list()
    spy.mockClear()
    act(() => {
      realtimeHandlers.get("trips")?.()
      vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS)
    })
    expect(countInvalidationsForKey(spy, tripKeys.detail(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, tripKeys.list())).toBe(1)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it("recording a settlement in BalancesPage triggers zero invalidations of expenses and tripKeys.list()", async () => {
    const { BalancesPage } = await import("@/features/balances/BalancesPage")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <ToastProvider>
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[`/trips/${tripId}/balances`]}>
            <Routes>
              <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ToastProvider>,
    )

    const settleBtn = await screen.findByRole("button", { name: /^record payment/i })
    fireEvent.click(settleBtn)

    const dialog = await screen.findByRole("dialog")
    const submitBtn = within(dialog).getByRole("button", { name: /^record payment$/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith("record_settlement", expect.any(Object))
    })

    await waitFor(() => {
      expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(1)
    })

    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, tripKeys.detail(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.list())).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.all)).toBe(0)
  })

  it("recording a settlement in TripOverviewPage triggers zero invalidations of expenses and tripKeys.list()", async () => {
    const { TripOverviewPage } = await import("@/features/trips/TripOverviewPage")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <ToastProvider>
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
            <Routes>
              <Route path="/trips/:tripId" element={<TripOverviewPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ToastProvider>,
    )

    const settleBtn = await screen.findByRole("button", { name: /^record payment$/i })
    fireEvent.click(settleBtn)

    const dialog = await screen.findByRole("dialog")
    const submitBtn = within(dialog).getByRole("button", { name: /^record payment$/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith("record_settlement", expect.any(Object))
    })

    await waitFor(() => {
      expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(1)
    })

    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, tripKeys.detail(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.list())).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.all)).toBe(0)
  })

  it("executing a member role change in TripSettingsPage invalidates only trip_members, tripKeys.detail, and activity", async () => {
    const { TripSettingsPage } = await import("@/features/settings/TripSettingsPage")
    const qc = makeQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <ToastProvider>
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[`/trips/${tripId}/settings`]}>
            <Routes>
              <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ToastProvider>,
    )

    const promoteBtn = await screen.findByRole("button", { name: /promote to owner/i })
    fireEvent.click(promoteBtn)

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith("change_member_role", expect.any(Object))
    })

    await waitFor(() => {
      expect(countInvalidationsForKey(spy, tripMembersKeys.list(tripId))).toBe(1)
    })

    expect(countInvalidationsForKey(spy, tripMembersKeys.list(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, tripKeys.detail(tripId))).toBe(1)
    expect(countInvalidationsForKey(spy, ["activity", tripId])).toBe(1)
    expect(countInvalidationsForKey(spy, ["expenses", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, ["balances", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, ["settlements", tripId])).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.all)).toBe(0)
    expect(countInvalidationsForKey(spy, tripKeys.list())).toBe(0)
  })
})

describe("before-and-after invalidation and RPC call count comparison", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    tripInvalidation.reset()
  })

  afterEach(() => {
    tripInvalidation.reset()
    vi.useRealTimers()
  })

  async function measureScenario(
    tripId: string,
    runAction: (qc: QueryClient) => Promise<void> | void,
  ) {
    const qc = makeQueryClient()
    const rpcSpy = vi.fn(async (name: string) => ({ ok: true, name }))
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")

    function ActiveTripQueries() {
      useQuery({ queryKey: [...expenseKeys.list(tripId), "active"], queryFn: () => rpcSpy("get_trip_expenses_list") })
      useQuery({ queryKey: ["balances", tripId], queryFn: () => rpcSpy("get_trip_balances") })
      useQuery({ queryKey: ["settlements", tripId], queryFn: () => rpcSpy("get_trip_settlements") })
      useQuery({ queryKey: ["activity", tripId], queryFn: () => rpcSpy("get_trip_activity") })
      useQuery({ queryKey: tripKeys.detail(tripId), queryFn: () => rpcSpy("get_trip_details") })
      useQuery({ queryKey: tripKeys.list(), queryFn: () => rpcSpy("get_user_trips") })
      useQuery({ queryKey: tripMembersKeys.list(tripId), queryFn: () => rpcSpy("get_trip_members_list") })
      return null
    }

    const view = render(
      <QueryClientProvider client={qc}>
        <ActiveTripQueries />
      </QueryClientProvider>,
    )

    // Wait for initial mount queries to settle, then clear counts
    await waitFor(() => expect(rpcSpy).toHaveBeenCalledTimes(7))
    rpcSpy.mockClear()
    invalidateSpy.mockClear()

    await act(async () => {
      await runAction(qc)
      vi.advanceTimersByTime(DEFAULT_COALESCE_WINDOW_MS + 100)
    })

    // Flush microtasks for triggered refetches
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    const result = {
      invalidations: invalidateSpy.mock.calls.length,
      rpcCalls: rpcSpy.mock.calls.length,
    }
    view.unmount()
    return result
  }

  it("cuts invalidateQueries and RPC refetch invocations by at least 50% across expense save, settlement, and settings update", async () => {
    const tripId = "trip-bench"

    // 1. Expense save: legacy vs coordinated
    const expenseBefore = await measureScenario(tripId, async (qc) => {
      // Legacy useSaveExpense onSuccess
      await qc.invalidateQueries({ queryKey: expenseKeys.list(tripId) })
      await qc.invalidateQueries({ queryKey: ["balances", tripId] })
      // Legacy TripLayout expenses + audit_logs realtime listeners firing 50 ms later
      await qc.invalidateQueries({ queryKey: ["expenses", tripId] })
      await qc.invalidateQueries({ queryKey: ["balances", tripId] })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
    })
    const expenseAfter = await measureScenario(tripId, (qc) => {
      tripInvalidation.invalidateLocal(qc, [
        expenseKeys.list(tripId),
        ["balances", tripId],
        ["activity", tripId],
      ])
      vi.advanceTimersByTime(50)
      tripInvalidation.invalidateFromRealtime(qc, [
        ["expenses", tripId],
        ["balances", tripId],
      ])
      tripInvalidation.invalidateFromRealtime(qc, [["activity", tripId]])
    })

    // 2. Settlement record: legacy vs coordinated
    const settlementBefore = await measureScenario(tripId, async (qc) => {
      // Legacy BalancesPage onSuccess
      await qc.invalidateQueries({ queryKey: ["balances", tripId] })
      await qc.invalidateQueries({ queryKey: ["expenses", tripId] })
      await qc.invalidateQueries({ queryKey: ["settlements", tripId] })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
      await qc.invalidateQueries({ queryKey: tripKeys.detail(tripId) })
      // Legacy TripLayout settlements + audit_logs realtime listeners
      await qc.invalidateQueries({ queryKey: ["balances", tripId] })
      await qc.invalidateQueries({ queryKey: ["settlements", tripId] })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
      await qc.invalidateQueries({ queryKey: tripKeys.all })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
    })
    const settlementAfter = await measureScenario(tripId, (qc) => {
      tripInvalidation.invalidateLocal(qc, [
        ["balances", tripId],
        ["settlements", tripId],
        ["activity", tripId],
        tripKeys.detail(tripId),
      ])
      vi.advanceTimersByTime(50)
      tripInvalidation.invalidateFromRealtime(qc, [
        ["balances", tripId],
        ["settlements", tripId],
        tripKeys.detail(tripId),
      ])
      tripInvalidation.invalidateFromRealtime(qc, [["activity", tripId]])
    })

    // 3. Settings role change: legacy vs coordinated
    const settingsBefore = await measureScenario(tripId, async (qc) => {
      // Legacy TripSettingsPage act()
      await qc.invalidateQueries({ queryKey: tripMembersKeys.list(tripId) })
      await qc.invalidateQueries({ queryKey: tripKeys.all })
      await qc.invalidateQueries({ queryKey: ["balances", tripId] })
      await qc.invalidateQueries({ queryKey: ["settlements", tripId] })
      await qc.invalidateQueries({ queryKey: ["expenses", tripId] })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
      // Legacy TripLayout trip_members + audit_logs realtime listeners
      await qc.invalidateQueries({ queryKey: ["trip_members", tripId] })
      await qc.invalidateQueries({ queryKey: tripKeys.detail(tripId) })
      await qc.invalidateQueries({ queryKey: ["activity", tripId] })
    })
    const settingsAfter = await measureScenario(tripId, (qc) => {
      tripInvalidation.invalidateLocal(qc, [
        tripMembersKeys.list(tripId),
        tripKeys.detail(tripId),
        ["activity", tripId],
      ])
      vi.advanceTimersByTime(50)
      tripInvalidation.invalidateFromRealtime(qc, [
        tripMembersKeys.list(tripId),
        tripKeys.detail(tripId),
      ])
      tripInvalidation.invalidateFromRealtime(qc, [["activity", tripId]])
    })

    console.info("[invalidation-benchmark]", {
      expenseSave: { before: expenseBefore, after: expenseAfter },
      settlement: { before: settlementBefore, after: settlementAfter },
      settingsRoleChange: { before: settingsBefore, after: settingsAfter },
    })

    // Verify >= 50% reduction in both invalidateQueries and RPC calls per action
    expect(expenseAfter.invalidations).toBeLessThanOrEqual(expenseBefore.invalidations * 0.5)
    expect(expenseAfter.rpcCalls).toBeLessThanOrEqual(expenseBefore.rpcCalls * 0.5)

    expect(settlementAfter.invalidations).toBeLessThanOrEqual(settlementBefore.invalidations * 0.5)
    expect(settlementAfter.rpcCalls).toBeLessThanOrEqual(settlementBefore.rpcCalls * 0.5)

    expect(settingsAfter.invalidations).toBeLessThanOrEqual(settingsBefore.invalidations * 0.5)
    expect(settingsAfter.rpcCalls).toBeLessThanOrEqual(settingsBefore.rpcCalls * 0.5)
  })
})
