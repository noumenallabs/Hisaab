import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, waitFor, act } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSyncExternalStore } from "react"
import { createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"

const mockMembers = [
  { user_id: "u1", name: "Aarav", email: "aarav@test.com", role: "owner" },
  { user_id: "u2", name: "Maya", email: "maya@test.com", role: "member" },
  { user_id: "u3", name: "Rohan", email: "rohan@test.com", role: "member" },
]

let mockTripState: { data: any; isLoading: boolean } = {
  data: {
    id: "trip-1",
    name: "Lisbon Long Weekend",
    base_currency: "EUR",
    status: "active",
  },
  isLoading: false,
}
const tripListeners = new Set<() => void>()
function setMockTripState(next: { data: any; isLoading: boolean }) {
  mockTripState = next
  tripListeners.forEach((l) => l())
}
function subscribeTrip(l: () => void) {
  tripListeners.add(l)
  return () => tripListeners.delete(l)
}
let mockSession: any = { user: { id: "u2" } }
let mockExisting: any = null
const mockRefetchExisting = vi.fn()
const mockSaveExpense = vi.fn()

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: mockMembers,
    isLoading: false,
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => useSyncExternalStore(subscribeTrip, () => mockTripState),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useSaveExpense: () => ({
    mutateAsync: mockSaveExpense,
    isPending: false,
  }),
  useExpense: () => ({
    data: mockExisting,
    isLoading: false,
    isError: false,
    refetch: mockRefetchExisting,
  }),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({
    rpc: vi.fn().mockResolvedValue({ data: { id: "exp-1" }, error: null }),
  }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: mockSession?.user ?? null,
    session: mockSession,
  }),
}))

function renderForm(initialRoute = "/trips/trip-1/expenses/new") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: "/trips/:tripId/expenses/new", element: <ExpenseFormPage /> },
            { path: "/trips/:tripId/expenses/:expenseId/edit", element: <ExpenseFormPage /> },
            { path: "/trips/:tripId/expenses", element: <div>Expenses List</div> },
          ],
          { initialEntries: [initialRoute] }
        )}
      />
    </QueryClientProvider>
  )
}

describe("ExpenseFormPage hydration, inline allocation, ConfirmDialog, and Add another", () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    setMockTripState({
      data: {
        id: "trip-1",
        name: "Lisbon Long Weekend",
        base_currency: "EUR",
        status: "active",
      },
      isLoading: false,
    })
    mockSession = { user: { id: "u2" } }
    mockExisting = null
    mockSaveExpense.mockResolvedValue({ id: "exp-1" })
    mockRefetchExisting.mockResolvedValue({ data: null })
    confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true)
  })

  afterEach(() => {
    confirmSpy.mockRestore()
  })

  it("hydrates cleanly with no unsaved banner, inline allocation, default signed-in payer, and immediate Cancel navigation", async () => {
    const user = userEvent.setup()
    renderForm()

    // Allocation controls are visible immediately inline (no collapsed <details> summary)
    expect(screen.queryByLabelText("Review payer and split details")).not.toBeInTheDocument()
    expect(screen.getByText(/Paid By/i)).toBeInTheDocument()
    expect(screen.getByText(/Split Between/i)).toBeInTheDocument()
    expect(screen.getByText(/Participants \(3 of 3\)/i)).toBeInTheDocument()

    // Payer defaults to signed-in member (u2 -> Maya)
    const payerSelect = screen.getByRole("combobox", { name: /Select payer/i }) as HTMLSelectElement
    expect(payerSelect.value).toBe("u2")

    // No unsaved-changes banner on a fresh form
    expect(screen.queryByText(/Unsaved changes/i)).not.toBeInTheDocument()

    // Clicking Cancel navigates immediately without dialog or window.confirm
    await user.click(screen.getByRole("link", { name: /^Cancel$/i }))
    expect(await screen.findByText("Expenses List")).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("falls back to the first trip member as default payer when session user is absent", () => {
    mockSession = null
    renderForm()

    const payerSelect = screen.getByRole("combobox", { name: /Select payer/i }) as HTMLSelectElement
    expect(payerSelect.value).toBe("u1")
    expect(screen.queryByText(/Unsaved changes/i)).not.toBeInTheDocument()
  })

  it("restores saved localStorage draft with dirty state", () => {
    const draftKey = "tripsplit:draft:u2:trip-1:new"
    localStorage.setItem(
      draftKey,
      JSON.stringify({
        description: "Tram tickets",
        amountStr: "12.00",
        category: "transport",
      })
    )

    renderForm()

    expect((screen.getByLabelText(/Description/i) as HTMLInputElement).value).toBe("Tram tickets")
    expect((screen.getByLabelText(/Amount \(EUR\)/i) as HTMLInputElement).value).toBe("12.00")
    expect(screen.getByText(/Unsaved changes/i)).toBeInTheDocument()
  })

  it("opens ConfirmDialog instead of window.confirm when leaving a dirty form, supports Escape/Cancel and Confirm", async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(/Description/i), "Pastel de nata")
    expect(screen.getByText(/Unsaved changes/i)).toBeInTheDocument()

    // Try to leave via Back to expenses
    await user.click(screen.getByRole("link", { name: /Back to expenses/i }))
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument()

    // Pressing Escape dismisses ConfirmDialog and stays on the form
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(screen.getByLabelText(/Description/i)).toBeInTheDocument()

    // Try to leave via Cancel and confirm discard
    await user.click(screen.getByRole("link", { name: /^Cancel$/i }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /Discard changes/i }))

    expect(await screen.findByText("Expenses List")).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(localStorage.getItem("tripsplit:draft:u2:trip-1:new")).toBeNull()
  })

  it("opens ConfirmDialog instead of window.confirm when reloading a stale conflict in edit mode", async () => {
    const user = userEvent.setup()
    const expenseId = "11111111-1111-4111-8111-111111111111"
    mockExisting = {
      id: expenseId,
      description: "Old Dinner",
      amount_minor: 3000,
      currency: "EUR",
      category: "food",
      expense_date: "2026-12-16",
      notes: "",
      receipt_path: null,
      updated_at: "2026-12-16T10:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 3000 }],
      expense_splits: [
        { user_id: "u1", amount_owed_minor: 1500 },
        { user_id: "u2", amount_owed_minor: 1500 },
      ],
    }
    mockSaveExpense.mockRejectedValueOnce(new Error("CONFLICT stale_expense"))
    const refreshed = {
      ...mockExisting,
      description: "Updated Dinner",
      updated_at: "2026-12-16T11:00:00Z",
    }
    mockRefetchExisting.mockResolvedValueOnce({ data: refreshed })

    renderForm(`/trips/trip-1/expenses/${expenseId}/edit`)

    const descInput = await screen.findByLabelText(/Description/i)
    await user.clear(descInput)
    await user.type(descInput, "My Edited Dinner")
    await user.click(screen.getByRole("button", { name: /Save changes/i }))

    const reloadBtn = await screen.findByRole("button", { name: /Reload latest expense/i })
    await user.click(reloadBtn)

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Reload latest expense?")).toBeInTheDocument()

    // Confirm reload
    mockExisting = refreshed
    await user.click(screen.getByRole("button", { name: /^Reload latest$/i }))

    await waitFor(() => {
      expect(mockRefetchExisting).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Reload latest expense/i })).not.toBeInTheDocument()
    })
  })

  it("syncs currency when trip finishes loading without marking the form dirty", async () => {
    setMockTripState({ data: undefined, isLoading: true })
    renderForm()

    expect(screen.queryByText(/Unsaved changes/i)).not.toBeInTheDocument()

    // Trip finishes loading with EUR currency
    act(() => {
      setMockTripState({
        data: {
          id: "trip-1",
          name: "Lisbon Long Weekend",
          base_currency: "EUR",
          status: "active",
        },
        isLoading: false,
      })
    })

    expect(await screen.findByLabelText(/Amount \(EUR\)/i)).toBeInTheDocument()
    expect(screen.queryByText(/Unsaved changes/i)).not.toBeInTheDocument()
    const payerSelect = screen.getByRole("combobox", { name: /Select payer/i }) as HTMLSelectElement
    expect(payerSelect.value).toBe("u2")
  })

  it("resets the form in place on Add another without reloading the window and focuses Description", async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(/Description/i), "Coffee")
    await user.type(screen.getByLabelText(/Amount \(EUR\)/i), "9.00")
    await user.click(screen.getByRole("button", { name: /^Save expense$/i }))

    const addAnotherBtn = await screen.findByRole("button", { name: /Add another/i })
    const firstPayload = mockSaveExpense.mock.calls[0][0]

    await user.click(addAnotherBtn)

    const descInput = (await screen.findByLabelText(/Description/i)) as HTMLInputElement
    expect(descInput.value).toBe("")
    expect(document.activeElement).toBe(descInput)
    expect((screen.getByLabelText(/Amount \(EUR\)/i) as HTMLInputElement).value).toBe("")
    expect(screen.queryByText(/Unsaved changes/i)).not.toBeInTheDocument()

    // Save a second expense and verify fresh requestId and newExpenseId
    await user.type(descInput, "Lunch")
    await user.type(screen.getByLabelText(/Amount \(EUR\)/i), "15.00")
    await user.click(screen.getByRole("button", { name: /^Save expense$/i }))

    await waitFor(() => expect(mockSaveExpense).toHaveBeenCalledTimes(2))
    const secondPayload = mockSaveExpense.mock.calls[1][0]
    expect(secondPayload.requestId).not.toBe(firstPayload.requestId)
    expect(secondPayload.newExpenseId).not.toBe(firstPayload.newExpenseId)
  })
})
