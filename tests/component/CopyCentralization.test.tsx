import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { TripsPage } from "@/features/trips/TripsPage"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"

const mockRpc = vi.fn()
const mockGetSupabase = vi.fn()
vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockGetSupabase(),
}))

const mockListInvites = vi.fn()
const mockCreateInvite = vi.fn()
vi.mock("@/features/trips/api", () => ({
  listInvites: (...args: any[]) => mockListInvites(...args),
  createInvite: (...args: any[]) => mockCreateInvite(...args),
}))

const mockUseTripsQuery = vi.fn()
const mockUseTrip = vi.fn()
vi.mock("@/features/trips/hooks", () => ({
  useTripsQuery: () => mockUseTripsQuery(),
  useTrip: () => mockUseTrip(),
  tripKeys: { all: ["trips"], detail: (id: string) => ["trips", id] },
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [{ user_id: "u1", name: "Alice", role: "owner" }],
  }),
}))

const mockUseExpense = vi.fn()
vi.mock("@/features/expenses/hooks", () => ({
  useExpense: () => mockUseExpense(),
}))

const mockUseActivity = vi.fn()
vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => mockUseActivity(),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u1" } },
    user: { id: "u1", name: "Alice" },
  }),
}))

function wrap(ui: React.ReactElement, initialEntries = ["/"]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe("Centralized user copy, labels, and payment defaults", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSupabase.mockReturnValue({ rpc: mockRpc })
  })

  it("InviteTravelerModal uses Hissaab in WhatsApp share and avoids zero-sum jargon", async () => {
    const user = userEvent.setup()
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null)
    mockListInvites.mockResolvedValue([
      { id: "inv1", code: "GOA2026", is_active: true },
    ])

    wrap(
      <InviteTravelerModal
        open={true}
        onClose={vi.fn()}
        tripId="t1"
        tripName="Goa Getaway"
      />,
    )

    const shareBtn = await screen.findByRole("button", {
      name: /Share via WhatsApp/i,
    })
    expect(screen.queryByText(/zero-sum/i)).not.toBeInTheDocument()
    expect(screen.getByText(/shared balances/i)).toBeInTheDocument()

    await user.click(shareBtn)
    expect(openSpy).toHaveBeenCalledTimes(1)
    const waUrl = String(openSpy.mock.calls[0][0])
    const decoded = decodeURIComponent(waUrl)
    expect(decoded).toContain("Hissaab")
    expect(decoded).not.toContain("SplitPurse")
    openSpy.mockRestore()
  })

  it("SettlementDialog defaults to UPI for INR, Bank Transfer for non-INR, and resets on currency change", () => {
    const baseProps = {
      actorId: "u1",
      open: true,
      onClose: vi.fn(),
      tripId: "t1",
      fromId: "u1",
      toId: "u2",
      fromName: "Alice",
      toName: "Bob",
      outstandingMinor: 5000,
    }

    const { rerender } = render(
      <SettlementDialog {...baseProps} currency="INR" />,
    )

    const methodSelect = screen.getByLabelText(
      /Payment Method/i,
    ) as HTMLSelectElement
    const refInput = screen.getByLabelText(/REFERENCE/i) as HTMLInputElement

    expect(methodSelect.value).toBe("UPI")
    expect(refInput.placeholder).toMatch(/UPI/i)

    // Reopen for a EUR trip
    rerender(<SettlementDialog {...baseProps} open={false} currency="INR" />)
    rerender(<SettlementDialog {...baseProps} open={true} currency="EUR" />)

    const eurMethodSelect = screen.getByLabelText(
      /Payment Method/i,
    ) as HTMLSelectElement
    const eurRefInput = screen.getByLabelText(/REFERENCE/i) as HTMLInputElement

    expect(eurMethodSelect.value).toBe("Bank Transfer")
    expect(eurRefInput.placeholder).not.toMatch(/UPI/i)
    // UPI remains available in dropdown for all trips
    expect(screen.getByRole("option", { name: "UPI" })).toBeInTheDocument()
  })

  it("TripsPage routes fetch errors through toUserMessage without exposing Supabase/RLS/migration jargon", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co")
    mockUseTripsQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error("PGRST301: Supabase RLS policy violation"),
    })

    wrap(<TripsPage />)

    const alert = screen.getByRole("alert")
    expect(alert.textContent).not.toMatch(/supabase|RLS|migration|PGRST/i)
    expect(alert.textContent).toMatch(/couldn't load your trips/i)
    vi.unstubAllEnvs()
  })

  it("ExpenseDetailPage formats audit actions, deduplicates timestamps, and uses plain delete copy", async () => {
    const user = userEvent.setup()
    mockUseTrip.mockReturnValue({
      data: { id: "t1", name: "Goa", status: "active", base_currency: "INR" },
    })
    mockUseExpense.mockReturnValue({
      data: {
        id: "e1",
        description: "Beach Dinner",
        category: "food",
        amount_minor: 120000,
        currency: "INR",
        expense_date: "2026-08-20",
        created_at: "2026-08-20T10:00:00Z",
        updated_at: "2026-08-20T12:00:00Z",
        created_by: "u1",
        updated_by: "u1",
        expense_payers: [{ user_id: "u1", amount_paid_minor: 120000 }],
        expense_splits: [{ user_id: "u1", amount_owed_minor: 120000 }],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseActivity.mockReturnValue({
      isError: false,
      hasNextPage: false,
      data: {
        pages: [
          [
            {
              id: "a1",
              entity_type: "expense",
              entity_id: "e1",
              action: "update",
              created_at: "2026-08-20T12:00:00Z",
              changed_fields: ["amountMinor", "receiptPath"],
            },
            {
              id: "a2",
              entity_type: "expense",
              entity_id: "e1",
              action: "soft_delete",
              created_at: "2026-08-20T13:00:00Z",
              changed_fields: ["deleted_at"],
            },
          ],
        ],
      },
    })

    wrap(
      <Routes>
        <Route
          path="/trips/:tripId/expenses/:expenseId"
          element={<ExpenseDetailPage />}
        />
      </Routes>,
      ["/trips/t1/expenses/e1"],
    )

    expect(screen.getByText(/Updated · .* · Amount, Receipt/)).toBeInTheDocument()
    expect(screen.getByText(/Removed · .* · Status/)).toBeInTheDocument()
    expect(screen.queryByText(/soft_delete/)).not.toBeInTheDocument()
    expect(screen.queryByText(/amountMinor/)).not.toBeInTheDocument()
    // Fallback Created row should not duplicate when activity entries exist
    expect(screen.queryByText(/^Created /)).not.toBeInTheDocument()

    // Open delete confirmation dialog
    await user.click(screen.getByRole("button", { name: "Delete" }))
    expect(
      screen.getByText(/This removes the expense from trip totals/i),
    ).toBeInTheDocument()
    expect(screen.queryByText(/soft-deletes/i)).not.toBeInTheDocument()
  })
})
