import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Routes, Route } from "react-router"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { expenseKeys, useExpense } from "@/features/expenses/hooks"

const mockRpc = vi.fn()
const mockDownloadCsv = vi.fn()

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ rpc: mockRpc }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Alice" },
    session: { user: { id: "u1" } },
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({
    data: { id: "t1", name: "Big Trip", base_currency: "INR", status: "active" },
    isLoading: false,
  }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u1", name: "Alice", email: "alice@test.com", role: "owner" },
      { user_id: "u2", name: "Bob", email: "bob@test.com", role: "member" },
    ],
    isLoading: false,
  }),
}))

vi.mock("@/features/expenses/csvExport", () => ({
  downloadExpensesCsv: (...args: any[]) => mockDownloadCsv(...args),
}))

function makeExpense(i: number) {
  const day = String(28 - Math.floor(i / 5)).padStart(2, "0")
  return {
    id: `exp-${String(i).padStart(3, "0")}`,
    trip_id: "t1",
    description: `Expense #${i}`,
    amount_minor: 1000 + i,
    currency: "INR",
    category: "food",
    expense_date: `2026-08-${day}`,
    notes: null,
    receipt_path: null,
    created_by: "u1",
    created_at: `2026-08-${day}T12:00:${String(i % 60).padStart(2, "0")}Z`,
    updated_by: "u1",
    updated_at: `2026-08-${day}T12:00:${String(i % 60).padStart(2, "0")}Z`,
    deleted_at: null,
    deleted_by: null,
    expense_payers: [{ user_id: "u1", amount_paid_minor: 1000 + i }],
    expense_splits: [{ user_id: "u1", amount_owed_minor: 1000 + i }],
  }
}

function DetailProbe({ tripId, expenseId }: { tripId: string; expenseId: string }) {
  const { data, isLoading } = useExpense(tripId, expenseId)
  if (isLoading) return <div>loading-detail</div>
  return <div>detail:{data?.description ?? "none"}</div>
}

describe("Expenses cursor pagination, detail cache seeding, and on-demand CSV export", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("loads 50 expenses initially, loads page 2 via cursor on click, and exports full filtered set on demand", async () => {
    const user = userEvent.setup()
    const page1 = Array.from({ length: 50 }, (_, i) => makeExpense(i + 1))
    const page2 = Array.from({ length: 10 }, (_, i) => makeExpense(51 + i))

    mockRpc
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null })

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/trips/t1/expenses"]}>
          <Routes>
            <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText("Expense #1")).toBeInTheDocument()
    expect(screen.getByText("Expense #50")).toBeInTheDocument()
    expect(screen.queryByText("Expense #51")).not.toBeInTheDocument()
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith(
      "get_trip_expenses_page",
      expect.objectContaining({
        p_trip_id: "t1",
        p_limit: 50,
        p_cursor_id: null,
      }),
    )

    // Click Load more to fetch page 2 using cursor from item #50
    const loadMoreBtn = screen.getByRole("button", { name: /Load more/i })
    await user.click(loadMoreBtn)

    expect(await screen.findByText("Expense #51")).toBeInTheDocument()
    expect(screen.getByText("Expense #60")).toBeInTheDocument()
    expect(mockRpc).toHaveBeenCalledTimes(2)
    expect(mockRpc).toHaveBeenLastCalledWith(
      "get_trip_expenses_page",
      expect.objectContaining({
        p_trip_id: "t1",
        p_limit: 50,
        p_cursor_id: "exp-050",
        p_cursor_date: page1[49].expense_date,
        p_cursor_created_at: page1[49].created_at,
      }),
    )
    // Load more button disappears once last page has < 50 rows
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Load more/i })).not.toBeInTheDocument()
    })
  })

  it("fetches remaining pages on demand when Export CSV is clicked while more pages exist", async () => {
    const user = userEvent.setup()
    const page1 = Array.from({ length: 50 }, (_, i) => makeExpense(i + 1))
    const remaining = Array.from({ length: 15 }, (_, i) => makeExpense(51 + i))

    mockRpc
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: remaining, error: null })

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/trips/t1/expenses"]}>
          <Routes>
            <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText("Expense #1")).toBeInTheDocument()
    expect(mockRpc).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole("button", { name: /Export expenses as CSV/i }))

    await waitFor(() => {
      expect(mockDownloadCsv).toHaveBeenCalledTimes(1)
    })
    const exportedRows = mockDownloadCsv.mock.calls[0][0]
    expect(exportedRows).toHaveLength(65)
    expect(mockRpc).toHaveBeenCalledTimes(2)
    expect(mockRpc).toHaveBeenLastCalledWith(
      "get_trip_expenses_page",
      expect.objectContaining({
        p_trip_id: "t1",
        p_limit: 200,
        p_cursor_id: "exp-050",
      }),
    )
  })

  it("seeds useExpense initialData from loaded infinite list pages while revalidating via get_trip_expense_detail", async () => {
    const cached = makeExpense(1)
    const fresh = { ...cached, description: "Expense #1 (fresh)" }

    let resolveDetail!: (val: any) => void
    const detailPromise = new Promise((resolve) => {
      resolveDetail = resolve
    })
    mockRpc.mockReturnValueOnce(detailPromise)

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData(expenseKeys.page("t1", {}, 50), {
      pages: [[cached]],
      pageParams: [undefined],
    })

    render(
      <QueryClientProvider client={qc}>
        <DetailProbe tripId="t1" expenseId="exp-001" />
      </QueryClientProvider>,
    )

    // Renders cached item immediately with no loading flash
    expect(screen.getByText("detail:Expense #1")).toBeInTheDocument()
    expect(screen.queryByText("loading-detail")).not.toBeInTheDocument()

    // Background revalidation invokes get_trip_expense_detail
    expect(mockRpc).toHaveBeenCalledWith("get_trip_expense_detail", {
      p_trip_id: "t1",
      p_expense_id: "exp-001",
    })

    resolveDetail({ data: fresh, error: null })
    expect(await screen.findByText("detail:Expense #1 (fresh)")).toBeInTheDocument()
  })
})
