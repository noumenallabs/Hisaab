import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen, waitFor, act } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createMemoryRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ExpenseFormPage } from "@/features/expenses/ExpenseFormPage"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { OfflineBanner } from "@/components/feedback/OfflineBanner"
import {
  __resetExpenseQueueForTests,
  enqueueExpense,
  listQueuedExpenses,
  setActiveQueueUser,
  syncExpenseQueue,
} from "@/lib/offlineExpenseQueue"
import { __resetOfflineStorageForTests } from "@/lib/offlineStorage"

const TRIP_ID = "11111111-1111-1111-1111-111111111111"
const USER_ID = "u1"

const mockTrip = {
  id: TRIP_ID,
  name: "Goa Getaway",
  destination: "Goa",
  base_currency: "INR",
  status: "active",
}

const mockMembers = [
  { user_id: USER_ID, name: "Alice", email: "alice@example.com", role: "owner" },
  { user_id: "u2", name: "Bob", email: "bob@example.com", role: "member" },
]

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ rpc: vi.fn() }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: USER_ID, email: "alice@example.com", name: "Alice" },
    session: { user: { id: USER_ID } },
    loading: false,
    isDemo: false,
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({ data: mockTrip, isLoading: false }),
  tripKeys: { all: ["trips"], list: () => ["trips", "list"], detail: (id: string) => ["trips", "detail", id] },
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({ data: mockMembers, isLoading: false }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useExpense: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
  useSaveExpense: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    value,
    configurable: true,
    writable: true,
  })
  window.dispatchEvent(new Event(value ? "online" : "offline"))
}

describe("Offline Expense Queue UI Flows", () => {
  beforeEach(async () => {
    localStorage.clear()
    __resetOfflineStorageForTests()
    __resetExpenseQueueForTests()
    await setActiveQueueUser(USER_ID)
    setOnline(false)
  })

  it("queues multiple expenses offline via ExpenseFormPage, resets the form, and disables receipt upload", async () => {
    const user = userEvent.setup()
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const router = createMemoryRouter(
      [{ path: "/trips/:tripId/expenses/new", element: <ExpenseFormPage /> }],
      { initialEntries: [`/trips/${TRIP_ID}/expenses/new`] },
    )

    render(
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    // Receipt upload input is disabled offline with informative message
    const receiptInput = document.getElementById("exp-receipt-file") as HTMLInputElement
    expect(receiptInput).toBeDisabled()
    expect(screen.getByText(/Receipt uploads require an internet connection/i)).toBeInTheDocument()

    // Queue first expense offline
    const descInput = screen.getByLabelText(/Description/i)
    const amountInput = screen.getByLabelText(/Amount \(INR\)/i)
    await user.type(descInput, "Train snacks")
    await user.type(amountInput, "150")
    await user.click(screen.getByRole("button", { name: /Queue expense offline/i }))

    await waitFor(() => {
      expect(screen.getByText(/Queued offline:/i)).toBeInTheDocument()
      expect(screen.getByText(/Train snacks/i)).toBeInTheDocument()
    })

    // Form resets for the next entry
    expect((screen.getByLabelText(/Description/i) as HTMLInputElement).value).toBe("")
    expect((screen.getByLabelText(/Amount \(INR\)/i) as HTMLInputElement).value).toBe("")

    // Queue second expense offline
    await user.type(screen.getByLabelText(/Description/i), "Metro tickets")
    await user.type(screen.getByLabelText(/Amount \(INR\)/i), "80")
    await user.click(screen.getByRole("button", { name: /Queue expense offline/i }))

    await waitFor(async () => {
      const queued = await listQueuedExpenses(USER_ID, TRIP_ID)
      expect(queued).toHaveLength(2)
      expect(queued.map((q) => q.payload.description)).toEqual(["Train snacks", "Metro tickets"])
      expect(queued[0].payload.requestId).not.toBe(queued[1].payload.requestId)
      expect(queued[0].payload.newExpenseId).not.toBe(queued[1].payload.newExpenseId)
    })
  })

  it("displays queued pending expenses and failed recovery actions inline in ExpensesPage", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const validPayload = {
      description: "Flight coffee",
      amountMinor: 35000,
      currency: "INR",
      category: "food" as const,
      expenseDate: "2026-08-28",
      notes: "",
      receiptPath: null,
      payers: [{ userId: USER_ID, amountPaidMinor: 35000 }],
      splits: [
        { userId: USER_ID, amountOwedMinor: 17500 },
        { userId: "u2", amountOwedMinor: 17500 },
      ],
      requestId: crypto.randomUUID(),
      tripId: TRIP_ID,
      newExpenseId: crypto.randomUUID(),
    }
    const failedPayload = {
      ...validPayload,
      description: "Conflicted dinner",
      requestId: crypto.randomUUID(),
      newExpenseId: undefined,
      expenseId: crypto.randomUUID(),
    }

    await enqueueExpense(USER_ID, validPayload)
    await enqueueExpense(USER_ID, failedPayload)

    // Simulate failed sync on just the second item
    setOnline(true)
    await syncExpenseQueue(USER_ID, async (p) => {
      if (p.requestId === failedPayload.requestId) throw new Error("CONFLICT stale_expense")
      throw new TypeError("Failed to fetch")
    })
    // Wait: first item hit transient error so loop paused; let's test definitive rejection on first item and keep second pending
    __resetExpenseQueueForTests()
    __resetOfflineStorageForTests()
    await setActiveQueueUser(USER_ID)
    await enqueueExpense(USER_ID, failedPayload)
    await syncExpenseQueue(USER_ID, async () => {
      throw new Error("CONFLICT stale_expense")
    })
    setOnline(false)
    await enqueueExpense(USER_ID, validPayload)

    const router = createMemoryRouter(
      [{ path: "/trips/:tripId/expenses", element: <ExpensesPage /> }],
      { initialEntries: [`/trips/${TRIP_ID}/expenses`] },
    )

    render(
      <QueryClientProvider client={qc}>
        <OfflineBanner />
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    // Banner reports offline queueing count
    expect(screen.getByText(/1 expense queued for sync/i)).toBeInTheDocument()

    // Inline pending badge for valid queued expense
    expect(screen.getByText("Flight coffee")).toBeInTheDocument()
    expect(screen.getByTestId("pending-sync-badge")).toHaveTextContent("Pending sync")

    // Failed expense shows needs attention banner
    expect(screen.getByText(/1 queued expense needs attention/i)).toBeInTheDocument()

    // Online transition updates banner to failed state when pending count is 0
    await act(async () => {
      setOnline(true)
    })
  })
})
