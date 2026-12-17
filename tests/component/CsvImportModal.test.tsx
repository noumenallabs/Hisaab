import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { CsvImportModal } from "@/features/expenses/CsvImportModal"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { CreateTripPage } from "@/features/trips/CreateTripPage"

const mockRpc = vi.fn()
let mockSupabaseEnabled = true
let mockTripStatus: "active" | "settled" | "archived" = "active"
let mockExpensesList: any[] = []

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => (mockSupabaseEnabled ? { rpc: mockRpc } : null),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "11111111-1111-4111-8111-111111111111", email: "alice@example.com" },
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({
    data: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Goa Trip",
      status: mockTripStatus,
      base_currency: "INR",
    },
    isLoading: false,
  }),
  useCreateTrip: () => ({
    isPending: false,
    mutateAsync: vi.fn().mockResolvedValue("new-trip-123"),
  }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "11111111-1111-4111-8111-111111111111", name: "Alice", email: "alice@example.com", role: "owner" },
      { user_id: "22222222-2222-4222-8222-222222222222", name: "Bob", email: "bob@example.com", role: "member" },
    ],
  }),
}))

vi.mock("@/features/expenses/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/expenses/api")>()
  return {
    ...actual,
    fetchExpenses: vi.fn(async () => mockExpensesList),
  }
})

const MEMBERS = [
  { user_id: "11111111-1111-4111-8111-111111111111", name: "Alice", email: "alice@example.com" },
  { user_id: "22222222-2222-4222-8222-222222222222", name: "Bob", email: "bob@example.com" },
]

function makeCsvFile(content: string, name = "splitwise.csv") {
  const file = new File([content], name, { type: "text/csv" })
  // jsdom File may lack .text() in some environments; polyfill cleanly
  if (typeof file.text !== "function") {
    Object.defineProperty(file, "text", { value: async () => content })
  }
  return file
}

function renderWithProviders(ui: React.ReactElement, initialEntries = ["/trips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/expenses"]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const invalidateSpy = vi.spyOn(qc, "invalidateQueries")
  const view = render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...view, qc, invalidateSpy }
}

describe("CsvImportModal", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseEnabled = true
    mockTripStatus = "active"
    mockExpensesList = []
  })

  it("auto-detects Splitwise CSV, blocks currency mismatches until deselected, submits atomically, and invalidates caches", async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    mockRpc.mockResolvedValueOnce({
      data: { importedCount: 1, expenseIds: ["exp-1"] },
      error: null,
    })

    const { invalidateSpy } = renderWithProviders(
      <CsvImportModal
        open={true}
        onClose={onClose}
        tripId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        baseCurrency="INR"
        members={MEMBERS}
        currentUserId={MEMBERS[0].user_id}
      />,
    )

    const csvContent = [
      "Date,Description,Category,Cost,Currency,Alice,Bobby",
      "2026-08-20,Beach Dinner,Dining out,100.00,INR,50.00,-50.00",
      "2026-08-21,Alice paid Bobby,Payment,50.00,INR,-50.00,50.00",
      "2026-08-22,Foreign Coffee,Food,10.00,USD,5.00,-5.00",
    ].join("\n")

    const input = screen.getByLabelText("Upload CSV file") as HTMLInputElement
    fireEvent.change(input, { target: { files: [makeCsvFile(csvContent)] } })

    expect(await screen.findByText("Splitwise CSV detected")).toBeInTheDocument()
    // Bobby is unmapped initially, so submit is disabled
    const importBtn = screen.getByRole("button", { name: /Import \d+ expense/i })
    expect(importBtn).toBeDisabled()

    // Map Bobby -> Bob
    await user.selectOptions(screen.getByLabelText("Map member Bobby"), MEMBERS[1].user_id)

    // Still disabled because of USD currency mismatch row
    expect(importBtn).toBeDisabled()
    expect(screen.getByText(/Currency USD does not match trip currency INR/i)).toBeInTheDocument()

    // Deselect invalid rows
    await user.click(screen.getByRole("button", { name: /Deselect 1 invalid row/i }))
    expect(importBtn).toBeEnabled()

    await user.click(importBtn)

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledTimes(1)
    })

    const [rpcName, rpcArgs] = mockRpc.mock.calls[0]
    expect(rpcName).toBe("import_expenses_batch")
    expect(rpcArgs.p_payload.tripId).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    expect(rpcArgs.p_payload.requestId).toMatch(/^[0-9a-f-]{36}$/i)
    expect(rpcArgs.p_payload.expenses).toHaveLength(1)
    expect(rpcArgs.p_payload.expenses[0]).toMatchObject({
      description: "Beach Dinner",
      amountMinor: 10000,
      currency: "INR",
      category: "food",
    })

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["expenses", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["balances", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] })
    expect(onClose).toHaveBeenCalled()
  })

  it("reuses the same requestId when retrying a failed batch upload", async () => {
    const user = userEvent.setup()
    mockRpc
      .mockResolvedValueOnce({ data: null, error: { message: "Network failure" } })
      .mockResolvedValueOnce({ data: { importedCount: 1, expenseIds: ["exp-1"] }, error: null })

    renderWithProviders(
      <CsvImportModal
        open={true}
        onClose={vi.fn()}
        tripId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        baseCurrency="INR"
        members={MEMBERS}
        currentUserId={MEMBERS[0].user_id}
      />,
    )

    const csvContent = [
      "Date,Description,Category,Amount,Currency,Paid By,Split Between,Receipt Attached,Notes",
      "2026-08-20,Cab,Transport,200.00,INR,Alice,Alice; Bob,No,Airport",
    ].join("\n")

    const input = screen.getByLabelText("Upload CSV file") as HTMLInputElement
    fireEvent.change(input, { target: { files: [makeCsvFile(csvContent, "hissaab.csv")] } })

    expect(await screen.findByText("Hissaab CSV export detected")).toBeInTheDocument()
    const importBtn = screen.getByRole("button", { name: /Import 1 expense/i })

    await user.click(importBtn)
    expect(await screen.findByRole("alert")).toHaveTextContent("Network failure")

    await user.click(importBtn)
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2))

    const firstReqId = mockRpc.mock.calls[0][1].p_payload.requestId
    const secondReqId = mockRpc.mock.calls[1][1].p_payload.requestId
    expect(secondReqId).toBe(firstReqId)
  })
})

describe("Import CSV entry points & read-only guards", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseEnabled = true
    mockTripStatus = "active"
    mockExpensesList = []
  })

  it("disables Import CSV in demo mode, settled trips, and archived trips", async () => {
    mockSupabaseEnabled = false
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
      </Routes>,
    )
    expect(await screen.findByRole("button", { name: /Import expenses from CSV/i })).toBeDisabled()
    unmount()

    mockSupabaseEnabled = true
    mockTripStatus = "settled"
    const settledView = renderWithProviders(
      <Routes>
        <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
      </Routes>,
    )
    expect(await screen.findByRole("button", { name: /Import expenses from CSV/i })).toBeDisabled()
    settledView.unmount()

    mockTripStatus = "archived"
    renderWithProviders(
      <Routes>
        <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
      </Routes>,
    )
    expect(await screen.findByRole("button", { name: /Import expenses from CSV/i })).toBeDisabled()
  })

  it("shows Import CSV in ExpensesPage empty state and auto-opens modal on ?import=csv", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
      </Routes>,
      ["/trips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/expenses?import=csv"],
    )

    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText(/Import CSV or Splitwise/i)).toBeInTheDocument()
  })

  it("shows guided import banner on CreateTripPage?import=csv", () => {
    renderWithProviders(
      <Routes>
        <Route path="/trips/new" element={<CreateTripPage />} />
      </Routes>,
      ["/trips/new?import=csv"],
    )

    expect(screen.getByText(/CSV \/ Splitwise import modal will open automatically/i)).toBeInTheDocument()
  })
})
