import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { SettlementHistory } from "@/features/balances/SettlementHistory"
import { BalancesPage } from "@/features/balances/BalancesPage"

const rpc = vi.fn()
vi.mock("@/lib/supabase", () => ({ getSupabase: () => ({ rpc }) }))
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u-debtor" } }) }))
vi.mock("@/lib/network", () => ({ useOnline: () => true }))
vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({ data: { id: "trip-1", name: "Goa", base_currency: "INR", status: "active" } }),
  tripKeys: { detail: (id: string) => ["trips", "detail", id] },
}))
vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u-owner", name: "Alice", role: "owner" },
      { user_id: "u-debtor", name: "Bob", role: "member" },
    ],
    isLoading: false,
    isError: false,
  }),
}))
vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => ({
    data: [
      { user_id: "u-owner", paid_minor: 100000, owed_minor: 50000, sent_minor: 0, received_minor: 0, net_minor: 50000 },
      { user_id: "u-debtor", paid_minor: 0, owed_minor: 50000, sent_minor: 0, received_minor: 0, net_minor: -50000 },
    ],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useSettlements: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
}))

const memberMap = new Map([
  ["u-owner", "Alice"],
  ["u-debtor", "Bob"],
  ["u-recorder", "Cara"],
  ["u-other", "Dave"],
])

const sampleSettlement = {
  id: "s-1",
  from_user_id: "u-debtor",
  to_user_id: "u-owner",
  recorded_by: "u-recorder",
  amount_minor: 50000,
  payment_method: "UPI",
  settled_at: "2026-04-02T10:00:00Z",
  deleted_at: null,
}

describe("SettlementDialog settlement ID return", () => {
  beforeEach(() => {
    rpc.mockReset()
    sessionStorage.clear()
  })

  it("passes the created settlement ID to onSuccess", async () => {
    rpc.mockResolvedValueOnce({ data: { id: "s-new-123" }, error: null })
    const onSuccess = vi.fn()

    render(
      <SettlementDialog
        open
        onClose={vi.fn()}
        actorId="u-debtor"
        tripId="trip-1"
        fromId="u-debtor"
        toId="u-owner"
        outstandingMinor={50000}
        currency="INR"
        onSuccess={onSuccess}
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "Record payment" }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith("s-new-123"))
  })
})

describe("SettlementHistory void action", () => {
  it("shows Void for recorder, debtor, and owner on active trips, and hides for unrelated member", () => {
    const onVoid = vi.fn().mockResolvedValue(undefined)

    const { rerender } = render(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-recorder"
        isOwner={false}
        isTripActive={true}
        canMutate={true}
        onVoid={onVoid}
      />
    )
    expect(screen.getByRole("button", { name: /Void payment/i })).toBeInTheDocument()

    rerender(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-debtor"
        isOwner={false}
        isTripActive={true}
        canMutate={true}
        onVoid={onVoid}
      />
    )
    expect(screen.getByRole("button", { name: /Void payment/i })).toBeInTheDocument()

    rerender(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-other"
        isOwner={true}
        isTripActive={true}
        canMutate={true}
        onVoid={onVoid}
      />
    )
    expect(screen.getByRole("button", { name: /Void payment/i })).toBeInTheDocument()

    rerender(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-other"
        isOwner={false}
        isTripActive={true}
        canMutate={true}
        onVoid={onVoid}
      />
    )
    expect(screen.queryByRole("button", { name: /Void payment/i })).not.toBeInTheDocument()
  })

  it("hides Void on non-active trips and disables it when offline", () => {
    const onVoid = vi.fn().mockResolvedValue(undefined)

    const { rerender } = render(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-debtor"
        isOwner={false}
        isTripActive={false}
        canMutate={true}
        onVoid={onVoid}
      />
    )
    expect(screen.queryByRole("button", { name: /Void payment/i })).not.toBeInTheDocument()

    rerender(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-debtor"
        isOwner={false}
        isTripActive={true}
        canMutate={false}
        onVoid={onVoid}
      />
    )
    expect(screen.getByRole("button", { name: /Void payment/i })).toBeDisabled()
  })

  it("opens ConfirmDialog before voiding and maps errors on failure", async () => {
    const onVoid = vi
      .fn()
      .mockRejectedValueOnce(new Error("PERMISSION_DENIED"))
      .mockResolvedValueOnce(undefined)

    render(
      <SettlementHistory
        settlements={[sampleSettlement]}
        memberMap={memberMap}
        baseCurrency="INR"
        currentUserId="u-debtor"
        isOwner={false}
        isTripActive={true}
        canMutate={true}
        onVoid={onVoid}
      />
    )

    fireEvent.click(screen.getByRole("button", { name: /Void payment/i }))
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Void payment?")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Void payment" }))
    expect(await screen.findByText("You don't have permission for that action.")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Void payment" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(onVoid).toHaveBeenCalledTimes(2)
  })
})

describe("BalancesPage settlement undo toast", () => {
  beforeEach(() => {
    rpc.mockReset()
    sessionStorage.clear()
  })

  it("shows an Undo toast after recording a settlement and calls void_settlement when clicked", async () => {
    rpc
      .mockResolvedValueOnce({ data: { id: "s-undo-42" }, error: null })
      .mockResolvedValueOnce({ error: null })

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/trips/trip-1/balances"]}>
            <Routes>
              <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: /Record payment ₹500\.00/i }))
    const submitBtn = screen.getByRole("button", { name: "Record payment" })
    fireEvent.click(submitBtn)

    const undoBtn = await screen.findByRole("button", { name: "Undo" })
    fireEvent.click(undoBtn)

    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2))
    expect(rpc.mock.calls[0][0]).toBe("record_settlement")
    expect(rpc.mock.calls[1][0]).toBe("void_settlement")
    expect(rpc.mock.calls[1][1].p_settlement_id).toBe("s-undo-42")
    expect(typeof rpc.mock.calls[1][1].p_request_id).toBe("string")
    expect(await screen.findByText("Payment voided")).toBeInTheDocument()
  })
})
