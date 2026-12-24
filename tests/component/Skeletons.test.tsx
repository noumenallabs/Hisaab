import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { ActivityPage } from "@/features/activity/ActivityPage"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => null,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u_1", name: "Alex Morgan", email: "alex@example.com" },
    session: { user: { id: "u_1" } },
  }),
}))

vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

const mockUseTrip = vi.fn()
vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trips", "detail", id], all: ["trips"] },
  useTrip: (...args: unknown[]) => mockUseTrip(...args),
}))

const mockUseTripMembers = vi.fn()
vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: (...args: unknown[]) => mockUseTripMembers(...args),
}))

const mockUseExpenses = vi.fn()
const mockUseExpense = vi.fn()
vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: (...args: unknown[]) => mockUseExpenses(...args),
  useExpense: (...args: unknown[]) => mockUseExpense(...args),
}))

const mockUseBalances = vi.fn()
vi.mock("@/features/balances/hooks", () => ({
  useBalances: (...args: unknown[]) => mockUseBalances(...args),
}))

const mockUseActivity = vi.fn()
vi.mock("@/features/activity/hooks", () => ({
  useActivity: (...args: unknown[]) => mockUseActivity(...args),
}))

function wrap(ui: React.ReactElement, initialEntry: string, routePath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path={routePath} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe("Layout-matched composite skeletons across core trip views", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseTrip.mockReturnValue({
      data: {
        id: "t_1",
        name: "Lisbon Weekend",
        destination: "Lisbon",
        base_currency: "EUR",
        status: "active",
      },
      isLoading: false,
    })
    mockUseTripMembers.mockReturnValue({
      data: [{ user_id: "u_1", name: "Alex Morgan", role: "owner" }],
      isLoading: false,
      isError: false,
    })
    mockUseExpenses.mockReturnValue({
      data: [
        {
          id: "e_1",
          description: "Dinner",
          amount_minor: 5000,
          category: "food",
          expense_date: "2026-06-13",
          expense_payers: [{ user_id: "u_1", amount_paid_minor: 5000 }],
          expense_splits: [{ user_id: "u_1", amount_owed_minor: 5000 }],
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseExpense.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseBalances.mockReturnValue({
      data: [{ user_id: "u_1", paid_minor: 5000, owed_minor: 5000, net_minor: 0 }],
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    })
    mockUseActivity.mockReturnValue({
      data: { pages: [[]] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
  })

  it("renders ExpenseListSkeleton with role=status in ExpensesPage while loading", () => {
    mockUseExpenses.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    })

    wrap(<ExpensesPage />, "/trips/t_1/expenses", "/trips/:tripId/expenses")
    const status = screen.getByRole("status", { name: "Loading expenses" })
    expect(status).toBeInTheDocument()
  })

  it("renders ExpenseDetailSkeleton with role=status in ExpenseDetailPage while loading", () => {
    mockUseExpense.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    })

    wrap(
      <ExpenseDetailPage />,
      "/trips/t_1/expenses/e_1",
      "/trips/:tripId/expenses/:expenseId"
    )
    const status = screen.getByRole("status", { name: "Loading expense" })
    expect(status).toBeInTheDocument()
  })

  it("renders ActivitySkeleton with role=status in ActivityPage while loading", () => {
    mockUseActivity.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    })

    wrap(<ActivityPage />, "/trips/t_1/activity", "/trips/:tripId/activity")
    const status = screen.getByRole("status", { name: "Loading activity" })
    expect(status).toBeInTheDocument()
  })

  it("renders TripOverviewSkeleton in TripOverviewPage when trip is loading", () => {
    mockUseTrip.mockReturnValue({ data: undefined, isLoading: true })

    wrap(<TripOverviewPage />, "/trips/t_1", "/trips/:tripId")
    const status = screen.getByRole("status", { name: "Loading trip overview" })
    expect(status).toBeInTheDocument()
  })

  it("renders PersonalStandingSkeleton and QuickSettlementsSkeleton during balancesLoading with no unavailable copy", () => {
    mockUseBalances.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      isFetching: true,
      refetch: vi.fn(),
    })

    wrap(<TripOverviewPage />, "/trips/t_1", "/trips/:tripId")

    expect(
      screen.getByRole("status", { name: "Loading personal balance" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("status", { name: "Loading quick settlements" })
    ).toBeInTheDocument()
    expect(screen.queryByText(/Current balances unavailable/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Loading your balance/i)).not.toBeInTheDocument()
  })

  it("shows unavailable fallback only after balancesLoading finishes without complete data", () => {
    mockUseBalances.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      isFetching: false,
      refetch: vi.fn(),
    })

    wrap(<TripOverviewPage />, "/trips/t_1", "/trips/:tripId")
    expect(screen.getByText(/Current balance unavailable/i)).toBeInTheDocument()
    expect(screen.getByText(/Current balances unavailable/i)).toBeInTheDocument()
  })
})
