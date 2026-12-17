import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, fireEvent } from "@testing-library/react"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TripGuard } from "@/app/guards/TripGuard"
import { TripLayout } from "@/layouts/TripLayout"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { TripsPage } from "@/features/trips/TripsPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { tripKeys } from "@/features/trips/hooks"
import { tripMembersKeys } from "@/features/trips/useMembers"
import { expenseKeys } from "@/features/expenses/hooks"

const TRIP_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const EXPENSE_ID = "33333333-3333-4333-8333-333333333333"

const mockRpc = vi.fn()
const mockCreateSignedUrl = vi.fn()
const mockFrom = vi.fn()
const mockChannelObj = {
  on: vi.fn().mockReturnThis(),
  subscribe: vi.fn().mockReturnThis(),
}
const mockSupabase = {
  rpc: mockRpc,
  from: mockFrom,
  channel: vi.fn(() => mockChannelObj),
  removeChannel: vi.fn(),
  storage: {
    from: vi.fn(() => ({
      createSignedUrl: mockCreateSignedUrl,
    })),
  },
}

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockSupabase,
  isSupabaseEnabled: () => true,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: USER_ID, email: "aarav@example.com", name: "Aarav" },
    session: { user: { id: USER_ID } },
    loading: false,
  }),
}))

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 30_000,
      },
    },
  })
}

const sampleTrip = {
  id: TRIP_ID,
  name: "Goa Getaway",
  destination: "Goa",
  start_date: "2026-08-01",
  end_date: "2026-08-05",
  base_currency: "INR",
  status: "active" as const,
  created_by: USER_ID,
}

const sampleMembers = [
  {
    user_id: USER_ID,
    role: "owner",
    name: "Aarav",
    email: "aarav@example.com",
    avatar_path: null,
    joined_at: "2026-08-01T00:00:00Z",
    is_pending: false,
  },
]

const sampleExpense = {
  id: EXPENSE_ID,
  trip_id: TRIP_ID,
  description: "Beach Shack Dinner",
  amount_minor: 150000,
  currency: "INR",
  category: "food",
  expense_date: "2026-08-02",
  notes: "Seafood",
  receipt_path: `${TRIP_ID}/${EXPENSE_ID}/bill.png`,
  created_by: USER_ID,
  created_at: "2026-08-02T19:00:00Z",
  updated_at: "2026-08-02T19:00:00Z",
  deleted_at: null,
  expense_payers: [{ user_id: USER_ID, amount_paid_minor: 150000 }],
  expense_splits: [{ user_id: USER_ID, amount_owed_minor: 150000 }],
}

const sampleBalances = [
  {
    user_id: USER_ID,
    paid_minor: 150000,
    owed_minor: 150000,
    sent_minor: 0,
    received_minor: 0,
    net_minor: 0,
  },
]

describe("TripGuard parallel layout & query prefetching", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFrom.mockImplementation((table: string) => {
      if (table === "trips") {
        return {
          select: () => ({
            order: () => Promise.resolve({ data: [sampleTrip], error: null }),
          }),
        }
      }
      if (table === "settlements") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                order: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          }),
        }
      }
      if (table === "audit_logs") {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          }),
        }
      }
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      }
    })
  })

  it("starts child RPCs in parallel while get_trip_details is still pending on /trips/:tripId", async () => {
    const tripDeferred = createDeferred<{ data: any; error: null }>()
    const startedRpcs: string[] = []

    mockRpc.mockImplementation((name: string) => {
      startedRpcs.push(name)
      if (name === "get_trip_details") return tripDeferred.promise
      if (name === "get_trip_members_list") return Promise.resolve({ data: sampleMembers, error: null })
      if (name === "get_trip_expenses_list") return Promise.resolve({ data: [sampleExpense], error: null })
      if (name === "get_trip_balances") return Promise.resolve({ data: sampleBalances, error: null })
      return Promise.resolve({ data: [], error: null })
    })

    const qc = makeQueryClient()
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_ID}`]}>
            <Routes>
              <Route path="/trips/:tripId" element={<TripGuard />}>
                <Route element={<TripLayout />}>
                  <Route index element={<TripOverviewPage />} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    // Before get_trip_details resolves, TripLayout and all TripOverviewPage child RPCs must have started
    await waitFor(() => {
      expect(startedRpcs).toContain("get_trip_details")
      expect(startedRpcs).toContain("get_trip_members_list")
      expect(startedRpcs).toContain("get_trip_expenses_list")
      expect(startedRpcs).toContain("get_trip_balances")
    })

    // TripLayout shell is already mounted while get_trip_details is pending
    expect(screen.getByLabelText("Back to all trips")).toBeInTheDocument()

    // Now resolve get_trip_details and confirm the overview renders
    tripDeferred.resolve({ data: [sampleTrip], error: null })
    expect(await screen.findByText("Beach Shack Dinner")).toBeInTheDocument()
  })

  it("does not flash child error banners while get_trip_details is pending, then shows Trip not found when missing", async () => {
    const tripDeferred = createDeferred<{ data: any; error: null }>()

    mockRpc.mockImplementation((name: string) => {
      if (name === "get_trip_details") return tripDeferred.promise
      // Simulate child RPCs failing faster than get_trip_details for an unauthorized trip
      return Promise.resolve({ data: null, error: new Error("Not a trip member") })
    })

    const qc = makeQueryClient()
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_ID}/balances`]}>
            <Routes>
              <Route path="/trips/:tripId" element={<TripGuard />}>
                <Route element={<TripLayout />}>
                  <Route path="balances" element={<BalancesPage />} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    // Wait for child RPCs to fire and reject
    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith("get_trip_balances", { p_trip_id: TRIP_ID })
      expect(mockRpc).toHaveBeenCalledWith("get_trip_members_list", { p_trip_id: TRIP_ID })
    })

    // Even after child RPCs rejected, no error banner should flash while useTrip is still loading
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.queryByText(/Unable to load current balances/i)).not.toBeInTheDocument()

    // Once get_trip_details settles with null, TripGuard shows "Trip not found" + "Back to trips"
    tripDeferred.resolve({ data: [], error: null })
    expect(await screen.findByRole("heading", { name: "Trip not found" })).toBeInTheDocument()
    const backLink = screen.getByRole("link", { name: "Back to trips" })
    expect(backLink).toHaveAttribute("href", "/trips")
  })

  it("renders ErrorState in TripGuard when get_trip_details rejects", async () => {
    mockRpc.mockImplementation((name: string) => {
      if (name === "get_trip_details") {
        return Promise.resolve({ data: null, error: new Error("Database unreachable") })
      }
      return Promise.resolve({ data: [], error: null })
    })

    const qc = makeQueryClient()
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_ID}`]}>
            <Routes>
              <Route path="/trips/:tripId" element={<TripGuard />}>
                <Route element={<TripLayout />}>
                  <Route index element={<TripOverviewPage />} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    expect(await screen.findByText("Database unreachable")).toBeInTheDocument()
  })

  it("reuses cached expense list data to fetch signed receipt URL immediately without waiting for fetchExpense", async () => {
    const fetchExpenseDeferred = createDeferred<{ data: any; error: null }>()
    mockRpc.mockImplementation((name: string) => {
      if (name === "get_trip_expenses_list") return fetchExpenseDeferred.promise
      if (name === "get_trip_details") return Promise.resolve({ data: [sampleTrip], error: null })
      if (name === "get_trip_members_list") return Promise.resolve({ data: sampleMembers, error: null })
      return Promise.resolve({ data: [], error: null })
    })
    mockCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://example.com/signed-receipt.png" },
      error: null,
    })

    const qc = makeQueryClient()
    // Seed cache as if user navigated from ExpensesPage
    qc.setQueryData(tripKeys.detail(TRIP_ID), sampleTrip)
    qc.setQueryData(tripMembersKeys.list(TRIP_ID), sampleMembers)
    qc.setQueryData([...expenseKeys.list(TRIP_ID), "active"], [sampleExpense])

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_ID}/expenses/${EXPENSE_ID}`]}>
            <Routes>
              <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    // Signed URL request should fire immediately using cached expense metadata (even though fetchExpense is unresolved)
    await waitFor(() => {
      expect(mockCreateSignedUrl).toHaveBeenCalledTimes(1)
      expect(mockCreateSignedUrl).toHaveBeenCalledWith(sampleExpense.receipt_path, 600)
    })
    expect(await screen.findByAltText("Receipt for Beach Shack Dinner")).toHaveAttribute(
      "src",
      "https://example.com/signed-receipt.png"
    )
    // Verify it is cached under ["receipt_url", receiptPath]
    expect(qc.getQueryData(["receipt_url", sampleExpense.receipt_path])).toBe(
      "https://example.com/signed-receipt.png"
    )

    // Re-mounting reuses cached signed URL without calling createSignedUrl again
    unmount()
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_ID}/expenses/${EXPENSE_ID}`]}>
            <Routes>
              <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )
    expect(await screen.findByAltText("Receipt for Beach Shack Dinner")).toHaveAttribute(
      "src",
      "https://example.com/signed-receipt.png"
    )
    expect(mockCreateSignedUrl).toHaveBeenCalledTimes(1)
  })

  it("prefetches trip detail and primary trip queries on trip card hover and focus in TripsPage", async () => {
    mockRpc.mockImplementation((name: string) => {
      if (name === "get_trip_details") return Promise.resolve({ data: [sampleTrip], error: null })
      if (name === "get_trip_members_list") return Promise.resolve({ data: sampleMembers, error: null })
      if (name === "get_trip_expenses_list") return Promise.resolve({ data: [sampleExpense], error: null })
      if (name === "get_trip_balances") return Promise.resolve({ data: sampleBalances, error: null })
      return Promise.resolve({ data: [], error: null })
    })

    const qc = makeQueryClient()
    const { unmount: unmountFirst } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/trips"]}>
          <Routes>
            <Route path="/trips" element={<TripsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    const tripLink = await screen.findByRole("link", { name: /Goa Getaway/i })
    fireEvent.mouseEnter(tripLink)

    await waitFor(() => {
      expect(qc.getQueryData(tripKeys.detail(TRIP_ID))).toEqual(sampleTrip)
      expect(qc.getQueryData(tripMembersKeys.list(TRIP_ID))).toEqual(sampleMembers)
      expect(qc.getQueryData([...expenseKeys.list(TRIP_ID), "active"])).toEqual([sampleExpense])
      expect(qc.getQueryData(["balances", TRIP_ID])).toEqual(sampleBalances)
    })
    unmountFirst()

    // Focus on a second fresh QueryClient also triggers prefetch
    const qc2 = makeQueryClient()
    const { unmount } = render(
      <QueryClientProvider client={qc2}>
        <MemoryRouter initialEntries={["/trips"]}>
          <Routes>
            <Route path="/trips" element={<TripsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
    const link2 = await screen.findByRole("link", { name: /Goa Getaway/i })
    fireEvent.focus(link2)

    await waitFor(() => {
      expect(qc2.getQueryData(tripKeys.detail(TRIP_ID))).toEqual(sampleTrip)
      expect(qc2.getQueryData(tripMembersKeys.list(TRIP_ID))).toEqual(sampleMembers)
      expect(qc2.getQueryData([...expenseKeys.list(TRIP_ID), "active"])).toEqual([sampleExpense])
      expect(qc2.getQueryData(["balances", TRIP_ID])).toEqual(sampleBalances)
    })
    unmount()
  })
})
