import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes, createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ErrorBoundary, RouteErrorBoundary } from "@/app/errors/ErrorBoundary"
import { ErrorState } from "@/components/feedback/ErrorState"
import { TripGuard } from "@/app/guards/TripGuard"
import { TripsPage } from "@/features/trips/TripsPage"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ActivityPage } from "@/features/activity/ActivityPage"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"

const mockUseTripsQuery = vi.fn()
const mockUseTrip = vi.fn()
const mockUseTripMembers = vi.fn()
const mockUseExpenses = vi.fn()
const mockUseExpense = vi.fn()
const mockUseSaveExpense = vi.fn()
const mockUseBalances = vi.fn()
const mockUseSettlements = vi.fn()
const mockUseActivity = vi.fn()
const mockGetSupabase = vi.fn()
const mockGetSignedReceiptUrl = vi.fn()

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { all: ["trips"], list: () => ["trips", "list"], detail: (id: string) => ["trips", "detail", id] },
  useTripsQuery: () => mockUseTripsQuery(),
  useTrip: (id: string) => mockUseTrip(id),
}))

vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: { all: ["trip_members"], list: (id: string) => ["trip_members", id] },
  useTripMembers: (id: string) => mockUseTripMembers(id),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: (...args: any[]) => mockUseExpenses(...args),
  useExpense: (...args: any[]) => mockUseExpense(...args),
  useSaveExpense: (...args: any[]) => mockUseSaveExpense(...args),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: (id: string) => mockUseBalances(id),
  useSettlements: (id: string) => mockUseSettlements(id),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: (id: string) => mockUseActivity(id),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockGetSupabase(),
}))

vi.mock("@/lib/receipts", () => ({
  getSignedReceiptUrl: (...args: any[]) => mockGetSignedReceiptUrl(...args),
  uploadReceipt: vi.fn(),
  validateReceiptFile: vi.fn(),
  removeReceipt: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Alice", email: "alice@example.com" },
    session: { user: { id: "u1" } },
  }),
}))

vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => ({ data: false }),
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

function createWrapper(initialEntries: string[] = ["/trips/t1"]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )
  }
}

describe("Error recovery and boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSupabase.mockReturnValue({})
    mockUseTrip.mockReturnValue({
      data: { id: "t1", name: "Goa Trip", destination: "Goa", base_currency: "INR", status: "active" },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    })
    mockUseTripMembers.mockReturnValue({
      data: [
        { user_id: "u1", name: "Alice", email: "alice@example.com", role: "owner", is_pending: false },
        { user_id: "u2", name: "Bob", email: "bob@example.com", role: "member", is_pending: false },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    mockUseExpenses.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    mockUseExpense.mockReturnValue({
      data: null,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    mockUseSaveExpense.mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    })
    mockUseBalances.mockReturnValue({
      data: [
        { user_id: "u1", paid_minor: 1000, owed_minor: 500, sent_minor: 0, received_minor: 0, net_minor: 500 },
        { user_id: "u2", paid_minor: 0, owed_minor: 500, sent_minor: 0, received_minor: 0, net_minor: -500 },
      ],
      isLoading: false,
      isError: false,
      error: null,
      isFetching: false,
      refetch: vi.fn(),
    })
    mockUseSettlements.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    mockUseActivity.mockReturnValue({
      data: { pages: [[]] },
      isLoading: false,
      isError: false,
      error: null,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    })
  })

  it("root ErrorBoundary renders fallback outside RouterProvider without throwing useHref error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    let shouldThrow = true
    function CrashInsideProviders() {
      if (shouldThrow) throw new Error("Provider init failed")
      return <div>Recovered app</div>
    }

    render(
      <ErrorBoundary>
        <CrashInsideProviders />
      </ErrorBoundary>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Something went wrong")
    const link = screen.getByRole("link", { name: "Go to trips" })
    expect(link).toHaveAttribute("href", "/trips")
    expect(link.className).toContain("min-h-11")

    const retryBtn = screen.getByRole("button", { name: "Retry" })
    expect(retryBtn.className).toContain("min-h-11")

    shouldThrow = false
    await userEvent.click(retryBtn)
    expect(screen.getByText("Recovered app")).toBeInTheDocument()
    spy.mockRestore()
  })

  it("RouteErrorBoundary sanitizes raw PostgREST/UUID errors through toUserMessage", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    function RouteCrash(): React.ReactNode {
      throw new Error("PGRST116: failed for row 123e4567-e89b-12d3-a456-426614174000")
    }
    const router = createMemoryRouter(
      [{ path: "/", element: <RouteCrash />, errorElement: <RouteErrorBoundary /> }],
      { initialEntries: ["/"] },
    )

    render(<RouterProvider router={router} />)

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("An unexpected error occurred. Please try again or return to your trips.")
    expect(alert).not.toHaveTextContent("PGRST116")
    expect(alert).not.toHaveTextContent("123e4567")
    expect(screen.getByRole("link", { name: "Back to trips" })).toHaveAttribute("href", "/trips")
    spy.mockRestore()
  })

  it("ErrorState supports role=alert, optional title, compact variant, and min-h-11 retry button", async () => {
    const onRetry = vi.fn()
    render(<ErrorState variant="compact" title="Sync paused" message="Could not refresh." onRetry={onRetry} />)
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Sync paused")
    expect(alert).toHaveTextContent("Could not refresh.")
    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it("TripGuard sanitizes raw errors via toUserMessage inside ErrorState", async () => {
    const refetch = vi.fn()
    mockUseTrip.mockReturnValue({
      data: null,
      isLoading: false,
      error: new Error("PGRST301: supabase row-level security violation"),
      refetch,
    })

    const Wrapper = createWrapper(["/trips/t1"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId" element={<TripGuard />} />
        </Routes>
      </Wrapper>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Something went wrong. Please try again.")
    expect(alert).not.toHaveTextContent("PGRST301")
    expect(alert).not.toHaveTextContent("row-level security")
    await userEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("TripsPage renders ErrorState with sanitized copy and retry instead of raw Supabase RLS banner", async () => {
    const refetch = vi.fn()
    mockUseTripsQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error("PostgREST error: permission denied for table trips"),
      refetch,
    })

    const Wrapper = createWrapper(["/trips"])
    render(
      <Wrapper>
        <TripsPage />
      </Wrapper>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Could not load trips")
    expect(alert).toHaveTextContent("Something went wrong. Please try again.")
    expect(alert).not.toHaveTextContent("Supabase error")
    expect(alert).not.toHaveTextContent("RLS")
    expect(alert).not.toHaveTextContent("PostgREST")

    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("TripSettingsPage renders ErrorState instead of 'Loading members…' on membersError and retries via refetchMembers", async () => {
    const refetchMembers = vi.fn()
    mockUseTripMembers.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("PGRST500: database unavailable"),
      refetch: refetchMembers,
    })

    const Wrapper = createWrapper(["/trips/t1/settings"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
        </Routes>
      </Wrapper>,
    )

    expect(screen.queryByText("Loading members…")).not.toBeInTheDocument()
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Could not load members")
    expect(alert).not.toHaveTextContent("PGRST500")

    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)
    expect(refetchMembers).toHaveBeenCalledTimes(1)
  })

  it("ExpenseDetailPage shows inline ErrorState with retry when getSignedReceiptUrl rejects and recovers on retry", async () => {
    mockUseExpense.mockReturnValue({
      data: {
        id: "e1",
        description: "Beach Dinner",
        category: "food",
        amount_minor: 2500,
        currency: "INR",
        expense_date: "2026-08-20",
        created_at: "2026-08-20T10:00:00Z",
        updated_at: "2026-08-20T10:00:00Z",
        created_by: "u1",
        receipt_path: "t1/e1/receipt.jpg",
        expense_payers: [{ user_id: "u1", amount_paid_minor: 2500 }],
        expense_splits: [{ user_id: "u1", amount_owed_minor: 2500 }],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })

    mockGetSignedReceiptUrl
      .mockRejectedValueOnce(new Error("supabase storage timeout"))
      .mockResolvedValueOnce("https://example.com/signed-receipt.jpg")

    const Wrapper = createWrapper(["/trips/t1/expenses/e1"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
        </Routes>
      </Wrapper>,
    )

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Could not load receipt preview. Please try again.")
    expect(alert).not.toHaveTextContent("supabase storage")
    expect(screen.queryByText("Loading receipt preview…")).not.toBeInTheDocument()

    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)

    await waitFor(() => {
      expect(screen.getByAltText("Receipt for Beach Dinner")).toHaveAttribute(
        "src",
        "https://example.com/signed-receipt.jpg",
      )
    })
    expect(mockGetSignedReceiptUrl).toHaveBeenCalledTimes(2)
  })

  it("ExpenseDetailPage renders ErrorState on expense load failure and activity load failure", async () => {
    const refetchExp = vi.fn()
    mockUseExpense.mockReturnValue({
      data: null,
      isLoading: false,
      isError: true,
      error: new Error("PGRST116"),
      refetch: refetchExp,
    })

    const Wrapper = createWrapper(["/trips/t1/expenses/e1"])
    const { unmount } = render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
        </Routes>
      </Wrapper>,
    )

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load this expense")
    await userEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetchExp).toHaveBeenCalledTimes(1)
    unmount()

    const refetchActivity = vi.fn()
    mockUseExpense.mockReturnValue({
      data: {
        id: "e1",
        description: "Taxi",
        category: "transport",
        amount_minor: 500,
        currency: "INR",
        expense_payers: [],
        expense_splits: [],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    mockUseActivity.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("PGRST500"),
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: refetchActivity,
    })

    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
        </Routes>
      </Wrapper>,
    )

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load activity.")
    await userEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetchActivity).toHaveBeenCalledTimes(1)
  })

  it("ExpensesPage renders ErrorState with role=alert and 44px Retry button on query failure", async () => {
    const refetch = vi.fn()
    mockUseExpenses.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("PostgREST timeout"),
      refetch,
    })

    const Wrapper = createWrapper(["/trips/t1/expenses"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
        </Routes>
      </Wrapper>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Could not load expenses")
    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("ExpenseFormPage renders ErrorState when loading an existing expense fails", async () => {
    const refetchExisting = vi.fn()
    mockUseExpense.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("PGRST116"),
      refetch: refetchExisting,
    })

    const router = createMemoryRouter(
      [{ path: "/trips/:tripId/expenses/:expenseId/edit", element: <ExpenseFormPage /> }],
      { initialEntries: ["/trips/t1/expenses/e1/edit"] },
    )
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Could not load this expense")
    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)
    expect(refetchExisting).toHaveBeenCalledTimes(1)
  })

  it("BalancesPage renders ErrorState on failure and preserves stale-data fallback on refresh error", async () => {
    const refetch = vi.fn()
    const refetchExpenses = vi.fn()
    const refetchHistory = vi.fn()

    mockUseBalances.mockReturnValue({
      data: [
        { user_id: "u1", paid_minor: 1000, owed_minor: 500, sent_minor: 0, received_minor: 0, net_minor: 500 },
        { user_id: "u2", paid_minor: 0, owed_minor: 500, sent_minor: 0, received_minor: 0, net_minor: -500 },
      ],
      isLoading: false,
      isError: true,
      error: new Error("network error"),
      isFetching: false,
      refetch,
    })
    mockUseExpenses.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("expenses failed"),
      refetch: refetchExpenses,
    })
    mockUseSettlements.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("history failed"),
      refetch: refetchHistory,
    })

    const Wrapper = createWrapper(["/trips/t1/balances"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
        </Routes>
      </Wrapper>,
    )

    // Stale data is still visible
    expect(screen.getByText("Balances & Settlements")).toBeInTheDocument()
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toHaveLength(3)
    expect(alerts[0]).toHaveTextContent("Balances could not be refreshed. Payment recording is disabled.")
    expect(alerts[1]).toHaveTextContent("Spending breakdown could not be loaded.")
    expect(alerts[2]).toHaveTextContent("Payment history could not be loaded.")

    const retryButtons = screen.getAllByRole("button", { name: "Retry" })
    expect(retryButtons).toHaveLength(3)
    for (const btn of retryButtons) {
      expect(btn.className).toContain("min-h-11")
    }
    await userEvent.click(retryButtons[0])
    await userEvent.click(retryButtons[1])
    await userEvent.click(retryButtons[2])
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(refetchExpenses).toHaveBeenCalledTimes(1)
    expect(refetchHistory).toHaveBeenCalledTimes(1)
  })

  it("ActivityPage renders ErrorState on failure and preserves stale-data fallback on refresh error", async () => {
    const refetch = vi.fn()
    mockUseActivity.mockReturnValue({
      data: {
        pages: [[{ id: "a1", action: "create", entity_type: "expense", entity_id: "e1", actor_user_id: "u1", created_at: "2026-08-20T10:00:00Z" }]],
      },
      isLoading: false,
      isError: true,
      error: new Error("refresh failed"),
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch,
    })

    const Wrapper = createWrapper(["/trips/t1/activity"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId/activity" element={<ActivityPage />} />
        </Routes>
      </Wrapper>,
    )

    // Stale data preserved
    expect(screen.getByText("Activity log")).toBeInTheDocument()
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Some activity could not be refreshed.")
    const retry = screen.getByRole("button", { name: "Retry" })
    expect(retry.className).toContain("min-h-11")
    await userEvent.click(retry)
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("TripOverviewPage renders ErrorState with role=alert for expensesError and balancesError", async () => {
    const refetchExpenses = vi.fn()
    const refetchBalances = vi.fn()
    mockUseExpenses.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("expenses failed"),
      refetch: refetchExpenses,
    })
    mockUseBalances.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("balances failed"),
      isFetching: false,
      refetch: refetchBalances,
    })

    const Wrapper = createWrapper(["/trips/t1"])
    render(
      <Wrapper>
        <Routes>
          <Route path="/trips/:tripId" element={<TripOverviewPage />} />
        </Routes>
      </Wrapper>,
    )

    const alerts = screen.getAllByRole("alert")
    expect(alerts[0]).toHaveTextContent("Expenses could not be loaded.")
    expect(alerts[1]).toHaveTextContent("Current balance unavailable.")
    const retryButtons = screen.getAllByRole("button", { name: "Retry" })
    expect(retryButtons).toHaveLength(2)
    for (const btn of retryButtons) {
      expect(btn.className).toContain("min-h-11")
    }
    await userEvent.click(retryButtons[0])
    await userEvent.click(retryButtons[1])
    expect(refetchExpenses).toHaveBeenCalledTimes(1)
    expect(refetchBalances).toHaveBeenCalledTimes(1)
  })
})
