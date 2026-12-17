import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import React from "react"
import { render, screen, fireEvent, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider, hashKey } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes, useNavigate } from "react-router"
import {
  INVALIDATION_DEBOUNCE_MS,
  cancelTripInvalidations,
  isTripLiveSyncActive,
  scheduleTripInvalidations,
  setTripLiveSync,
} from "@/lib/invalidationCoalescer"
import { TripLayout } from "@/layouts/TripLayout"
import { useSaveExpense, useSoftDelete } from "@/features/expenses/hooks"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { tripKeys } from "@/features/trips/hooks"
import { tripMembersKeys } from "@/features/trips/useMembers"

type RealtimeHandler = () => void

let realtimeHandlers: Record<string, RealtimeHandler> = {}
let subscribeCb: ((status: string) => void) | null = null
const mockRemoveChannel = vi.fn()
const mockRpc = vi.fn()
let supabaseEnabled = true

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => {
    if (!supabaseEnabled) return null
    return {
      channel: vi.fn(() => {
        const ch = {
          on: vi.fn((_event: string, filter: { table: string }, cb: RealtimeHandler) => {
            realtimeHandlers[filter.table] = cb
            return ch
          }),
          subscribe: vi.fn((cb: (status: string) => void) => {
            subscribeCb = cb
            cb("SUBSCRIBED")
            return ch
          }),
        }
        return ch
      }),
      removeChannel: mockRemoveChannel,
      rpc: mockRpc,
    }
  },
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "owner@example.com" },
    loading: false,
  }),
}))

vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => ({ data: false }),
}))

vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

const mockSaveExpense = vi.fn()
const mockSoftDeleteExpense = vi.fn()
vi.mock("@/features/expenses/api", () => ({
  fetchExpenses: vi.fn(async () => []),
  fetchExpense: vi.fn(async () => null),
  saveExpense: (...args: unknown[]) => mockSaveExpense(...args),
  softDeleteExpense: (...args: unknown[]) => mockSoftDeleteExpense(...args),
  restoreExpense: vi.fn(),
}))

let mockTripStatus: "active" | "settled" | "archived" = "active"
vi.mock("@/features/trips/api", () => ({
  fetchTrips: vi.fn(async () => []),
  fetchTrip: vi.fn(async (id: string) => ({
    id,
    name: `Trip ${id}`,
    destination: "Goa",
    base_currency: "INR",
    status: mockTripStatus,
    start_date: "2026-01-01",
    end_date: "2026-01-05",
  })),
  createTrip: vi.fn(),
  joinByCode: vi.fn(),
}))

const mockChangeMemberRole = vi.fn(async () => {})
const mockRemoveMember = vi.fn(async () => {})
const mockMarkSettled = vi.fn(async () => {})
const mockReopenTrip = vi.fn(async () => {})
const mockArchiveTrip = vi.fn(async () => {})
const mockAddTripMember = vi.fn(async () => {})
vi.mock("@/features/settings/api", () => ({
  changeMemberRole: (...args: unknown[]) => mockChangeMemberRole(...args),
  removeMember: (...args: unknown[]) => mockRemoveMember(...args),
  markSettled: (...args: unknown[]) => mockMarkSettled(...args),
  reopenTrip: (...args: unknown[]) => mockReopenTrip(...args),
  archiveTrip: (...args: unknown[]) => mockArchiveTrip(...args),
  addTripMember: (...args: unknown[]) => mockAddTripMember(...args),
  deleteTrip: vi.fn(async () => {}),
}))

vi.mock("@/features/trips/InviteManager", () => ({
  InviteManager: () => <div data-testid="invite-manager" />,
}))

vi.mock("@/features/trips/InviteTravelerModal", () => ({
  InviteTravelerModal: () => null,
}))

vi.mock("@/features/balances/ShareSummaryModal", () => ({
  ShareSummaryModal: () => null,
}))

vi.mock("@/features/balances/SettlementDialog", () => ({
  SettlementDialog: ({
    open,
    onSuccess,
  }: {
    open: boolean
    onSuccess: () => void
  }) =>
    open ? (
      <button type="button" onClick={onSuccess}>
        Confirm Mock Settlement
      </button>
    ) : null,
}))

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  })
}

function getInvalidatedCounts(spy: ReturnType<typeof vi.spyOn>) {
  const counts = new Map<string, number>()
  for (const call of spy.mock.calls) {
    const arg = call[0] as { queryKey?: readonly unknown[] } | undefined
    if (!arg?.queryKey) continue
    const key = hashKey(arg.queryKey)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

function seedTripQueries(qc: QueryClient, tripId: string, status: "active" | "settled" = "active") {
  qc.setQueryData(tripKeys.detail(tripId), {
    id: tripId,
    name: `Trip ${tripId}`,
    destination: "Goa",
    base_currency: "INR",
    status,
    start_date: "2026-01-01",
    end_date: "2026-01-05",
  })
  qc.setQueryData(tripMembersKeys.list(tripId), [
    {
      user_id: "u1",
      role: "owner",
      name: "Alice",
      email: "owner@example.com",
      avatar_path: null,
      joined_at: "2026-01-01",
      is_pending: false,
    },
    {
      user_id: "u2",
      role: "member",
      name: "Bob",
      email: "bob@example.com",
      avatar_path: null,
      joined_at: "2026-01-01",
      is_pending: false,
    },
  ])
  qc.setQueryData(["balances", tripId], [
    { user_id: "u1", net_minor: -5000, paid_minor: 0, owed_minor: 5000, settled_in_minor: 0, settled_out_minor: 0 },
    { user_id: "u2", net_minor: 5000, paid_minor: 5000, owed_minor: 0, settled_in_minor: 0, settled_out_minor: 0 },
  ])
  qc.setQueryData(["expenses", tripId, "active"], [
    {
      id: "exp-seed-1",
      trip_id: tripId,
      description: "Dinner",
      category: "food",
      amount_minor: 10000,
      expense_date: "2026-01-02",
      paid_by: "u2",
      deleted_at: null,
      payers: [{ user_id: "u2", amount_minor: 10000 }],
      splits: [
        { user_id: "u1", amount_minor: 5000 },
        { user_id: "u2", amount_minor: 5000 },
      ],
    },
  ])
  qc.setQueryData(["settlements", tripId], [])
}

describe("invalidationCoalescer", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    realtimeHandlers = {}
    subscribeCb = null
    supabaseEnabled = true
    mockTripStatus = "active"
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("coalesces duplicate keys within the debounce window and flushes each unique key once", () => {
    const qc = createTestQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    scheduleTripInvalidations("trip-1", [["expenses", "trip-1"], ["balances", "trip-1"]], qc)
    vi.advanceTimersByTime(50)
    scheduleTripInvalidations("trip-1", [["expenses", "trip-1"], ["balances", "trip-1"], ["activity", "trip-1"]], qc)

    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["expenses", "trip-1"]))).toBe(1)
    expect(counts.get(hashKey(["balances", "trip-1"]))).toBe(1)
    expect(counts.get(hashKey(["activity", "trip-1"]))).toBe(1)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("cancels pending invalidations for a trip without affecting other trips", () => {
    const qc = createTestQueryClient()
    const spy = vi.spyOn(qc, "invalidateQueries")

    scheduleTripInvalidations("trip-1", [["expenses", "trip-1"]], qc)
    scheduleTripInvalidations("trip-2", [["expenses", "trip-2"]], qc)

    cancelTripInvalidations("trip-1", qc)
    vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS + 50)

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["expenses", "trip-1"]))).toBeUndefined()
    expect(counts.get(hashKey(["expenses", "trip-2"]))).toBe(1)
  })
})

describe("coalesced invalidations across TripLayout and mutations", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    realtimeHandlers = {}
    subscribeCb = null
    supabaseEnabled = true
    mockTripStatus = "active"
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("saving an expense followed by expenses and audit_logs Realtime events triggers at most one invalidation per affected key", async () => {
    const tripId = "trip-exp"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId)
    mockSaveExpense.mockResolvedValue({ id: "exp-1" })
    mockSoftDeleteExpense.mockResolvedValue(undefined)

    const spy = vi.spyOn(qc, "invalidateQueries")

    function ExpenseTrigger() {
      const save = useSaveExpense(tripId)
      const del = useSoftDelete(tripId)
      return (
        <div>
          <button type="button" onClick={() => save.mutate({} as never)}>
            Save Expense
          </button>
          <button type="button" onClick={() => del.mutate({ id: "exp-1", req: "req-1" })}>
            Delete Expense
          </button>
        </div>
      )
    }

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<ExpenseTrigger />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(isTripLiveSyncActive(tripId, qc)).toBe(true)

    await act(async () => {
      fireEvent.click(screen.getByText("Save Expense"))
      await Promise.resolve()
    })

    // Simulate overlapping Realtime burst arriving right after local mutation
    act(() => {
      vi.advanceTimersByTime(30)
      realtimeHandlers["expenses"]?.()
      vi.advanceTimersByTime(30)
      realtimeHandlers["audit_logs"]?.()
    })

    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["expenses", tripId]))).toBe(1)
    expect(counts.get(hashKey(["balances", tripId]))).toBe(1)
    expect(counts.get(hashKey(["activity", tripId]))).toBe(1)
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("recording a settlement in BalancesPage + Realtime burst does not invalidate expenses or tripKeys.all, and deduplicates affected keys", () => {
    const tripId = "trip-bal"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId)
    qc.setQueryData(tripKeys.detail("trip-other"), { id: "trip-other", name: "Other Trip" })

    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}/balances`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route path="balances" element={<BalancesPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: /Record payment/i }))
    fireEvent.click(screen.getByText("Confirm Mock Settlement"))

    // Simulate settlements + audit_logs Realtime burst
    act(() => {
      vi.advanceTimersByTime(40)
      realtimeHandlers["settlements"]?.()
      vi.advanceTimersByTime(40)
      realtimeHandlers["audit_logs"]?.()
    })

    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["balances", tripId]))).toBe(1)
    expect(counts.get(hashKey(["settlements", tripId]))).toBe(1)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(["activity", tripId]))).toBe(1)
    expect(counts.get(hashKey(["expenses", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(counts.get(hashKey(tripKeys.detail("trip-other")))).toBeUndefined()
    expect(spy).toHaveBeenCalledTimes(4)
  })

  it("recording a settlement in BalancesPage while live sync is disconnected still invalidates activity locally without invalidating expenses", () => {
    const tripId = "trip-bal-offline"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId)

    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}/balances`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route path="balances" element={<BalancesPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // Simulate Realtime channel dropping
    act(() => {
      subscribeCb?.("CLOSED")
    })
    expect(isTripLiveSyncActive(tripId, qc)).toBe(false)

    fireEvent.click(screen.getByRole("button", { name: /Record payment/i }))
    fireEvent.click(screen.getByText("Confirm Mock Settlement"))

    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["balances", tripId]))).toBe(1)
    expect(counts.get(hashKey(["settlements", tripId]))).toBe(1)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(["activity", tripId]))).toBe(1)
    expect(counts.get(hashKey(["expenses", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
  })

  it("recording a quick settlement in TripOverviewPage does not invalidate expenses or tripKeys.all", () => {
    const tripId = "trip-overview"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId)

    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<TripOverviewPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const settleButtons = screen.getAllByRole("button", { name: /Record payment/i })
    fireEvent.click(settleButtons[0])
    fireEvent.click(screen.getByText("Confirm Mock Settlement"))

    act(() => {
      vi.advanceTimersByTime(30)
      realtimeHandlers["settlements"]?.()
    })

    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["balances", tripId]))).toBe(1)
    expect(counts.get(hashKey(["settlements", tripId]))).toBe(1)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(["expenses", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it("TripSettingsPage role change and member removal invalidate only membership and trip detail", async () => {
    const tripId = "trip-settings-members"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId)

    const spy = vi.spyOn(qc, "invalidateQueries")

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}/settings`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route path="settings" element={<TripSettingsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // 1. Role change + trip_members Realtime event
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Promote to owner/i }))
      await Promise.resolve()
    })
    act(() => {
      vi.advanceTimersByTime(30)
      realtimeHandlers["trip_members"]?.()
    })
    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    let counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(tripMembersKeys.list(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(counts.get(hashKey(tripKeys.list()))).toBeUndefined()
    expect(counts.get(hashKey(["expenses", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["balances", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["settlements", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["activity", tripId]))).toBeUndefined()

    // 2. Member removal
    spy.mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Remove Bob" }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Confirm/i }))
      await Promise.resolve()
    })
    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(tripMembersKeys.list(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(counts.get(hashKey(["expenses", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["balances", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["settlements", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["activity", tripId]))).toBeUndefined()
  })

  it("TripSettingsPage status transitions (settle, reopen, archive) invalidate only trip detail and trip list", async () => {
    const tripId = "trip-settings-status"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId, "active")

    const spy = vi.spyOn(qc, "invalidateQueries")

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}/settings`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route path="settings" element={<TripSettingsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // 1. Mark settled + trips Realtime event
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Mark settled/i }))
      await Promise.resolve()
    })
    act(() => {
      vi.advanceTimersByTime(30)
      realtimeHandlers["trips"]?.()
    })
    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    let counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.list()))).toBe(1)
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(counts.get(hashKey(tripMembersKeys.list(tripId)))).toBeUndefined()
    expect(counts.get(hashKey(["expenses", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["balances", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["settlements", tripId]))).toBeUndefined()
    expect(counts.get(hashKey(["activity", tripId]))).toBeUndefined()

    // 2. Archive trip
    spy.mockClear()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Archive trip/i }))
      await Promise.resolve()
    })
    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.list()))).toBe(1)
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(counts.get(hashKey(tripMembersKeys.list(tripId)))).toBeUndefined()

    // 3. Reopen trip
    spy.mockClear()
    mockTripStatus = "settled"
    act(() => {
      seedTripQueries(qc, tripId, "settled")
    })
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}/settings`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route path="settings" element={<TripSettingsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Reopen trip/i }))
      await Promise.resolve()
    })
    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS)
    })

    counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(tripKeys.detail(tripId)))).toBe(1)
    expect(counts.get(hashKey(tripKeys.list()))).toBe(1)
    expect(counts.get(hashKey(tripKeys.all))).toBeUndefined()
    expect(counts.get(hashKey(tripMembersKeys.list(tripId)))).toBeUndefined()
  })

  it("unmounting TripLayout cancels pending invalidation timers", () => {
    const tripId = "trip-unmount"
    const qc = createTestQueryClient()
    seedTripQueries(qc, tripId)

    const spy = vi.spyOn(qc, "invalidateQueries")

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    act(() => {
      realtimeHandlers["expenses"]?.()
      vi.advanceTimersByTime(50)
    })

    unmount()

    act(() => {
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS + 100)
    })

    expect(spy).not.toHaveBeenCalled()
    expect(isTripLiveSyncActive(tripId, qc)).toBe(false)
    expect(mockRemoveChannel).toHaveBeenCalledTimes(1)
  })

  it("switching trips in TripLayout cancels pending invalidations for the previous trip", () => {
    const qc = createTestQueryClient()
    seedTripQueries(qc, "trip-a")
    seedTripQueries(qc, "trip-b")

    const spy = vi.spyOn(qc, "invalidateQueries")

    function SwitchTripButton() {
      const navigate = useNavigate()
      return (
        <button type="button" onClick={() => navigate("/trips/trip-b")}>
          Switch to Trip B
        </button>
      )
    }

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/trips/trip-a"]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<SwitchTripButton />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // Schedule invalidation on trip-a, then switch to trip-b before debounce expires
    act(() => {
      realtimeHandlers["expenses"]?.()
      vi.advanceTimersByTime(50)
    })

    fireEvent.click(screen.getByText("Switch to Trip B"))

    // Trigger an invalidation on trip-b
    act(() => {
      realtimeHandlers["audit_logs"]?.()
      vi.advanceTimersByTime(INVALIDATION_DEBOUNCE_MS + 50)
    })

    const counts = getInvalidatedCounts(spy)
    expect(counts.get(hashKey(["expenses", "trip-a"]))).toBeUndefined()
    expect(counts.get(hashKey(["balances", "trip-a"]))).toBeUndefined()
    expect(counts.get(hashKey(["activity", "trip-b"]))).toBe(1)
    expect(isTripLiveSyncActive("trip-a", qc)).toBe(false)
    expect(isTripLiveSyncActive("trip-b", qc)).toBe(true)
  })
})
