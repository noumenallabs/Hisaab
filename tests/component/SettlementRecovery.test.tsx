import { describe, it, expect, vi, beforeEach } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { SettlementDialog } from "@/features/balances/SettlementDialog"

const rpc = vi.fn()
vi.mock("@/lib/supabase", () => ({ getSupabase: () => ({ rpc }) }))

function showDialog(onSuccess = vi.fn()) {
  render(<SettlementDialog open onClose={vi.fn()} actorId="actor-a" tripId="trip" fromId="payer" toId="payee" outstandingMinor={10000} currency="EUR" onSuccess={onSuccess} />)
  return onSuccess
}

describe("record payment", () => {
  beforeEach(() => { rpc.mockReset(); sessionStorage.clear() })

  it("focuses the amount and retries a partial payment with the same request id", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "Network error" } }).mockResolvedValueOnce({ error: null })
    const onSuccess = showDialog()
    const amount = screen.getByLabelText(/Amount \(EUR\)/i)
    await waitFor(() => expect(amount).toHaveFocus())
    fireEvent.change(amount, { target: { value: "25.00" } })
    fireEvent.change(screen.getByLabelText(/reference/i), { target: { value: "bank:123" } })
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }))
    await screen.findByRole("alert")
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())
    const first = rpc.mock.calls[0][1].p_payload
    const second = rpc.mock.calls[1][1].p_payload
    expect(first.amountMinor).toBe(2500)
    expect(second.requestId).toBe(first.requestId)
    expect(second.settledAt).toBe(first.settledAt)
    expect(second).not.toHaveProperty("userId")
  })

  it("confirms a payment even when session storage is unavailable", async () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked") })
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked") })
    const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("blocked") })
    rpc.mockResolvedValue({ error: null })
    const onSuccess = showDialog()
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())
    get.mockRestore(); set.mockRestore(); remove.mockRestore()
  })
})
