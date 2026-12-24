import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import * as balanceMath from "@/features/balances/balanceMath"
import * as categoryMath from "@/features/balances/categoryMath"
import * as dayMath from "@/features/balances/dayMath"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { CategoryBreakdown } from "@/features/balances/CategoryBreakdown"
import { ActivityPage } from "@/features/activity/ActivityPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ from: vi.fn() }),
}))

const mockAuthUser = {
  id: "u_arun",
  name: "Arun Menon",
  email: "arun@example.com",
}
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mockAuthUser }),
}))

const mockTripData = {
  id: "t_goa",
  name: "Goa Vacation",
  destination: "Goa, India",
  start_date: "2026-08-20",
  end_date: "2026-08-25",
  base_currency: "INR",
  status: "active",
  created_by: "u_arun",
}

const mockMembers = [
  { user_id: "u_arun", name: "Arun Menon", email: "arun@example.com", role: "owner" },
  { user_id: "u_sneha", name: "Sneha Rao", email: "sneha@example.com", role: "member" },
  { user_id: "u_dev", name: "Dev Patel", email: "dev@example.com", role: "member" },
]

const mockExpenses = [
  {
    id: "e1",
    description: "Beach Villa Stay",
    amount_minor: 1500000,
    category: "accommodation",
    expense_date: "2026-08-20",
    expense_payers: [{ user_id: "u_arun", amount_paid_minor: 1500000 }],
    expense_splits: [
      { user_id: "u_arun", amount_owed_minor: 500000 },
      { user_id: "u_sneha", amount_owed_minor: 500000 },
      { user_id: "u_dev", amount_owed_minor: 500000 },
    ],
  },
  {
    id: "e2",
    description: "Seafood Shack",
    amount_minor: 600000,
    category: "food",
    expense_date: "2026-08-21",
    expense_payers: [{ user_id: "u_sneha", amount_paid_minor: 600000 }],
    expense_splits: [
      { user_id: "u_arun", amount_owed_minor: 200000 },
      { user_id: "u_sneha", amount_owed_minor: 200000 },
      { user_id: "u_dev", amount_owed_minor: 200000 },
    ],
  },
]

const mockBalances = [
  { user_id: "u_arun", paid_minor: 1500000, owed_minor: 700000, net_minor: 800000 },
  { user_id: "u_sneha", paid_minor: 600000, owed_minor: 700000, net_minor: -100000 },
  { user_id: "u_dev", paid_minor: 0, owed_minor: 700000, net_minor: -700000 },
]

const mockSettlements: any[] = []

const mockUseActivity = vi.fn()

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trips", "detail", id], all: ["trips"] },
  useTrip: vi.fn(() => ({ data: mockTripData, isLoading: false })),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: vi.fn(() => ({ data: mockMembers, isLoading: false, isError: false })),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: vi.fn(() => ({
    data: mockExpenses,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  })),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: vi.fn(() => ({
    data: mockBalances,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  })),
  useSettlements: vi.fn(() => ({
    data: mockSettlements,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  })),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => mockUseActivity(),
}))

function renderWithProviders(ui: React.ReactElement, initialEntry: string, routePath: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path={routePath} element={ui} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}

describe("Aggregation memoization regressions", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("TripOverviewPage does not re-run aggregations or call computeDayTimeline on category hovers", async () => {
    const simplifySpy = vi.spyOn(balanceMath, "simplifyDebts")
    const groupCategorySpy = vi.spyOn(categoryMath, "computeGroupCategorySummary")
    const dailyTotalsSpy = vi.spyOn(dayMath, "computeDailySpendTotals")
    const dayTimelineSpy = vi.spyOn(dayMath, "computeDayTimeline")

    renderWithProviders(<TripOverviewPage />, "/trips/t_goa", "/trips/:tripId")

    // Overview must use lightweight daily totals, never computeDayTimeline
    expect(dayTimelineSpy).not.toHaveBeenCalled()
    expect(simplifySpy).toHaveBeenCalledTimes(1)
    expect(groupCategorySpy).toHaveBeenCalledTimes(1)
    expect(dailyTotalsSpy).toHaveBeenCalledTimes(1)

    // Open collapsed details and hover repeatedly across category legend items and donut arcs
    const summary = screen.getByText("Spending breakdown")
    fireEvent.click(summary)

    const stayPill = screen.getByText("Stay & Lodging").closest("div")!
    const foodPill = screen.getByText("Food & Dining").closest("div")!
    const donutArcs = screen.getAllByRole("graphics-symbol", { hidden: true })

    for (let i = 0; i < 10; i++) {
      fireEvent.mouseEnter(stayPill)
      expect(stayPill.className).toContain("border-brand/40")
      fireEvent.mouseLeave(stayPill)

      fireEvent.mouseEnter(foodPill)
      expect(foodPill.className).toContain("border-brand/40")
      fireEvent.mouseLeave(foodPill)
    }

    // Hover donut arc directly
    fireEvent.mouseEnter(donutArcs[0])
    fireEvent.mouseLeave(donutArcs[0])

    // Zero additional aggregation calls across all hover events
    expect(simplifySpy).toHaveBeenCalledTimes(1)
    expect(groupCategorySpy).toHaveBeenCalledTimes(1)
    expect(dailyTotalsSpy).toHaveBeenCalledTimes(1)
    expect(dayTimelineSpy).not.toHaveBeenCalled()
  })

  it("BalancesPage preserves memoized transfers and summaries when toggling filters and view modes", async () => {
    const user = userEvent.setup()
    const simplifySpy = vi.spyOn(balanceMath, "simplifyDebts")
    const groupCategorySpy = vi.spyOn(categoryMath, "computeGroupCategorySummary")
    const dayTimelineSpy = vi.spyOn(dayMath, "computeDayTimeline")

    renderWithProviders(<BalancesPage />, "/trips/t_goa/balances", "/trips/:tripId/balances")

    // Initial render: simplifyDebts is called once for overall balances + once per active day inside computeDayTimeline
    const initialSimplifyCalls = simplifySpy.mock.calls.length
    const initialGroupCatCalls = groupCategorySpy.mock.calls.length
    const initialDayTimelineCalls = dayTimelineSpy.mock.calls.length

    expect(initialSimplifyCalls).toBeGreaterThan(0)
    expect(initialGroupCatCalls).toBe(1)
    expect(initialDayTimelineCalls).toBe(1)

    // Toggle debt filter All <-> My debts
    await user.click(screen.getByRole("button", { name: "My debts" }))
    await user.click(screen.getByRole("button", { name: "All" }))

    // Toggle view modes Overall -> By Day -> By Category -> Overall
    await user.click(screen.getByRole("button", { name: /By Day/i }))
    await user.click(screen.getByRole("button", { name: /By Category/i }))
    await user.click(screen.getByRole("button", { name: /Overall/i }))

    expect(simplifySpy).toHaveBeenCalledTimes(initialSimplifyCalls)
    expect(groupCategorySpy).toHaveBeenCalledTimes(initialGroupCatCalls)
    expect(dayTimelineSpy).toHaveBeenCalledTimes(initialDayTimelineCalls)
  })

  it("CategoryBreakdown computes only the active mode and skips recomputation on expand/collapse", async () => {
    const user = userEvent.setup()
    const memberSpy = vi.spyOn(categoryMath, "computeCategoryBreakdown")
    const groupSpy = vi.spyOn(categoryMath, "computeGroupCategorySummary")

    const members = [
      { id: "u_arun", name: "Arun Menon" },
      { id: "u_sneha", name: "Sneha Rao" },
    ]

    render(
      <CategoryBreakdown
        expenses={mockExpenses}
        members={members}
        currentUserId="u_arun"
        baseCurrency="INR"
      />
    )

    // Starts on currentUserId ("u_arun") — only member breakdown runs
    expect(memberSpy).toHaveBeenCalledTimes(1)
    expect(groupSpy).toHaveBeenCalledTimes(0)

    // Collapse and re-expand — neither aggregation should re-run
    await user.click(screen.getByRole("button", { name: /Collapse breakdown/i }))
    await user.click(screen.getByRole("button", { name: /Expand breakdown/i }))
    expect(memberSpy).toHaveBeenCalledTimes(1)
    expect(groupSpy).toHaveBeenCalledTimes(0)

    // Switch to group mode — only groupSummary runs
    await user.selectOptions(
      screen.getByRole("combobox", { name: /Filter category breakdown by member/i }),
      "group"
    )
    expect(memberSpy).toHaveBeenCalledTimes(1)
    expect(groupSpy).toHaveBeenCalledTimes(1)

    // Collapse and re-expand in group mode — neither aggregation should re-run
    await user.click(screen.getByRole("button", { name: /Collapse breakdown/i }))
    await user.click(screen.getByRole("button", { name: /Expand breakdown/i }))
    expect(memberSpy).toHaveBeenCalledTimes(1)
    expect(groupSpy).toHaveBeenCalledTimes(1)
  })

  it("ActivityPage does not re-flatten or re-deduplicate q.data.pages when filter changes", async () => {
    const user = userEvent.setup()
    const pagesData = [
      [
        {
          id: "act_1",
          action: "create",
          entity_type: "expense",
          entity_id: "e1",
          actor_user_id: "u_arun",
          created_at: "2026-08-20T10:00:00Z",
          changed_fields: [],
        },
        {
          id: "act_2",
          action: "settle",
          entity_type: "settlement",
          entity_id: "s1",
          actor_user_id: "u_sneha",
          created_at: "2026-08-21T10:00:00Z",
          changed_fields: [],
        },
        {
          id: "act_1", // duplicate id to verify deduplication runs once
          action: "create",
          entity_type: "expense",
          entity_id: "e1",
          actor_user_id: "u_arun",
          created_at: "2026-08-20T10:00:00Z",
          changed_fields: [],
        },
      ],
    ]
    const flatSpy = vi.spyOn(pagesData, "flat")

    mockUseActivity.mockReturnValue({
      isLoading: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      data: { pages: pagesData },
      refetch: vi.fn(),
      fetchNextPage: vi.fn(),
    })

    renderWithProviders(<ActivityPage />, "/trips/t_goa/activity", "/trips/:tripId/activity")

    expect(flatSpy).toHaveBeenCalledTimes(1)

    // Change filter across tabs
    await user.click(screen.getByRole("button", { name: "expenses" }))
    await user.click(screen.getByRole("button", { name: "settlements" }))
    await user.click(screen.getByRole("button", { name: "members" }))
    await user.click(screen.getByRole("button", { name: "all" }))

    // q.data.pages reference did not change, so flattening & deduplication must not re-run
    expect(flatSpy).toHaveBeenCalledTimes(1)
  })
})
