import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { CategoryBreakdown } from "@/features/balances/CategoryBreakdown"
import { ToastProvider } from "@/components/feedback/ToastProvider"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({
    rpc: vi.fn().mockResolvedValue({ data: { id: "s-new" }, error: null }),
    auth: { getSession: vi.fn(), getUser: vi.fn() },
  }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u-alex", email: "alex@example.com", user_metadata: { name: "Alex Morgan" } },
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trip", id] },
  useTrip: () => ({
    data: {
      id: "trip-1",
      name: "Lisbon Long Weekend",
      destination: "Lisbon, Portugal",
      status: "active",
      base_currency: "EUR",
      start_date: "2026-05-01",
      end_date: "2026-05-04",
    },
  }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u-alex", name: "Alex Morgan", role: "owner" },
      { user_id: "u-sam", name: "Sam Rivera", role: "member" },
      { user_id: "u-jordan", name: "Jordan Lee", role: "member" },
    ],
    isLoading: false,
    isError: false,
  }),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => ({
    data: [
      { user_id: "u-alex", paid_minor: 30000, owed_minor: 14000, sent_minor: 0, received_minor: 5000, net_minor: 11000 },
      { user_id: "u-sam", paid_minor: 12000, owed_minor: 14000, sent_minor: 0, received_minor: 0, net_minor: -2000 },
      { user_id: "u-jordan", paid_minor: 0, owed_minor: 14000, sent_minor: 5000, received_minor: 0, net_minor: -9000 },
    ],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useSettlements: () => ({
    data: [
      {
        id: "settle-1",
        from_user_id: "u-jordan",
        to_user_id: "u-alex",
        amount_minor: 5000,
        payment_method: "Bank transfer",
        settled_at: "2026-05-03T12:00:00Z",
        note: "Partial payment",
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

const sampleExpenses = [
  {
    id: "exp-1",
    title: "Apartment stay",
    amount_minor: 30000,
    category: "accommodation",
    incurred_on: "2026-05-01",
    expense_payers: [{ user_id: "u-alex", amount_paid_minor: 30000 }],
    expense_splits: [
      { user_id: "u-alex", amount_owed_minor: 10000 },
      { user_id: "u-sam", amount_owed_minor: 10000 },
      { user_id: "u-jordan", amount_owed_minor: 10000 },
    ],
  },
  {
    id: "exp-2",
    title: "Seafood dinner",
    amount_minor: 12000,
    category: "food",
    incurred_on: "2026-05-02",
    expense_payers: [{ user_id: "u-sam", amount_paid_minor: 12000 }],
    expense_splits: [
      { user_id: "u-alex", amount_owed_minor: 4000 },
      { user_id: "u-sam", amount_owed_minor: 4000 },
      { user_id: "u-jordan", amount_owed_minor: 4000 },
    ],
  },
]

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({
    data: sampleExpenses,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

function renderBalancesPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/trips/trip-1/balances"]}>
          <Routes>
            <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}

describe("BalancesPage two-tab split", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("defaults to Settle Up tab with Individual Positions, Suggested payments, and Payment history", () => {
    renderBalancesPage()

    const tablist = screen.getByRole("tablist", { name: /balances views/i })
    const settleTab = within(tablist).getByRole("tab", { name: "Settle Up" })
    const spendingTab = within(tablist).getByRole("tab", { name: "Spending Breakdown" })

    expect(settleTab).toHaveAttribute("aria-selected", "true")
    expect(spendingTab).toHaveAttribute("aria-selected", "false")

    // Settle Up content is visible
    expect(screen.getByRole("heading", { name: /Individual Positions \(3\)/i })).toBeInTheDocument()
    const suggestedHeading = screen.getByRole("heading", { name: /Suggested payments/i })
    expect(suggestedHeading).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: /Payment history/i })).toBeInTheDocument()

    // Suggested payments card does not use sticky top-20
    const suggestedCard = suggestedHeading.closest(".rounded-2xl")
    expect(suggestedCard).not.toBeNull()
    expect(suggestedCard?.className).not.toContain("sticky")
    expect(suggestedCard?.className).not.toContain("top-20")

    // Old 3-way switcher buttons are removed
    expect(screen.queryByRole("button", { name: /Overall/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /By Day/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /By Category/i })).not.toBeInTheDocument()

    // Spending breakdowns are NOT rendered on Settle Up tab
    expect(screen.queryByRole("heading", { name: /Spending breakdown by day/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: /Category Breakdown/i })).not.toBeInTheDocument()

    // Record payment buttons are active for eligible owner
    expect(screen.getAllByRole("button", { name: /Record payment/i }).length).toBe(2)
    expect(screen.getByRole("button", { name: /^All$/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^My debts$/i })).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: /Why this amount\?/i }).length).toBe(2)
  })

  it("switches to Spending Breakdown tab and hides settlement controls and payment history", async () => {
    const user = userEvent.setup()
    renderBalancesPage()

    const spendingTab = screen.getByRole("tab", { name: "Spending Breakdown" })
    await user.click(spendingTab)

    expect(spendingTab).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: "Settle Up" })).toHaveAttribute("aria-selected", "false")

    // Expense-only note is displayed
    expect(screen.getByRole("note")).toHaveTextContent(/exclude recorded payments/i)

    // DailyBreakdown and CategoryBreakdown are rendered
    expect(screen.getByRole("heading", { name: /Spending breakdown by day/i })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: /Category Breakdown/i })).toBeInTheDocument()

    // Settle Up sections are NOT rendered
    expect(screen.queryByRole("heading", { name: /Suggested payments/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: /Payment history/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Record payment/i })).not.toBeInTheDocument()
  })

  it("supports keyboard arrow navigation between Settle Up and Spending Breakdown tabs", async () => {
    const user = userEvent.setup()
    renderBalancesPage()

    const settleTab = screen.getByRole("tab", { name: "Settle Up" })
    const spendingTab = screen.getByRole("tab", { name: "Spending Breakdown" })

    settleTab.focus()
    expect(settleTab).toHaveFocus()

    await user.keyboard("{ArrowRight}")
    expect(spendingTab).toHaveFocus()
    expect(spendingTab).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("heading", { name: /Category Breakdown/i })).toBeInTheDocument()

    await user.keyboard("{ArrowLeft}")
    expect(settleTab).toHaveFocus()
    expect(settleTab).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("heading", { name: /Suggested payments/i })).toBeInTheDocument()
  })
})

describe("CategoryBreakdown possessive share heading", () => {
  const members = [
    { id: "u-alex", name: "Alex Morgan" },
    { id: "u-sam", name: "Sam Rivera" },
    { id: "u-jordan", name: "Jordan Lee" },
  ]

  it("shows 'Your Share' for currentUserId and '<Name>'s Share' for other selected members", async () => {
    const user = userEvent.setup()
    render(
      <CategoryBreakdown
        expenses={sampleExpenses}
        members={members}
        currentUserId="u-alex"
        baseCurrency="EUR"
      />
    )

    // Initially selected member is currentUserId (u-alex)
    expect(screen.getAllByText("Your Share").length).toBeGreaterThan(0)
    expect(screen.queryByText("Sam Rivera's Share")).not.toBeInTheDocument()

    // Select Sam Rivera
    const select = screen.getByRole("combobox", { name: /filter category breakdown by member/i })
    await user.selectOptions(select, "u-sam")

    expect(screen.getAllByText("Sam Rivera's Share").length).toBeGreaterThan(0)
    expect(screen.queryByText("Your Share")).not.toBeInTheDocument()

    // Select Jordan Lee
    await user.selectOptions(select, "u-jordan")

    expect(screen.getAllByText("Jordan Lee's Share").length).toBeGreaterThan(0)
    expect(screen.queryByText("Your Share")).not.toBeInTheDocument()

    // Switch back to signed-in user Alex Morgan
    await user.selectOptions(select, "u-alex")

    expect(screen.getAllByText("Your Share").length).toBeGreaterThan(0)
    expect(screen.queryByText("Alex Morgan's Share")).not.toBeInTheDocument()
  })
})
