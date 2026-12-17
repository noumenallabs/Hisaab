import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, cleanup } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TripLayout } from "@/layouts/TripLayout"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ActivityPage } from "@/features/activity/ActivityPage"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"

const mockTrip = {
  id: "trip-1",
  name: "Goa Vacation",
  destination: "Goa, India",
  status: "active",
  base_currency: "INR",
  start_date: "2026-08-14",
  end_date: "2026-08-18",
}

const mockMembers = [
  { user_id: "u1", id: "u1", name: "Arun", email: "arun@example.com", role: "owner" },
  { user_id: "u2", id: "u2", name: "Priya", email: "priya@example.com", role: "member" },
]

const mockExpenses = [
  {
    id: "e1",
    trip_id: "trip-1",
    description: "Beach Dinner",
    amount_minor: 200000,
    currency: "INR",
    category: "food",
    expense_date: "2026-08-14",
    created_by: "u1",
    created_at: "2026-08-14T12:00:00Z",
    updated_at: "2026-08-14T12:00:00Z",
    expense_payers: [{ user_id: "u1", amount_paid_minor: 200000 }],
    expense_splits: [
      { user_id: "u1", amount_owed_minor: 100000 },
      { user_id: "u2", amount_owed_minor: 100000 },
    ],
  },
]

const mockBalances = [
  { user_id: "u1", paid_minor: 200000, owed_minor: 100000, sent_minor: 0, received_minor: 0, net_minor: 100000 },
  { user_id: "u2", paid_minor: 0, owed_minor: 100000, sent_minor: 0, received_minor: 0, net_minor: -100000 },
]

vi.mock("@/lib/supabase", () => ({ getSupabase: () => null }))
vi.mock("@/lib/network", () => ({ useOnline: () => true }))
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Arun", email: "arun@example.com" },
    session: { user: { id: "u1" } },
  }),
}))
vi.mock("@/lib/useAdmin", () => ({ useIsAdmin: () => ({ data: false }) }))
vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { all: ["trips"], detail: (id: string) => ["trips", id] },
  useTrip: () => ({ data: mockTrip, isLoading: false, isError: false }),
}))
vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: { list: (id: string) => ["trip_members", id] },
  useTripMembers: () => ({ data: mockMembers, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({ data: mockExpenses, isLoading: false, isError: false, refetch: vi.fn() }),
  useExpense: () => ({ data: mockExpenses[0], isLoading: false, isError: false, refetch: vi.fn() }),
  useSaveExpense: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => ({
    data: mockBalances,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useSettlements: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => ({
    data: { pages: [[]] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
}))

function renderTripRoute(initialEntry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: "/trips/:tripId",
        element: <TripLayout />,
        children: [
          { index: true, element: <TripOverviewPage /> },
          { path: "expenses", element: <ExpensesPage /> },
          { path: "expenses/new", element: <ExpenseFormPage /> },
          { path: "expenses/:expenseId", element: <ExpenseDetailPage /> },
          { path: "balances", element: <BalancesPage /> },
          { path: "activity", element: <ActivityPage /> },
          { path: "settings", element: <TripSettingsPage /> },
        ],
      },
    ],
    { initialEntries: [initialEntry] },
  )
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe("Trip route heading hierarchy", () => {
  beforeEach(() => {
    cleanup()
    localStorage.clear()
  })

  it.each([
    ["overview", "/trips/trip-1"],
    ["expenses", "/trips/trip-1/expenses"],
    ["new expense form", "/trips/trip-1/expenses/new"],
    ["expense detail", "/trips/trip-1/expenses/e1"],
    ["balances", "/trips/trip-1/balances"],
    ["activity", "/trips/trip-1/activity"],
    ["settings", "/trips/trip-1/settings"],
  ])("renders exactly one <h1> on %s route (%s)", (_label, path) => {
    const { container } = renderTripRoute(path)
    const h1s = container.querySelectorAll("h1")
    expect(h1s.length).toBe(1)
    expect(h1s[0].textContent).toContain("Goa Vacation")
  })

  it("renders exactly one <h1> on ExpenseFormPage recovery (pendingSave) state", () => {
    const tripUuid = "11111111-1111-4111-8111-111111111111"
    const userUuid = "22222222-2222-4222-8222-222222222222"
    const reqUuid = "33333333-3333-4333-8333-333333333333"
    localStorage.setItem(
      `tripsplit:pending-expense:u1:${tripUuid}:new`,
      JSON.stringify({
        requestId: reqUuid,
        tripId: tripUuid,
        description: "Interrupted Taxi",
        amountMinor: 50000,
        currency: "INR",
        category: "transport",
        expenseDate: "2026-08-14",
        payers: [{ userId: userUuid, amountPaidMinor: 50000 }],
        splits: [{ userId: userUuid, amountOwedMinor: 50000 }],
      }),
    )

    const { container } = renderTripRoute(`/trips/${tripUuid}/expenses/new`)
    const h1s = container.querySelectorAll("h1")
    expect(h1s.length).toBe(1)
    expect(h1s[0].textContent).toContain("Goa Vacation")
    expect(container.querySelector("h2")?.textContent).toContain("Confirm your expense was saved")
  })

  it("uses consistent SectionHeader styling across BalancesPage sections", () => {
    const { container } = renderTripRoute("/trips/trip-1/balances")
    const sectionHeaders = Array.from(container.querySelectorAll('[data-section-header="true"]'))
    expect(sectionHeaders.length).toBeGreaterThanOrEqual(5)
    for (const h of sectionHeaders) {
      expect(h.tagName).toBe("H2")
      expect(h).toHaveClass("text-base", "font-semibold", "tracking-tight", "text-ink")
      expect(h).not.toHaveClass("uppercase")
    }
  })
})
