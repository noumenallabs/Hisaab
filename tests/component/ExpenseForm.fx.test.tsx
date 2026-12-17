import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { clearFxMemoryCache, saveLastUsedFxRate } from "@/lib/fx"
import { ToastProvider } from "@/components/feedback/ToastProvider"

const saveMutateAsync = vi.fn()
const rpcMock = vi.fn()
const invokeMock = vi.fn()

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({
    rpc: rpcMock,
    functions: { invoke: invokeMock },
  }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "alice@example.com", name: "Alice" },
    session: { user: { id: "u1" } },
  }),
}))

const mockTrip = {
  id: "trip-intl",
  name: "Europe Trip",
  destination: "Paris",
  base_currency: "INR",
  status: "active",
}

const mockMembers = [
  { user_id: "u1", name: "Alice", email: "alice@example.com", role: "owner" },
  { user_id: "u2", name: "Bob", email: "bob@example.com", role: "member" },
]

const mockForeignExpense = {
  id: "exp-fx-1",
  trip_id: "trip-intl",
  description: "Paris Bistro Dinner",
  category: "food",
  amount_minor: 407250,
  currency: "INR",
  original_currency: "EUR",
  original_amount_minor: 4500,
  fx_rate: 90.5,
  fx_rate_source: "manual",
  expense_date: "2026-08-22",
  notes: "Card statement rate",
  created_by: "u1",
  created_at: "2026-08-22T18:00:00Z",
  updated_by: "u1",
  updated_at: "2026-08-22T18:00:00Z",
  deleted_at: null,
  expense_payers: [{ user_id: "u1", amount_paid_minor: 407250 }],
  expense_splits: [
    { user_id: "u1", amount_owed_minor: 203625 },
    { user_id: "u2", amount_owed_minor: 203625 },
  ],
}

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({ data: mockTrip }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({ data: mockMembers }),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => ({ data: { pages: [[]] }, isError: false, hasNextPage: false }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useSaveExpense: () => ({
    mutateAsync: saveMutateAsync,
    isPending: false,
  }),
  useExpense: (_tripId: string, expenseId: string) => ({
    data: expenseId === "exp-fx-1" ? mockForeignExpense : null,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useExpenses: () => ({
    data: [mockForeignExpense],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

function renderRoute(initialEntry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: "/trips/:tripId/expenses", element: <ExpensesPage /> },
      { path: "/trips/:tripId/expenses/new", element: <ExpenseFormPage /> },
      { path: "/trips/:tripId/expenses/:expenseId", element: <ExpenseDetailPage /> },
      { path: "/trips/:tripId/expenses/:expenseId/edit", element: <ExpenseFormPage /> },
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

describe("Per-expense foreign currency & FX rates", () => {
  beforeEach(() => {
    localStorage.clear()
    clearFxMemoryCache()
    saveMutateAsync.mockReset()
    saveMutateAsync.mockResolvedValue({ id: "new-exp-1" })
    rpcMock.mockReset()
    invokeMock.mockReset()
  })

  it("hides FX controls when expense currency matches trip base currency", () => {
    renderRoute("/trips/trip-intl/expenses/new")
    expect(screen.getByRole("button", { name: /Expense currency/i })).toHaveTextContent("INR")
    expect(screen.queryByLabelText(/Exchange Rate/i)).not.toBeInTheDocument()
  })

  it("fetches cached FX rate on foreign currency selection, previews converted total, splits equally, and submits FX metadata", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ rate: 90.5, rate_date: "2026-08-22", source: "er-api", is_exact_date: true }],
      error: null,
    })

    const user = userEvent.setup()
    renderRoute("/trips/trip-intl/expenses/new")

    await user.type(screen.getByLabelText(/Description/i), "Paris Dinner")

    // Open searchable currency selector and select EUR
    await user.click(screen.getByRole("button", { name: /Expense currency/i }))
    await user.type(screen.getByLabelText(/Search currency/i), "EUR")
    await user.click(screen.getByRole("option", { name: /EUR/i }).querySelector("button")!)

    // Wait for automatic rate to populate
    const rateInput = (await screen.findByLabelText(/Exchange rate from EUR to INR/i)) as HTMLInputElement
    await waitFor(() => expect(rateInput.value).toBe("90.5"))
    expect(screen.getByText("Auto")).toBeInTheDocument()

    // Enter 45.00 EUR
    const amountInput = screen.getByLabelText(/Amount \(EUR\)/i)
    await user.type(amountInput, "45.00")

    // Converted INR total preview (45 * 90.5 = 4072.50 INR)
    await waitFor(() => {
      expect(screen.getByTestId("fx-converted-total").textContent).toMatch(/4,072\.50/)
    })

    await user.click(screen.getByRole("button", { name: /Save expense/i }))

    await waitFor(() => expect(saveMutateAsync).toHaveBeenCalledTimes(1))
    const payload = saveMutateAsync.mock.calls[0][0]
    expect(payload.currency).toBe("INR")
    expect(payload.amountMinor).toBe(407250)
    expect(payload.originalCurrency).toBe("EUR")
    expect(payload.originalAmountMinor).toBe(4500)
    expect(payload.fxRate).toBe(90.5)
    expect(payload.fxRateSource).toBe("auto")
    expect(payload.payers).toEqual([{ userId: "u1", amountPaidMinor: 407250 }])
    expect(payload.splits).toEqual([
      { userId: "u1", amountOwedMinor: 203625 },
      { userId: "u2", amountOwedMinor: 203625 },
    ])
  })

  it("allows inline manual FX rate override, marks rate as manual, recalculates splits immediately, and submits manual rate", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ rate: 90.5, rate_date: "2026-08-22", source: "er-api", is_exact_date: true }],
      error: null,
    })

    const user = userEvent.setup()
    renderRoute("/trips/trip-intl/expenses/new")

    await user.type(screen.getByLabelText(/Description/i), "Card Dinner")
    await user.click(screen.getByRole("button", { name: /Expense currency/i }))
    await user.type(screen.getByLabelText(/Search currency/i), "EUR")
    await user.click(screen.getByRole("option", { name: /EUR/i }).querySelector("button")!)

    const rateInput = (await screen.findByLabelText(/Exchange rate from EUR to INR/i)) as HTMLInputElement
    await waitFor(() => expect(rateInput.value).toBe("90.5"))

    await user.type(screen.getByLabelText(/Amount \(EUR\)/i), "45.00")

    // Override exchange rate to 92.00
    await user.clear(rateInput)
    await user.type(rateInput, "92")

    expect(screen.getByText("Manual")).toBeInTheDocument()
    await waitFor(() => {
      // 45 * 92 = 4140.00 INR
      expect(screen.getByTestId("fx-converted-total").textContent).toMatch(/4,140\.00/)
    })

    await user.click(screen.getByRole("button", { name: /Save expense/i }))
    await waitFor(() => expect(saveMutateAsync).toHaveBeenCalledTimes(1))
    const payload = saveMutateAsync.mock.calls[0][0]
    expect(payload.amountMinor).toBe(414000)
    expect(payload.fxRate).toBe(92)
    expect(payload.fxRateSource).toBe("manual")
    expect(payload.splits).toEqual([
      { userId: "u1", amountOwedMinor: 207000 },
      { userId: "u2", amountOwedMinor: 207000 },
    ])
  })

  it("shows non-blocking fallback notice, pre-fills last-used rate, and allows manual save when FX provider fails", async () => {
    saveLastUsedFxRate("EUR", "INR", 89.25)
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "timeout" } })
    invokeMock.mockRejectedValueOnce(new Error("upstream down"))

    const user = userEvent.setup()
    renderRoute("/trips/trip-intl/expenses/new")

    await user.type(screen.getByLabelText(/Description/i), "Offline Bistro")
    await user.click(screen.getByRole("button", { name: /Expense currency/i }))
    await user.type(screen.getByLabelText(/Search currency/i), "EUR")
    await user.click(screen.getByRole("option", { name: /EUR/i }).querySelector("button")!)

    // Non-blocking notice with pre-filled last-used rate
    expect(await screen.findByText(/Automatic rates are unavailable/i)).toBeInTheDocument()
    const rateInput = screen.getByLabelText(/Exchange rate from EUR to INR/i) as HTMLInputElement
    expect(rateInput.value).toBe("89.25")

    await user.type(screen.getByLabelText(/Amount \(EUR\)/i), "20.00")
    await user.click(screen.getByRole("button", { name: /Save expense/i }))

    await waitFor(() => expect(saveMutateAsync).toHaveBeenCalledTimes(1))
    expect(saveMutateAsync.mock.calls[0][0].amountMinor).toBe(178500)
    expect(saveMutateAsync.mock.calls[0][0].fxRateSource).toBe("manual")
  })

  it("preserves historical saved FX rate in edit mode without triggering auto-overwrite", async () => {
    renderRoute("/trips/trip-intl/expenses/exp-fx-1/edit")
    const rateInput = (await screen.findByLabelText(/Exchange rate from EUR to INR/i)) as HTMLInputElement
    expect(rateInput.value).toBe("90.5")
    expect(screen.getByText("Manual")).toBeInTheDocument()
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it("displays original foreign amount and applied rate on ExpensesPage and ExpenseDetailPage", async () => {
    renderRoute("/trips/trip-intl/expenses")
    expect(await screen.findByText("Paris Bistro Dinner")).toBeInTheDocument()
    expect(screen.getByText(/4,072\.50/)).toBeInTheDocument()
    expect(screen.getByText(/45\.00.*@ 90\.5/)).toBeInTheDocument()
  })

  it("displays full FX breakdown on ExpenseDetailPage", async () => {
    renderRoute("/trips/trip-intl/expenses/exp-fx-1")
    expect(await screen.findByText("Paris Bistro Dinner")).toBeInTheDocument()
    expect(screen.getByText(/Original:.*45\.00/)).toBeInTheDocument()
    expect(screen.getByText(/1 EUR = 90\.5 INR/)).toBeInTheDocument()
    expect(screen.getByText(/Manual rate/i)).toBeInTheDocument()
  })

  it("persists original currency and manual FX rate in draft auto-save across remounts", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ rate: 90.5, rate_date: "2026-08-22", source: "er-api", is_exact_date: true }],
      error: null,
    })

    const user = userEvent.setup()
    const { unmount } = renderRoute("/trips/trip-intl/expenses/new")

    await user.type(screen.getByLabelText(/Description/i), "Draft Metro Ticket")
    await user.click(screen.getByRole("button", { name: /Expense currency/i }))
    await user.type(screen.getByLabelText(/Search currency/i), "EUR")
    await user.click(screen.getByRole("option", { name: /EUR/i }).querySelector("button")!)

    const rateInput = (await screen.findByLabelText(/Exchange rate from EUR to INR/i)) as HTMLInputElement
    await waitFor(() => expect(rateInput.value).toBe("90.5"))
    await user.clear(rateInput)
    await user.type(rateInput, "91.25")
    await user.type(screen.getByLabelText(/Amount \(EUR\)/i), "12.00")

    unmount()

    // Remount fresh — draft should restore EUR, 12.00, manual rate 91.25 without re-fetching auto rate
    rpcMock.mockReset()
    renderRoute("/trips/trip-intl/expenses/new")
    expect(await screen.findByDisplayValue("Draft Metro Ticket")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Expense currency/i })).toHaveTextContent("EUR")
    expect((screen.getByLabelText(/Exchange rate from EUR to INR/i) as HTMLInputElement).value).toBe("91.25")
    expect(screen.getByText("Manual")).toBeInTheDocument()
    expect(rpcMock).not.toHaveBeenCalled()
  })
})
