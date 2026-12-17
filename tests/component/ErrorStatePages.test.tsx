import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes, createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ErrorState } from "@/components/feedback/ErrorState"
import { TripsPage } from "@/features/trips/TripsPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ActivityPage } from "@/features/activity/ActivityPage"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"

const mockGetSupabase = vi.fn()
vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockGetSupabase(),
}))

const mockUseTripsQuery = vi.fn()
const mockUseTrip = vi.fn()
vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { all: ["trips"], detail: (id: string) => ["trips", id] },
  useTripsQuery: () => mockUseTripsQuery(),
  useTrip: () => mockUseTrip(),
}))

const mockUseTripMembers = vi.fn()
vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: { list: (id: string) => ["trip_members", id] },
  useTripMembers: () => mockUseTripMembers(),
}))

const mockUseBalances = vi.fn()
const mockUseSettlements = vi.fn()
vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => mockUseBalances(),
  useSettlements: () => mockUseSettlements(),
}))

const mockUseExpenses = vi.fn()
const mockUseExpense = vi.fn()
const mockUseSaveExpense = vi.fn()
vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => mockUseExpenses(),
  useExpense: () => mockUseExpense(),
  useSaveExpense: () => mockUseSaveExpense(),
}))

const mockUseActivity = vi.fn()
vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => mockUseActivity(),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u_1", email: "alex@example.com" },
    session: { user: { id: "u_1" } },
  }),
}))

vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

function wrap(ui: React.ReactNode, initialEntry = "/trips/t_1") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("Shared ErrorState component", () => {
  it("renders role=alert, sanitizes raw PostgREST/Supabase errors, and wires Retry button with min-h-11", async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(
      <ErrorState
        message="PGRST204 supabase column not found for 550e8400-e29b-41d4-a716-446655440000"
        onRetry={onRetry}
      />,
    )

    const alert = screen.getByRole("alert")
    expect(within(alert).getByText("Something went wrong")).toBeInTheDocument()
    expect(within(alert).getByText("Something went wrong. Please try again.")).toBeInTheDocument()
    expect(alert.textContent).not.toMatch(/PGRST|supabase|550e8400/i)

    const retryBtn = within(alert).getByRole("button", { name: "Retry" })
    expect(retryBtn.className).toContain("min-h-11")
    await user.click(retryBtn)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it("supports inline variant for partial refresh failures", async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(
      <ErrorState
        variant="inline"
        message="Balances could not be refreshed."
        onRetry={onRetry}
      />,
    )

    const alert = screen.getByRole("alert")
    expect(within(alert).getByText("Balances could not be refreshed.")).toBeInTheDocument()
    expect(within(alert).queryByText("Something went wrong")).not.toBeInTheDocument()

    const retryBtn = within(alert).getByRole("button", { name: "Retry" })
    expect(retryBtn.className).toContain("min-h-11")
    await user.click(retryBtn)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe("Standardized ErrorState across feature pages", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSupabase.mockReturnValue({ rpc: vi.fn() })
    mockUseTrip.mockReturnValue({
      data: { id: "t_1", name: "Lisbon", base_currency: "EUR", status: "active" },
    })
    mockUseTripMembers.mockReturnValue({
      data: [{ user_id: "u_1", id: "u_1", name: "Alex", role: "owner" }],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseBalances.mockReturnValue({
      data: [{ user_id: "u_1", net_minor: 0 }],
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseExpenses.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseSettlements.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseActivity.mockReturnValue({
      data: { pages: [[]] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseExpense.mockReturnValue({
      data: null,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseSaveExpense.mockReturnValue({
      isPending: false,
      mutateAsync: vi.fn(),
    })
  })

  it("TripsPage renders ErrorState with sanitized message and Retry button on query error", async () => {
    const user = userEvent.setup()
    const refetch = vi.fn()
    mockUseTripsQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error("PostgREST PGRST301: RLS policy denied on supabase"),
      refetch,
    })

    wrap(<TripsPage />, "/trips")

    const alert = screen.getByRole("alert")
    expect(within(alert).getByText("Could not load your trips. Please try again.")).toBeInTheDocument()
    expect(alert.textContent).not.toMatch(/Supabase error|PGRST|RLS/i)

    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("BalancesPage renders ErrorState on balance load error and partial refresh/section errors", async () => {
    const user = userEvent.setup()
    const refetchBalances = vi.fn()
    mockUseBalances.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      refetch: refetchBalances,
    })

    const { unmount } = wrap(
      <Routes>
        <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
      </Routes>,
      "/trips/t_1/balances",
    )

    const alert = screen.getByRole("alert")
    expect(within(alert).getByText("Unable to load current balances.")).toBeInTheDocument()
    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    expect(refetchBalances).toHaveBeenCalledTimes(1)
    unmount()

    // Partial refresh + spending breakdown + payment history errors
    const refetchExpenses = vi.fn()
    const refetchHistory = vi.fn()
    mockUseBalances.mockReturnValue({
      data: [{ user_id: "u_1", net_minor: 0 }],
      isLoading: false,
      isFetching: false,
      isError: true,
      refetch: refetchBalances,
    })
    mockUseExpenses.mockReturnValue({
      data: [],
      isLoading: false,
      isError: true,
      refetch: refetchExpenses,
    })
    mockUseSettlements.mockReturnValue({
      data: [],
      isLoading: false,
      isError: true,
      refetch: refetchHistory,
    })

    wrap(
      <Routes>
        <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
      </Routes>,
      "/trips/t_1/balances",
    )

    const alerts = screen.getAllByRole("alert")
    expect(alerts.length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText(/Balances could not be refreshed/i)).toBeInTheDocument()
    expect(screen.getByText(/Spending breakdown could not be loaded/i)).toBeInTheDocument()
    expect(screen.getByText(/Payment history could not be loaded/i)).toBeInTheDocument()

    const retryButtons = screen.getAllByRole("button", { name: "Retry" })
    for (const btn of retryButtons) {
      await user.click(btn)
    }
    expect(refetchExpenses).toHaveBeenCalledTimes(1)
    expect(refetchHistory).toHaveBeenCalledTimes(1)
  })

  it("ActivityPage renders ErrorState for both blocking load error and inline refresh error", async () => {
    const user = userEvent.setup()
    const refetch = vi.fn()
    mockUseActivity.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    })

    const { unmount } = wrap(
      <Routes>
        <Route path="/trips/:tripId/activity" element={<ActivityPage />} />
      </Routes>,
      "/trips/t_1/activity",
    )

    expect(within(screen.getByRole("alert")).getByText("Unable to load activity.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
    unmount()

    mockUseActivity.mockReturnValue({
      data: { pages: [[]] },
      isLoading: false,
      isError: true,
      refetch,
    })

    wrap(
      <Routes>
        <Route path="/trips/:tripId/activity" element={<ActivityPage />} />
      </Routes>,
      "/trips/t_1/activity",
    )

    expect(
      within(screen.getByRole("alert")).getByText("Some activity could not be refreshed."),
    ).toBeInTheDocument()
  })

  it("ExpensesPage renders ErrorState for load error and calls refetch on Retry", async () => {
    const user = userEvent.setup()
    const refetch = vi.fn()
    mockUseExpenses.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    })

    wrap(
      <Routes>
        <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
      </Routes>,
      "/trips/t_1/expenses",
    )

    expect(within(screen.getByRole("alert")).getByText("Could not load expenses.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("ExpenseDetailPage renders ErrorState for expense load error and calls refetch on Retry", async () => {
    const user = userEvent.setup()
    const refetch = vi.fn()
    mockUseExpense.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    })

    wrap(
      <Routes>
        <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
      </Routes>,
      "/trips/t_1/expenses/exp_1",
    )

    expect(
      within(screen.getByRole("alert")).getByText("Could not load this expense."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("ExpenseFormPage renders ErrorState when existing expense fails to load", async () => {
    const user = userEvent.setup()
    const refetch = vi.fn()
    mockUseExpense.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    })

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const router = createMemoryRouter(
      [{ path: "/trips/:tripId/expenses/:expenseId/edit", element: <ExpenseFormPage /> }],
      { initialEntries: ["/trips/t_1/expenses/exp_1/edit"] },
    )
    render(
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(
      within(screen.getByRole("alert")).getByText("Could not load this expense."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})
