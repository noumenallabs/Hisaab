import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"

const mockMembers = [
  { user_id: "u1", name: "Alice", email: "alice@test.com", role: "owner" },
  { user_id: "u2", name: "Bob", email: "bob@test.com", role: "member" },
  { user_id: "u3", name: "Charlie", email: "charlie@test.com", role: "member" },
]

const mockMutateAsync = vi.fn().mockResolvedValue({ id: "exp-1" })
let mockExistingExpense: any = null
const mockRefetchExisting = vi.fn()
const mockGetSignedReceiptUrl = vi.fn()
const mockUploadReceipt = vi.fn()
const mockRemoveReceipt = vi.fn().mockResolvedValue(undefined)

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: mockMembers,
    isLoading: false,
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({
    data: {
      id: "trip-1",
      name: "Goa Trip",
      base_currency: "INR",
      status: "active",
    },
    isLoading: false,
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useSaveExpense: () => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  }),
  useExpense: () => ({
    data: mockExistingExpense,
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
    user: { id: "u1", name: "Alice", email: "alice@test.com" },
    session: { user: { id: "u1" } },
  }),
}))

vi.mock("@/lib/receipts", () => ({
  validateReceiptFile: vi.fn(),
  uploadReceipt: (...args: any[]) => mockUploadReceipt(...args),
  removeReceipt: (...args: any[]) => mockRemoveReceipt(...args),
  getSignedReceiptUrl: (...args: any[]) => mockGetSignedReceiptUrl(...args),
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
            { path: "/trips/:tripId/expenses", element: <div>Expenses List Page</div> },
          ],
          { initialEntries: [initialRoute] }
        )}
      />
    </QueryClientProvider>
  )
}

describe("ExpenseFormPage inline controls, in-place reset, ConfirmDialog, and receipt previews", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockExistingExpense = null
    mockMutateAsync.mockResolvedValue({ id: "exp-1" })
    mockGetSignedReceiptUrl.mockResolvedValue("https://signed.example.com/receipt.jpg")
    mockUploadReceipt.mockResolvedValue("trip-1/exp-new/abc123.jpg")
    mockRefetchExisting.mockResolvedValue({ data: mockExistingExpense })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("renders Paid By and Split Between immediately inline without a details disclosure", () => {
    const { container } = renderForm()

    expect(container.querySelector("details")).toBeNull()
    expect(container.querySelector("summary")).toBeNull()
    expect(screen.getByText("Paid By")).toBeInTheDocument()
    expect(screen.getByText("Split Between")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^equal$/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^Bob$/i })).toBeInTheDocument()
  })

  it("resets the form in place on Add another without calling window.location.reload and generates a new requestId", async () => {
    const user = userEvent.setup()
    const reloadSpy = vi.fn()
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    })

    renderForm()

    await user.type(screen.getByLabelText(/Description/i), "First Taxi")
    await user.type(screen.getByLabelText(/Amount \(INR\)/i), "150.00")
    await user.click(screen.getByRole("button", { name: /^Bob$/i })) // deselect Bob
    await user.click(screen.getByRole("button", { name: /^save expense$/i }))

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1))
    const firstPayload = mockMutateAsync.mock.calls[0][0]

    const addAnotherBtn = await screen.findByRole("button", { name: /add another/i })
    await user.click(addAnotherBtn)

    expect(reloadSpy).not.toHaveBeenCalled()

    const descInput = (await screen.findByLabelText(/Description/i)) as HTMLInputElement
    const amountInput = screen.getByLabelText(/Amount \(INR\)/i) as HTMLInputElement
    expect(descInput.value).toBe("")
    expect(amountInput.value).toBe("")
    expect(document.activeElement).toBe(descInput)
    expect(screen.getByText(/Participants \(3 of 3\)/i)).toBeInTheDocument()

    // Save a second expense and verify a new requestId & newExpenseId are generated
    await user.type(descInput, "Second Coffee")
    await user.type(amountInput, "45.00")
    await user.click(screen.getByRole("button", { name: /^save expense$/i }))

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(2))
    const secondPayload = mockMutateAsync.mock.calls[1][0]
    expect(secondPayload.requestId).not.toBe(firstPayload.requestId)
    expect(secondPayload.newExpenseId).not.toBe(firstPayload.newExpenseId)
  })

  it("shows a subtle header Unsaved indicator instead of the amber leave banner and guards navigation with ConfirmDialog", async () => {
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, "confirm")

    renderForm()

    expect(screen.queryByText(/^Unsaved$/)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/Description/i), "Beach Snacks")

    expect(screen.getByText(/^Unsaved$/)).toBeInTheDocument()
    expect(screen.queryByText(/Unsaved changes — you will be warned on leave/i)).not.toBeInTheDocument()

    // Attempt to leave via Cancel link
    await user.click(screen.getByRole("link", { name: /^Cancel$/i }))

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument()

    // Pressing Escape dismisses dialog and stays on the form
    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(screen.getByLabelText(/Description/i)).toHaveValue("Beach Snacks")

    // Leaving again and confirming proceeds to expenses list
    await user.click(screen.getByRole("link", { name: /^Cancel$/i }))
    await user.click(screen.getByRole("button", { name: /Discard changes/i }))

    expect(await screen.findByText("Expenses List Page")).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
  })

  it("uses ConfirmDialog instead of window.confirm when reloading a conflicted expense", async () => {
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, "confirm")

    const editExpenseId = "11111111-1111-4111-8111-111111111111"
    mockExistingExpense = {
      id: editExpenseId,
      description: "Hotel Night 1",
      amount_minor: 50000,
      currency: "INR",
      category: "accommodation",
      expense_date: "2026-08-20",
      notes: "",
      receipt_path: null,
      updated_at: "2026-08-20T10:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 50000 }],
      expense_splits: [
        { user_id: "u1", amount_owed_minor: 25000 },
        { user_id: "u2", amount_owed_minor: 25000 },
      ],
    }
    mockRefetchExisting.mockResolvedValue({
      data: { ...mockExistingExpense, description: "Hotel Night 1 Updated", updated_at: "2026-08-20T11:00:00Z" },
    })
    mockMutateAsync.mockRejectedValueOnce(new Error("CONFLICT stale_expense"))

    renderForm(`/trips/trip-1/expenses/${editExpenseId}/edit`)

    const descInput = await screen.findByLabelText(/Description/i)
    await user.type(descInput, " (edited)")
    await user.click(screen.getByRole("button", { name: /Save changes/i }))

    const reloadBtn = await screen.findByRole("button", { name: /Reload latest expense/i })
    await user.click(reloadBtn)

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Reload latest expense?")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /^Reload latest$/i }))

    await waitFor(() => expect(mockRefetchExisting).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(confirmSpy).not.toHaveBeenCalled()
  })

  it("renders a signed image preview for existing image receipts with a non-overlapping Remove button and no raw storage path", async () => {
    const user = userEvent.setup()
    mockExistingExpense = {
      id: "exp-img-1",
      description: "Dinner Receipt",
      amount_minor: 20000,
      currency: "INR",
      category: "food",
      expense_date: "2026-08-20",
      notes: "",
      receipt_path: "trip-1/exp-img-1/secret-uuid-file.jpg",
      updated_at: "2026-08-20T10:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 20000 }],
      expense_splits: [{ user_id: "u1", amount_owed_minor: 20000 }],
    }

    renderForm("/trips/trip-1/expenses/exp-img-1/edit")

    await waitFor(() => expect(mockGetSignedReceiptUrl).toHaveBeenCalledWith("trip-1/exp-img-1/secret-uuid-file.jpg"))
    const previewImg = await screen.findByAltText("Receipt preview")
    expect(previewImg).toHaveAttribute("src", "https://signed.example.com/receipt.jpg")
    expect(screen.queryByText(/secret-uuid-file/i)).not.toBeInTheDocument()

    const removeBtn = screen.getByRole("button", { name: /Remove receipt/i })
    expect(removeBtn.className).toContain("min-h-11")
    expect(removeBtn.className).toContain("min-w-11")
    expect(removeBtn.className).not.toContain("absolute")

    await user.click(removeBtn)
    await waitFor(() => expect(screen.queryByAltText("Receipt preview")).not.toBeInTheDocument())
  })

  it("renders a clean PDF badge for existing PDF receipts with no raw storage path", async () => {
    mockExistingExpense = {
      id: "exp-pdf-1",
      description: "Flight Booking",
      amount_minor: 90000,
      currency: "INR",
      category: "transport",
      expense_date: "2026-08-20",
      notes: "",
      receipt_path: "trip-1/exp-pdf-1/internal-bucket-file.pdf",
      updated_at: "2026-08-20T10:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 90000 }],
      expense_splits: [{ user_id: "u1", amount_owed_minor: 90000 }],
    }

    renderForm("/trips/trip-1/expenses/exp-pdf-1/edit")

    expect(await screen.findByText("PDF receipt")).toBeInTheDocument()
    expect(screen.queryByText(/internal-bucket-file/i)).not.toBeInTheDocument()
    expect(mockGetSignedReceiptUrl).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: /Remove receipt/i })).toBeInTheDocument()
  })
})
