import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { SettlementDialog } from "@/features/balances/SettlementDialog"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({
    rpc: vi.fn().mockResolvedValue({ data: { id: "s1" }, error: null }),
    auth: { getSession: vi.fn() }
  })
}))

describe("SettlementDialog", () => {
  it("renders outstanding and validates overpayment", async () => {
    const user=userEvent.setup()
    render(<SettlementDialog actorId="u1" open tripId="t1" fromId="u1" toId="u2" outstandingMinor={500} onClose={vi.fn()} />)
    expect(screen.getAllByText(/Outstanding/).length).toBeGreaterThan(0)
    // Try to enter overpayment
    const amount=screen.getByLabelText(/AMOUNT/i) as HTMLInputElement
    await user.clear(amount)
    await user.type(amount,"1000")
    await user.click(screen.getByRole("button", { name: /Record payment/i }))
    expect(await screen.findByText(/exceeds outstanding/)).toBeInTheDocument()
  })
  it("closed when open false renders nothing", () => {
    const { container } = render(<SettlementDialog actorId="u1" open={false} tripId="t1" fromId="u1" toId="u2" outstandingMinor={100} onClose={vi.fn()} />)
    expect(container.innerHTML).toBe("")
  })
  it("clears error message reactively when user modifies amount input or clicks full amount", async () => {
    const user = userEvent.setup()
    render(<SettlementDialog actorId="u1" open tripId="t1" fromId="u1" toId="u2" outstandingMinor={500} onClose={vi.fn()} />)
    const amount = screen.getByLabelText(/AMOUNT/i) as HTMLInputElement
    await user.clear(amount)
    await user.type(amount, "1000")
    await user.click(screen.getByRole("button", { name: /Record payment/i }))
    expect(await screen.findByText(/exceeds outstanding/)).toBeInTheDocument()

    // Type into amount input
    await user.type(amount, "0")
    expect(screen.queryByText(/exceeds outstanding/)).not.toBeInTheDocument()

    // Trigger error again
    await user.click(screen.getByRole("button", { name: /Record payment/i }))
    expect(await screen.findByText(/exceeds outstanding/)).toBeInTheDocument()

    // Click full amount button
    const fullAmountBtn = screen.getByRole("button", { name: /Full amount:/i })
    await user.click(fullAmountBtn)
    expect(screen.queryByText(/exceeds outstanding/)).not.toBeInTheDocument()
  })
})
