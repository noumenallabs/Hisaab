import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"

const mockSoftDelete = vi.fn()
const mockRestore = vi.fn()
const mockUseExpense = vi.fn()
const mockUseExpenses = vi.fn()
const mockUseTrip = vi.fn()

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ rpc: vi.fn() }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u-creator" } },
    user: { id: "u-creator" },
  }),
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => mockUseTrip(),
  tripKeys: { detail: (id: string) => ["trips", "detail", id] },
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u-owner", name: "Alice", role: "owner" },
      { user_id: "u-creator", name: "Bob", role: "member" },
      { user_id: "u-other", name: "Cara", role: "member" },
    ],
  }),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => ({ data: { pages: [] }, isError: false, hasNextPage: false }),
}))

vi.mock("@/features/expenses/api", () => ({
  softDeleteExpense: (...args: any[]) => mockSoftDelete(...args),
  restoreExpense: (...args: any[]) => mockRestore(...args),
}))

vi.mock("@/features/expenses/hooks", () => ({
  expenseKeys: {
    all: ["expenses"],
    list: (tripId: string) => ["expenses", tripId],
  },
  useExpense: (...args: any[]) => mockUseExpense(...args),
  useExpenses: (...args: any[]) => mockUseExpenses(...args),
}))

describe("Expense creator restore and delete undo toast", () => {
  let qc: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockUseTrip.mockReturnValue({
      data: { id: "t-1", name: "Goa", base_currency: "INR", status: "active" },
    })
  })

  it("shows an Undo toast after non-owner creator deletes an expense and restores it after navigation", async () => {
    mockSoftDelete.mockResolvedValueOnce(undefined)
    mockRestore.mockResolvedValueOnce(undefined)
    mockUseExpense.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        id: "exp-1",
        trip_id: "t-1",
        description: "Taxi ride",
        amount_minor: 25000,
        currency: "INR",
        category: "transport",
        expense_date: "2026-04-02",
        created_by: "u-creator",
        created_at: "2026-04-02T09:00:00Z",
        updated_at: "2026-04-02T09:00:00Z",
        deleted_at: null,
        expense_payers: [{ user_id: "u-creator", amount_paid_minor: 25000 }],
        expense_splits: [{ user_id: "u-creator", amount_owed_minor: 25000 }],
      },
    })

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/trips/t-1/expenses/exp-1"]}>
            <Routes>
              <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
              <Route path="/trips/:tripId/expenses" element={<div>Expenses list page</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    const confirmButtons = screen.getAllByRole("button", { name: "Delete" })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])

    expect(await screen.findByText("Expenses list page")).toBeInTheDocument()
    expect(mockSoftDelete).toHaveBeenCalledTimes(1)

    const undoBtn = await screen.findByRole("button", { name: "Undo" })
    fireEvent.click(undoBtn)

    await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(1))
    expect(mockRestore.mock.calls[0][0]).toBe("exp-1")
    expect(await screen.findByText("Expense restored")).toBeInTheDocument()
  })

  it("allows a non-owner creator to restore their deleted expense on an active trip, but hides it when settled", async () => {
    mockRestore.mockResolvedValueOnce(undefined)
    mockUseExpense.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        id: "exp-2",
        trip_id: "t-1",
        description: "Deleted dinner",
        amount_minor: 40000,
        currency: "INR",
        category: "food",
        expense_date: "2026-04-02",
        created_by: "u-creator",
        created_at: "2026-04-02T09:00:00Z",
        updated_at: "2026-04-02T09:00:00Z",
        deleted_at: "2026-04-02T10:00:00Z",
        expense_payers: [{ user_id: "u-creator", amount_paid_minor: 40000 }],
        expense_splits: [{ user_id: "u-creator", amount_owed_minor: 40000 }],
      },
    })

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/trips/t-1/expenses/exp-2"]}>
            <Routes>
              <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
              <Route path="/trips/:tripId/expenses" element={<div>Expenses list page</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Restore" }))
    await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(1))
    unmount()

    mockUseTrip.mockReturnValue({
      data: { id: "t-1", name: "Goa", base_currency: "INR", status: "settled" },
    })

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/trips/t-1/expenses/exp-2"]}>
            <Routes>
              <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    expect(screen.queryByRole("button", { name: "Restore" })).not.toBeInTheDocument()
  })

  it("lets a non-owner creator toggle Show deleted on ExpensesPage and only see their own deleted expenses", () => {
    mockUseExpenses.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        {
          id: "exp-active",
          description: "Beach lunch",
          amount_minor: 10000,
          category: "food",
          expense_date: "2026-04-02",
          created_by: "u-owner",
          deleted_at: null,
          expense_payers: [{ user_id: "u-owner", amount_paid_minor: 10000 }],
          expense_splits: [{ user_id: "u-creator", amount_owed_minor: 10000 }],
        },
        {
          id: "exp-my-deleted",
          description: "My deleted cab",
          amount_minor: 5000,
          category: "transport",
          expense_date: "2026-04-02",
          created_by: "u-creator",
          deleted_at: "2026-04-02T11:00:00Z",
          expense_payers: [{ user_id: "u-creator", amount_paid_minor: 5000 }],
          expense_splits: [{ user_id: "u-creator", amount_owed_minor: 5000 }],
        },
        {
          id: "exp-other-deleted",
          description: "Other deleted snack",
          amount_minor: 3000,
          category: "food",
          expense_date: "2026-04-02",
          created_by: "u-other",
          deleted_at: "2026-04-02T11:30:00Z",
          expense_payers: [{ user_id: "u-other", amount_paid_minor: 3000 }],
          expense_splits: [{ user_id: "u-other", amount_owed_minor: 3000 }],
        },
      ],
    })

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/trips/t-1/expenses"]}>
          <Routes>
            <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    expect(screen.getByText("Beach lunch")).toBeInTheDocument()
    expect(screen.queryByText("My deleted cab")).not.toBeInTheDocument()
    expect(screen.queryByText("Other deleted snack")).not.toBeInTheDocument()

    const showDeletedCheckbox = screen.getByLabelText("Show deleted")
    fireEvent.click(showDeletedCheckbox)

    expect(screen.getByText("My deleted cab")).toBeInTheDocument()
    expect(screen.queryByText("Other deleted snack")).not.toBeInTheDocument()
  })
})
