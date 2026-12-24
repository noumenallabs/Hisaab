import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router"
import { queryClient } from "@/lib/queryClient"
import { AuthProvider, waitForAuthReady, resetAuthReadyForTests } from "@/lib/auth"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { AuthGuard } from "@/app/guards/AuthGuard"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { TripsPage } from "@/features/trips/TripsPage"
import { TripNavigation } from "@/components/navigation/TripNavigation"
import { TripLayout } from "@/layouts/TripLayout"
import {
  prefetchTripCore,
  prefetchTripOverview,
  prefetchTripExpenses,
  prefetchTripBalances,
  prefetchTripActivity,
  prefetchTripSettings,
  prefetchTripExpenseDetail,
} from "@/app/tripPrefetch"
import { receiptUrlKeys } from "@/lib/receipts"
import { demoTripId } from "@/lib/demo"

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (err: unknown) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const mockGetSupabase = vi.fn<() => any>()
const mockIsSupabaseEnabled = vi.fn<() => boolean>()

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockGetSupabase(),
  isSupabaseEnabled: () => mockIsSupabaseEnabled(),
}))

const TRIP_UUID = "11111111-1111-4111-8111-111111111111"
const EXPENSE_UUID = "22222222-2222-4222-8222-222222222222"
const USER_UUID = "33333333-3333-4333-8333-333333333333"

function makeFakeSupabase(overrides?: {
  getSession?: () => Promise<{ data: { session: any } }>
  onAuthStateChange?: (cb: any) => { data: { subscription: { unsubscribe: () => void } } }
  rpc?: (name: string, args?: any) => Promise<{ data: any; error: any }>
  from?: (table: string) => any
  createSignedUrl?: (path: string, expires: number) => Promise<{ data: { signedUrl: string }; error: any }>
}) {
  const unsubscribe = vi.fn()
  const onAuthStateChange = vi.fn(
    overrides?.onAuthStateChange ??
      (() => ({ data: { subscription: { unsubscribe } } })),
  )
  const getSession = vi.fn(
    overrides?.getSession ??
      (() =>
        Promise.resolve({
          data: {
            session: {
              user: { id: USER_UUID, email: "owner@example.com", user_metadata: { name: "Owner" } },
            },
          },
        })),
  )
  const rpc = vi.fn(
    overrides?.rpc ??
      (async () => ({ data: [], error: null })),
  )
  const createSignedUrl = vi.fn(
    overrides?.createSignedUrl ??
      (async (path: string) => ({
        data: { signedUrl: `https://signed.example.com/${path}?token=abc` },
        error: null,
      })),
  )
  const from = vi.fn(
    overrides?.from ??
      ((table: string) => {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          is: vi.fn(() => chain),
          order: vi.fn(() => chain),
          limit: vi.fn(() => chain),
          or: vi.fn(() => chain),
          single: vi.fn(() => Promise.resolve({ data: { is_platform_admin: false }, error: null })),
          then: (resolve: any, reject: any) =>
            Promise.resolve({ data: table === "trips" ? [] : [], error: null }).then(resolve, reject),
        }
        return chain
      }),
  )
  const channelObj: any = {
    on: vi.fn(() => channelObj),
    subscribe: vi.fn((cb?: (s: string) => void) => {
      cb?.("SUBSCRIBED")
      return channelObj
    }),
  }
  return {
    auth: { onAuthStateChange, getSession },
    rpc,
    from,
    storage: {
      from: vi.fn(() => ({ createSignedUrl })),
    },
    channel: vi.fn(() => channelObj),
    removeChannel: vi.fn(),
    _spies: { onAuthStateChange, getSession, rpc, from, createSignedUrl, unsubscribe },
  }
}

describe("Trip route loaders, parallel prefetching, and caching", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryClient.clear()
    resetAuthReadyForTests()
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    queryClient.clear()
    resetAuthReadyForTests()
  })

  it("waitForAuthReady awaits AuthProvider resolution without duplicating auth subscriptions and skips RPCs when signed out", async () => {
    const sessionDeferred = createDeferred<{ data: { session: any } }>()
    const fakeSupabase = makeFakeSupabase({
      getSession: () => sessionDeferred.promise,
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <div>app</div>
        </AuthProvider>
      </QueryClientProvider>,
    )

    // Kick off prefetch while auth is still resolving
    prefetchTripExpenses(TRIP_UUID)

    // No authenticated RPCs may fire before auth resolves
    expect(fakeSupabase._spies.rpc).not.toHaveBeenCalled()
    expect(fakeSupabase._spies.onAuthStateChange).toHaveBeenCalledTimes(1)
    expect(fakeSupabase._spies.getSession).toHaveBeenCalledTimes(1)

    // Resolve as signed out
    sessionDeferred.resolve({ data: { session: null } })
    const authState = await waitForAuthReady()
    expect(authState).toEqual({ authenticated: false, isDemo: false, userId: null })

    await new Promise((r) => setTimeout(r, 20))
    // Still zero authenticated RPCs when signed out!
    expect(fakeSupabase._spies.rpc).not.toHaveBeenCalled()
    expect(fakeSupabase._spies.onAuthStateChange).toHaveBeenCalledTimes(1)
  })

  it("dispatches trip details, trip members, and route-specific queries in one parallel wave after auth resolves", async () => {
    const sessionDeferred = createDeferred<{ data: { session: any } }>()
    const tripDeferred = createDeferred<{ data: any; error: any }>()
    const membersDeferred = createDeferred<{ data: any; error: any }>()
    const expensesDeferred = createDeferred<{ data: any; error: any }>()
    const balancesDeferred = createDeferred<{ data: any; error: any }>()

    const fakeSupabase = makeFakeSupabase({
      getSession: () => sessionDeferred.promise,
      rpc: (name) => {
        if (name === "get_trip_details") return tripDeferred.promise
        if (name === "get_trip_members_list") return membersDeferred.promise
        if (name === "get_trip_expenses_list") return expensesDeferred.promise
        if (name === "get_trip_balances") return balancesDeferred.promise
        return Promise.resolve({ data: [], error: null })
      },
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <div>app</div>
        </AuthProvider>
      </QueryClientProvider>,
    )

    // Simulate cold load on /trips/:tripId/expenses (parent + child loaders)
    prefetchTripCore(TRIP_UUID)
    prefetchTripExpenses(TRIP_UUID)

    // Nothing fired before auth resolves
    expect(fakeSupabase._spies.rpc).not.toHaveBeenCalled()

    // Auth resolves
    sessionDeferred.resolve({
      data: {
        session: {
          user: { id: USER_UUID, email: "owner@example.com", user_metadata: { name: "Owner" } },
        },
      },
    })

    // All 3 RPCs MUST start in parallel while get_trip_details is STILL pending!
    await waitFor(() => {
      const calledRpcs = fakeSupabase._spies.rpc.mock.calls.map((c) => c[0])
      expect(calledRpcs).toContain("get_trip_details")
      expect(calledRpcs).toContain("get_trip_members_list")
      expect(calledRpcs).toContain("get_trip_expenses_list")
    })

    // Deduplicated: get_trip_details and get_trip_members_list each called only once
    const rpcNames = fakeSupabase._spies.rpc.mock.calls.map((c) => c[0])
    expect(rpcNames.filter((n) => n === "get_trip_details")).toHaveLength(1)
    expect(rpcNames.filter((n) => n === "get_trip_members_list")).toHaveLength(1)

    // Balances route also fires balances + settlements in parallel without waiting for trip details
    prefetchTripBalances(TRIP_UUID)
    await waitFor(() => {
      const calledRpcs = fakeSupabase._spies.rpc.mock.calls.map((c) => c[0])
      expect(calledRpcs).toContain("get_trip_balances")
      expect(fakeSupabase._spies.from).toHaveBeenCalledWith("settlements")
    })

    // Activity route fires audit_logs in parallel without waiting for trip details
    prefetchTripActivity(TRIP_UUID)
    await waitFor(() => {
      expect(fakeSupabase._spies.from).toHaveBeenCalledWith("audit_logs")
    })

    // Resolve deferreds cleanly
    tripDeferred.resolve({ data: [{ id: TRIP_UUID, name: "Goa", status: "active", role: "owner" }], error: null })
    membersDeferred.resolve({ data: [], error: null })
    expensesDeferred.resolve({ data: [], error: null })
    balancesDeferred.resolve({ data: [], error: null })
  })

  it("TripSettingsPage starts list_trip_invites immediately from trip.role without waiting for get_trip_members_list", async () => {
    const membersDeferred = createDeferred<{ data: any; error: any }>()
    const invitesSpy = vi.fn(async () => ({
      data: [
        {
          id: "inv-1",
          code: "FASTINV123",
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 86400_000).toISOString(),
          max_uses: null,
          use_count: 0,
          revoked_at: null,
          is_active: true,
        },
      ],
      error: null,
    }))

    const fakeSupabase = makeFakeSupabase({
      rpc: (name) => {
        if (name === "get_trip_details") {
          return Promise.resolve({
            data: [
              {
                id: TRIP_UUID,
                name: "Goa",
                destination: "Goa",
                start_date: "2026-08-14",
                end_date: "2026-08-18",
                base_currency: "INR",
                status: "active",
                created_by: USER_UUID,
                role: "owner",
              },
            ],
            error: null,
          })
        }
        if (name === "get_trip_members_list") return membersDeferred.promise
        if (name === "list_trip_invites") return invitesSpy()
        return Promise.resolve({ data: [], error: null })
      },
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[`/trips/${TRIP_UUID}/settings`]}>
              <Routes>
                <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>,
    )

    // list_trip_invites MUST be called even though get_trip_members_list has NOT resolved!
    await waitFor(() => {
      expect(invitesSpy).toHaveBeenCalledTimes(1)
    })
    expect((await screen.findAllByText("FASTINV123")).length).toBeGreaterThan(0)

    membersDeferred.resolve({
      data: [{ user_id: USER_UUID, role: "owner", name: "Owner", email: "owner@example.com", avatar_path: null, joined_at: "", is_pending: false }],
      error: null,
    })
  })

  it("TripSettingsPage does not call list_trip_invites for non-owners when trip.role is member", async () => {
    const membersDeferred = createDeferred<{ data: any; error: any }>()
    const invitesSpy = vi.fn(async () => ({ data: [], error: null }))

    const fakeSupabase = makeFakeSupabase({
      rpc: (name) => {
        if (name === "get_trip_details") {
          return Promise.resolve({
            data: [
              {
                id: TRIP_UUID,
                name: "Goa",
                destination: "Goa",
                start_date: "2026-08-14",
                end_date: "2026-08-18",
                base_currency: "INR",
                status: "active",
                created_by: "other-user",
                role: "member",
              },
            ],
            error: null,
          })
        }
        if (name === "get_trip_members_list") return membersDeferred.promise
        if (name === "list_trip_invites") return invitesSpy()
        return Promise.resolve({ data: [], error: null })
      },
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[`/trips/${TRIP_UUID}/settings`]}>
              <Routes>
                <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByText(/Only owners can generate or revoke invite codes/)).toBeInTheDocument()
    expect(invitesSpy).not.toHaveBeenCalled()

    membersDeferred.resolve({ data: [], error: null })
  })

  it("ExpenseDetailPage caches signed receipt URLs in TanStack Query and reuses them on revisit without re-calling createSignedUrl", async () => {
    const receiptPath = `${TRIP_UUID}/${EXPENSE_UUID}/bill.jpg`
    const fakeSupabase = makeFakeSupabase({
      rpc: (name) => {
        if (name === "get_trip_details") {
          return Promise.resolve({
            data: [{ id: TRIP_UUID, name: "Goa", destination: "Goa", base_currency: "INR", status: "active", role: "owner" }],
            error: null,
          })
        }
        if (name === "get_trip_members_list") {
          return Promise.resolve({
            data: [{ user_id: USER_UUID, role: "owner", name: "Owner", email: "owner@example.com", avatar_path: null, joined_at: "", is_pending: false }],
            error: null,
          })
        }
        if (name === "get_trip_expenses_list") {
          return Promise.resolve({
            data: [
              {
                id: EXPENSE_UUID,
                trip_id: TRIP_UUID,
                description: "Beach Dinner",
                amount_minor: 250000,
                currency: "INR",
                category: "food",
                expense_date: "2026-08-15",
                receipt_path: receiptPath,
                created_by: USER_UUID,
                created_at: "2026-08-15T12:00:00Z",
                updated_at: "2026-08-15T12:00:00Z",
                expense_payers: [{ user_id: USER_UUID, amount_paid_minor: 250000 }],
                expense_splits: [{ user_id: USER_UUID, amount_owed_minor: 250000 }],
              },
            ],
            error: null,
          })
        }
        return Promise.resolve({ data: [], error: null })
      },
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[`/trips/${TRIP_UUID}/expenses/${EXPENSE_UUID}`]}>
              <Routes>
                <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>,
    )

    // Prefetcher also triggers receipt signing once receipt_path arrives
    prefetchTripExpenseDetail(TRIP_UUID, EXPENSE_UUID)

    const img = await screen.findByAltText("Receipt for Beach Dinner")
    expect(img).toHaveAttribute("src", `https://signed.example.com/${receiptPath}?token=abc`)
    expect(fakeSupabase._spies.createSignedUrl).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(receiptUrlKeys.detail(receiptPath))).toBe(
      `https://signed.example.com/${receiptPath}?token=abc`,
    )

    // Unmount and revisit the same expense detail page
    unmount()

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[`/trips/${TRIP_UUID}/expenses/${EXPENSE_UUID}`]}>
              <Routes>
                <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>,
    )

    const revisitedImg = await screen.findByAltText("Receipt for Beach Dinner")
    expect(revisitedImg).toHaveAttribute("src", `https://signed.example.com/${receiptPath}?token=abc`)
    // Must NOT call createSignedUrl again within staleTime window!
    expect(fakeSupabase._spies.createSignedUrl).toHaveBeenCalledTimes(1)
  })

  it("preloads queries on hover and focus in TripsPage, TripNavigation, and TripLayout", async () => {
    const fakeSupabase = makeFakeSupabase({
      rpc: async (name) => {
        if (name === "get_trip_details") {
          return { data: [{ id: TRIP_UUID, name: "Goa", destination: "Goa", status: "active", role: "owner" }], error: null }
        }
        return { data: [], error: null }
      },
      from: (table) => {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          is: vi.fn(() => chain),
          order: vi.fn(() => chain),
          limit: vi.fn(() => chain),
          or: vi.fn(() => chain),
          then: (resolve: any, reject: any) =>
            Promise.resolve({
              data: table === "trips"
                ? [{ id: TRIP_UUID, name: "Goa Getaway", destination: "Goa", status: "active", base_currency: "INR" }]
                : [],
              error: null,
            }).then(resolve, reject),
        }
        return chain
      },
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={["/trips"]}>
            <Routes>
              <Route element={<AuthGuard />}>
                <Route path="/trips" element={<TripsPage />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )

    const tripCard = await screen.findByRole("link", { name: /Goa Getaway/i })
    fireEvent.pointerEnter(tripCard)

    await waitFor(() => {
      const calledRpcs = fakeSupabase._spies.rpc.mock.calls.map((c) => c[0])
      expect(calledRpcs).toContain("get_trip_details")
      expect(calledRpcs).toContain("get_trip_members_list")
      expect(calledRpcs).toContain("get_trip_expenses_list")
      expect(calledRpcs).toContain("get_trip_balances")
    })

    unmount()
    queryClient.clear()
    fakeSupabase._spies.rpc.mockClear()
    fakeSupabase._spies.from.mockClear()

    // Test TripNavigation focus preloading for Activity tab
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_UUID}`]}>
            <TripNavigation tripId={TRIP_UUID} base={`/trips/${TRIP_UUID}`} />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )

    fireEvent.focus(screen.getByRole("link", { name: "Activity" }))
    await waitFor(() => {
      expect(fakeSupabase._spies.from).toHaveBeenCalledWith("audit_logs")
    })

    // Test TripLayout mobile More menu focus preloading for Settings
    cleanup()
    queryClient.clear()
    fakeSupabase._spies.rpc.mockClear()
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[`/trips/${TRIP_UUID}`]}>
            <Routes>
              <Route path="/trips/:tripId" element={<TripLayout />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: /More/i }))
    fireEvent.pointerEnter(screen.getByRole("link", { name: "Trip settings" }))
    await waitFor(() => {
      const calledRpcs = fakeSupabase._spies.rpc.mock.calls.map((c) => c[0])
      expect(calledRpcs).toContain("list_trip_invites")
    })
  })

  it("preserves demo mode behavior across loaders and prefetchers without Supabase", async () => {
    mockIsSupabaseEnabled.mockReturnValue(false)
    mockGetSupabase.mockReturnValue(null)
    localStorage.setItem("tripsplit:demo-user", JSON.stringify({ id: "demo-user", email: "demo@local", name: "Demo" }))

    const auth = await waitForAuthReady()
    expect(auth).toEqual({ authenticated: true, isDemo: true, userId: "demo-user" })

    prefetchTripOverview(demoTripId)
    prefetchTripSettings(demoTripId)
    prefetchTripActivity(demoTripId)

    await waitFor(() => {
      expect(queryClient.getQueryData(["trips", "detail", demoTripId])).toBeTruthy()
      expect(queryClient.getQueryData(["trip_members", demoTripId])).toBeTruthy()
      expect(queryClient.getQueryData(["expenses", demoTripId, "active"])).toBeTruthy()
      expect(queryClient.getQueryData(["balances", demoTripId])).toBeTruthy()
      expect(queryClient.getQueryData(["activity", demoTripId])).toBeTruthy()
    })
  })

  it("wires non-blocking route loaders on /trips/:tripId and all child routes in routes.tsx", async () => {
    const { router } = await import("@/app/routes")
    const authBranch = router.routes.find((r) =>
      r.children?.some((c) => c.path === "/trips/:tripId"),
    )
    const tripRoute = authBranch?.children?.find((c) => c.path === "/trips/:tripId")
    expect(tripRoute?.loader).toBeTypeOf("function")

    const layoutRoute = tripRoute?.children?.[0]
    const childRoutes = layoutRoute?.children ?? []
    expect(childRoutes.length).toBe(8)
    for (const child of childRoutes) {
      expect(child.loader).toBeTypeOf("function")
    }

    // Verify loaders are non-blocking and swallow transient RPC errors safely
    const fakeSupabase = makeFakeSupabase({
      rpc: async () => ({ data: null, error: new Error("transient network error") }),
    })
    mockIsSupabaseEnabled.mockReturnValue(true)
    mockGetSupabase.mockReturnValue(fakeSupabase)

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <div>app</div>
        </AuthProvider>
      </QueryClientProvider>,
    )
    await waitForAuthReady()

    const expensesRoute = childRoutes.find((c) => c.path === "expenses")!
    const parentResult = (tripRoute!.loader as any)({ params: { tripId: TRIP_UUID } })
    const childResult = (expensesRoute.loader as any)({ params: { tripId: TRIP_UUID } })
    // Synchronous null return = non-blocking loader
    expect(parentResult).toBeNull()
    expect(childResult).toBeNull()

    await waitFor(() => {
      const calledRpcs = fakeSupabase._spies.rpc.mock.calls.map((c) => c[0])
      expect(calledRpcs).toContain("get_trip_details")
      expect(calledRpcs).toContain("get_trip_members_list")
      expect(calledRpcs).toContain("get_trip_expenses_list")
    })
  })
})
