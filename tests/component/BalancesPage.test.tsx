import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BalancesPage } from "@/features/balances/BalancesPage"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => null,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u_1", email: "alex@example.com" } }),
}))

vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({
    data: {
      id: "t_1",
      name: "Lisbon Long Weekend",
      base_currency: "EUR",
      status: "active",
      start_date: "2026-06-12",
    },
  }),
  tripKeys: {
    all: ["trips"],
    detail: (id: string) => ["trips", id],
  },
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u_1", name: "Alex Morgan" },
      { user_id: "u_2", name: "Sam Rivera" },
      { user_id: "u_3", name: "Jordan Lee" },
    ],
    isLoading: false,
    isError: false,
  }),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => ({
    data: [
      { user_id: "u_1", paid_minor: 30000, owed_minor: 14000, sent_minor: 0, received_minor: 5000, net_minor: 11000 },
      { user_id: "u_2", paid_minor: 12000, owed_minor: 14000, sent_minor: 0, received_minor: 0, net_minor: -2000 },
      { user_id: "u_3", paid_minor: 0, owed_minor: 14000, sent_minor: 5000, received_minor: 0, net_minor: -9000 },
    ],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useSettlements: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({
    data: [
      {
        id: "exp_1",
        title: "Apartment stay",
        amount_minor: 30000,
        category: "lodging",
        expense_date: "2026-06-12",
        deleted_at: null,
        expense_payers: [{ user_id: "u_1", paid_minor: 30000 }],
        expense_splits: [
          { user_id: "u_1", owed_minor: 10000 },
          { user_id: "u_2", owed_minor: 10000 },
          { user_id: "u_3", owed_minor: 10000 },
        ],
      },
      {
        id: "exp_2",
        title: "Dinner",
        amount_minor: 12000,
        category: "food",
        expense_date: "2026-06-13",
        deleted_at: null,
        expense_payers: [{ user_id: "u_2", paid_minor: 12000 }],
        expense_splits: [
          { user_id: "u_1", owed_minor: 4000 },
          { user_id: "u_2", owed_minor: 4000 },
          { user_id: "u_3", owed_minor: 4000 },
        ],
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

describe("BalancesPage segmented controls", () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  function renderPage() {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/trips/t_1/balances"]}>
          <Routes>
            <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
  }

  it("styles the All / My debts toggle directly without a sliding indicator or wrapping", async () => {
    const user = userEvent.setup()
    renderPage()

    const allButton = screen.getByRole("button", { name: /^All$/i })
    const myDebtsButton = screen.getByRole("button", { name: /^My debts$/i })
    const container = allButton.parentElement!

    expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(container.innerHTML).not.toContain("translateX")

    expect(allButton).toHaveAttribute("aria-pressed", "true")
    expect(myDebtsButton).toHaveAttribute("aria-pressed", "false")
    expect(allButton.className).toContain("bg-surface")
    expect(allButton.className).toContain("text-brand")
    expect(allButton.className).toContain("font-bold")
    expect(allButton.className).toContain("whitespace-nowrap")
    expect(myDebtsButton.className).toContain("whitespace-nowrap")
    expect(myDebtsButton.className).not.toContain("bg-surface")

    await user.click(myDebtsButton)

    expect(myDebtsButton).toHaveAttribute("aria-pressed", "true")
    expect(allButton).toHaveAttribute("aria-pressed", "false")
    expect(myDebtsButton.className).toContain("bg-surface")
    expect(myDebtsButton.className).toContain("text-brand")
    expect(myDebtsButton.className).toContain("font-bold")
    expect(allButton.className).not.toContain("bg-surface")
  })

  it("styles the Overall / By Day / By Category view mode switcher directly without a sliding indicator", async () => {
    const user = userEvent.setup()
    renderPage()

    const overallButton = screen.getByRole("button", { name: /Overall/i })
    const byDayButton = screen.getByRole("button", { name: /By Day \(2\)/i })
    const byCategoryButton = screen.getByRole("button", { name: /By Category/i })
    const container = overallButton.parentElement!

    expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(container.innerHTML).not.toContain("translateX")
    expect(container.className).toContain("overflow-x-auto")

    for (const btn of [overallButton, byDayButton, byCategoryButton]) {
      expect(btn.className).toContain("whitespace-nowrap")
    }

    expect(overallButton).toHaveAttribute("aria-pressed", "true")
    expect(byDayButton).toHaveAttribute("aria-pressed", "false")
    expect(byCategoryButton).toHaveAttribute("aria-pressed", "false")
    expect(overallButton.className).toContain("bg-surface")
    expect(overallButton.className).toContain("text-brand")

    await user.click(byDayButton)
    expect(byDayButton).toHaveAttribute("aria-pressed", "true")
    expect(overallButton).toHaveAttribute("aria-pressed", "false")
    expect(byDayButton.className).toContain("bg-surface")
    expect(overallButton.className).not.toContain("bg-surface")

    await user.click(byCategoryButton)
    expect(byCategoryButton).toHaveAttribute("aria-pressed", "true")
    expect(byDayButton).toHaveAttribute("aria-pressed", "false")
    expect(byCategoryButton.className).toContain("bg-surface")
    expect(byDayButton.className).not.toContain("bg-surface")
  })
})
