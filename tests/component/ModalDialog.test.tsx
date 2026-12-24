import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useRef } from "react"
import { ModalDialog } from "@/components/feedback/ModalDialog"
import { SettlementHistory } from "@/features/balances/SettlementHistory"

describe("ModalDialog (native <dialog> primitive)", () => {
  afterEach(() => {
    delete (HTMLDialogElement.prototype as any).showModal
    delete (HTMLDialogElement.prototype as any).close
  })

  it("renders nothing when initially closed", () => {
    const { container } = render(
      <ModalDialog open={false} onClose={vi.fn()} ariaLabel="Test dialog">
        <p>Hidden</p>
      </ModalDialog>
    )
    expect(container.innerHTML).toBe("")
  })

  it("uses native showModal() and close() when supported by the browser", () => {
    const showModalSpy = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "")
    })
    const closeSpy = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute("open")
    })
    HTMLDialogElement.prototype.showModal = showModalSpy
    HTMLDialogElement.prototype.close = closeSpy

    const onClose = vi.fn()
    const { rerender } = render(
      <ModalDialog open={true} onClose={onClose} ariaLabel="Native modal" id="native-modal">
        <p>Hello native dialog</p>
      </ModalDialog>
    )

    const dialog = document.getElementById("native-modal") as HTMLDialogElement
    expect(dialog).not.toBeNull()
    expect(dialog.tagName).toBe("DIALOG")
    expect(showModalSpy).toHaveBeenCalledTimes(1)
    expect(dialog).toHaveAttribute("open")
    expect(dialog).toHaveAttribute("aria-modal", "true")

    // Native cancel event (Escape) triggers onClose when idle
    const cancelEvent = new Event("cancel", { cancelable: true })
    dialog.dispatchEvent(cancelEvent)
    expect(cancelEvent.defaultPrevented).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)

    // Closing calls native close()
    rerender(
      <ModalDialog open={false} onClose={onClose} ariaLabel="Native modal" id="native-modal">
        <p>Hello native dialog</p>
      </ModalDialog>
    )
    expect(closeSpy).toHaveBeenCalledTimes(1)
  })

  it("blocks Escape (cancel) and backdrop clicks when preventClose is true", () => {
    const showModalSpy = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "")
    })
    HTMLDialogElement.prototype.showModal = showModalSpy

    const onClose = vi.fn()
    render(
      <ModalDialog open={true} onClose={onClose} preventClose={true} ariaLabel="Busy modal" id="busy-modal">
        <button type="button">Working...</button>
      </ModalDialog>
    )

    const dialog = document.getElementById("busy-modal") as HTMLDialogElement
    const cancelEvent = new Event("cancel", { cancelable: true })
    dialog.dispatchEvent(cancelEvent)
    expect(cancelEvent.defaultPrevented).toBe(true)
    expect(onClose).not.toHaveBeenCalled()

    // Clicking backdrop (dialog element itself) should not close
    fireEvent.click(dialog)
    expect(onClose).not.toHaveBeenCalled()
  })

  it("closes on backdrop click but not on inner content click when idle", () => {
    const onClose = vi.fn()
    render(
      <ModalDialog open={true} onClose={onClose} ariaLabel="Idle modal" id="idle-modal">
        <button type="button">Inside</button>
      </ModalDialog>
    )

    // Clicking inner content does not close
    fireEvent.click(screen.getByRole("button", { name: "Inside" }))
    expect(onClose).not.toHaveBeenCalled()

    // Clicking dialog backdrop closes
    const dialog = document.getElementById("idle-modal") as HTMLElement
    fireEvent.click(dialog)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("focuses initialFocusRef on open and restores focus to trigger on close", () => {
    function Harness({ open, onClose }: { open: boolean; onClose: () => void }) {
      const btnRef = useRef<HTMLButtonElement>(null)
      return (
        <ModalDialog open={open} onClose={onClose} initialFocusRef={btnRef} ariaLabel="Focus test">
          <button ref={btnRef} type="button">
            Initial focus
          </button>
        </ModalDialog>
      )
    }

    const trigger = document.createElement("button")
    trigger.textContent = "Trigger"
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    const { rerender } = render(<Harness open={true} onClose={vi.fn()} />)
    expect(screen.getByRole("button", { name: "Initial focus" })).toHaveFocus()

    rerender(<Harness open={false} onClose={vi.fn()} />)
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it("supports lightbox variant without mobile grab bar", () => {
    render(
      <ModalDialog open={true} onClose={vi.fn()} variant="lightbox" ariaLabel="Receipt preview" id="receipt-lightbox">
        <img src="https://example.com/receipt.png" alt="Receipt" />
      </ModalDialog>
    )

    const dialog = document.getElementById("receipt-lightbox")
    expect(dialog).not.toBeNull()
    expect(dialog).toHaveClass("hissaab-dialog--lightbox")
    expect(dialog?.querySelector(".h-1\\.5.w-12")).toBeNull()
  })
})

describe("SettlementHistory CSS Grid expansion", () => {
  it("toggles data-expanded and rotating chevron without unmounting the region", async () => {
    const user = userEvent.setup()
    const memberMap = new Map([
      ["u1", "Alex"],
      ["u2", "Jordan"],
    ])
    const settlements = [
      {
        id: "s1",
        from_user_id: "u1",
        to_user_id: "u2",
        amount_minor: 2500,
        payment_method: "UPI",
        settled_at: "2026-08-01T12:00:00Z",
      },
    ]

    render(<SettlementHistory settlements={settlements} memberMap={memberMap} baseCurrency="INR" />)

    const toggle = screen.getByRole("button", { name: /Collapse history/i })
    const region = document.getElementById("payment-history-content")
    expect(region).not.toBeNull()
    expect(region).toHaveAttribute("data-expanded", "true")
    expect(region).toHaveClass("grid", "grid-rows-[0fr]", "data-[expanded=true]:grid-rows-[1fr]")

    await user.click(toggle)
    expect(region).toHaveAttribute("data-expanded", "false")
    expect(screen.getByRole("button", { name: /Expand history/i })).toHaveAttribute("aria-expanded", "false")

    await user.click(screen.getByRole("button", { name: /Expand history/i }))
    expect(region).toHaveAttribute("data-expanded", "true")
  })
})
