import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TripLayout } from "@/layouts/TripLayout"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"

let mockSupabaseClient: any = null

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockSupabaseClient,
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

const mockAuthUser = {
  id: "u_alex",
  name: "Alex Morgan",
  email: "alex@example.com",
}

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mockAuthUser }),
}))

let mockTrip: any = {
  id: "t_lisbon",
  name: "Lisbon Long Weekend",
  destination: "Lisbon, Portugal",
  start_date: "2026-06-12",
  end_date: "2026-06-15",
  base_currency: "EUR",
  status: "active",
  created_by: "u_alex",
}

const mockMembers = [
  { user_id: "u_alex", name: "Alex Morgan", email: "alex@example.com", role: "owner" },
  { user_id: "u_sam", name: "Sam Rivera", email: "sam@example.com", role: "member" },
  { user_id: "u_jordan", name: "Jordan Lee", email: "jordan@example.com", role: "member" },
]

const mockExpenses = [
  {
    id: "e1",
    description: "Alfama Boutique Apartment",
    amount_minor: 28500,
    category: "accommodation",
    expense_date: "2026-06-12",
    expense_payers: [{ user_id: "u_alex", amount_paid_minor: 28500 }],
    expense_splits: [
      { user_id: "u_alex", amount_owed_minor: 9500 },
      { user_id: "u_sam", amount_owed_minor: 9500 },
      { user_id: "u_jordan", amount_owed_minor: 9500 },
    ],
  },
  {
    id: "e2",
    description: "Time Out Market Dinner",
    amount_minor: 13500,
    category: "food",
    expense_date: "2026-06-13",
    expense_payers: [{ user_id: "u_alex", amount_paid_minor: 13500 }],
    expense_splits: [
      { user_id: "u_alex", amount_owed_minor: 4500 },
      { user_id: "u_sam", amount_owed_minor: 4500 },
      { user_id: "u_jordan", amount_owed_minor: 4500 },
    ],
  },
]

const mockBalances = [
  { user_id: "u_alex", paid_minor: 42000, owed_minor: 14000, sent_minor: 0, received_minor: 17000, net_minor: 11000 },
  { user_id: "u_sam", paid_minor: 0, owed_minor: 14000, sent_minor: 0, received_minor: 0, net_minor: -14000 },
  { user_id: "u_jordan", paid_minor: 0, owed_minor: 14000, sent_minor: 17000, received_minor: 0, net_minor: 3000 },
]

const mockSettlements = [
  {
    id: "s1",
    from_user_id: "u_jordan",
    to_user_id: "u_alex",
    amount_minor: 17000,
    payment_method: "UPI",
    note: "Partial payment",
    settled_at: "2026-06-14T10:00:00Z",
  },
]

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trips", "detail", id], all: ["trips"] },
  useTrip: () => ({ data: mockTrip, isLoading: false, isError: false }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({ data: mockMembers, isLoading: false, isError: false }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({ data: mockExpenses, isLoading: false, isError: false, refetch: vi.fn() }),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => ({ data: mockBalances, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useSettlements: () => ({ data: mockSettlements, isLoading: false, isError: false, refetch: vi.fn() }),
}))

vi.mock("@/features/trips/api", () => ({
  listInvites: vi.fn().mockResolvedValue([
    {
      id: "inv-1",
      code: "LISBON24",
      is_active: true,
      expires_at: "2026-07-12T00:00:00Z",
      use_count: 0,
      max_uses: null,
    },
  ]),
  createInvite: vi.fn().mockResolvedValue({ id: "inv-2", code: "NEW123" }),
}))

function createSupabaseStub() {
  const chain: any = {}
  chain.on = () => chain
  chain.subscribe = () => chain
  return {
    channel: () => chain,
    removeChannel: vi.fn(),
    rpc: vi.fn().mockResolvedValue({ data: { id: "s2" }, error: null }),
  }
}

function renderTripRoute(initialEntry: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<TripOverviewPage />} />
              <Route path="balances" element={<BalancesPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe("Overview and Balances distinct roles & mobile action-first order", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseClient = null
    mockTrip = {
      id: "t_lisbon",
      name: "Lisbon Long Weekend",
      destination: "Lisbon, Portugal",
      start_date: "2026-06-12",
      end_date: "2026-06-15",
      base_currency: "EUR",
      status: "active",
      created_by: "u_alex",
    }
  })

  it("renders a single consolidated header in TripLayout with dates and currency, and no duplicate header on Overview", () => {
    renderTripRoute("/trips/t_lisbon")

    // Trip title h1 appears exactly once
    const h1s = screen.getAllByRole("heading", { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent("Lisbon Long Weekend")

    // Destination, status, dates, and currency appear in the unified TripLayout header
    expect(screen.getAllByText("Lisbon, Portugal")).toHaveLength(1)
    expect(screen.getAllByText("active")).toHaveLength(1)
    expect(screen.getByText("2026-06-12 → 2026-06-15")).toBeInTheDocument()
    expect(screen.getAllByText("EUR").length).toBeGreaterThanOrEqual(1)

    // Demo mode (supabase = null) hides active mutation actions
    expect(screen.queryByRole("link", { name: /Add new expense/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Invite traveler/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Share trip summary/i })).not.toBeInTheDocument()
  })

  it("renders active trip actions (Add expense, Invite, Share) in TripLayout when supabase is active and hides them when archived", async () => {
    mockSupabaseClient = createSupabaseStub()
    const user = userEvent.setup()

    const { unmount } = renderTripRoute("/trips/t_lisbon")

    const addLink = screen.getByRole("link", { name: /Add new expense/i })
    expect(addLink).toHaveAttribute("href", "/trips/t_lisbon/expenses/new")

    const inviteBtn = screen.getByRole("button", { name: /Invite traveler/i })
    expect(inviteBtn).toBeInTheDocument()
    await user.click(inviteBtn)
    expect(await screen.findByRole("dialog", { name: /Invite Travelers/i })).toBeInTheDocument()

    expect(screen.getByRole("button", { name: /Share trip summary/i })).toBeInTheDocument()

    unmount()

    // Archived trip renders archived banner exactly once and hides active actions
    mockTrip = { ...mockTrip, status: "archived" }
    renderTripRoute("/trips/t_lisbon")
    const archivedAlerts = screen.getAllByText(/Archived — read-only/i)
    expect(archivedAlerts).toHaveLength(1)
    expect(screen.queryByRole("link", { name: /Add new expense/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Invite traveler/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Share trip summary/i })).not.toBeInTheDocument()
  })

  it("scopes Overview to Personal Balance with Settle balances CTA, stats, Spending breakdown, and Recent Expenses without Member Breakdown or Quick Settlements", () => {
    renderTripRoute("/trips/t_lisbon")

    // Personal Balance & Settle balances CTA
    expect(screen.getByText(/Personal Balance · You are owed/i)).toBeInTheDocument()
    const settleLink = screen.getByRole("link", { name: /Settle balances/i })
    expect(settleLink).toHaveAttribute("href", "/trips/t_lisbon/balances")

    // Stats, Spending breakdown charts, and Recent Expenses
    expect(screen.getByText("Total Spending")).toBeInTheDocument()
    expect(screen.getByText("Avg / Person")).toBeInTheDocument()
    expect(screen.getByText("Spending breakdown")).toBeInTheDocument()
    expect(screen.getByText("Spending Trajectory")).toBeInTheDocument()
    expect(screen.getByText("Spending by Category")).toBeInTheDocument()
    expect(screen.getByText("Recent Expenses")).toBeInTheDocument()
    expect(screen.getByText("Alfama Boutique Apartment")).toBeInTheDocument()

    // No duplicated Member Breakdown or Quick Settlements
    expect(screen.queryByText(/Member Breakdown/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Quick Settlements/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Balances matrix/i)).not.toBeInTheDocument()
  })

  it("orders Suggested payments before Individual Positions in DOM on BalancesPage with desktop grid order classes, and omits DailyBreakdown and CategoryBreakdown", () => {
    renderTripRoute("/trips/t_lisbon/balances")

    const suggestedHeading = screen.getByRole("heading", { name: /Suggested payments/i })
    const positionsHeading = screen.getByRole("heading", { name: /Individual Positions/i })

    // Suggested payments appears BEFORE Individual Positions in DOM order (action-first on mobile)
    expect(
      suggestedHeading.compareDocumentPosition(positionsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // Desktop responsive grid order preserves Individual Positions left (lg:order-1) and Suggested payments right (lg:order-2)
    const suggestedCol = suggestedHeading.closest(".lg\\:col-span-5")
    const positionsCol = positionsHeading.closest(".lg\\:col-span-7")
    expect(suggestedCol).toHaveClass("lg:order-2")
    expect(positionsCol).toHaveClass("lg:order-1")

    // Overall / By Day / By Category switcher and SettlementHistory remain
    expect(screen.getByRole("button", { name: /Overall/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /By Day/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /By Category/i })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: /Payment history/i })).toBeInTheDocument()

    // DailyBreakdown and CategoryBreakdown are no longer mounted on BalancesPage
    expect(screen.queryByText(/Day-wise spend/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Category breakdown/i)).not.toBeInTheDocument()
  })
})
