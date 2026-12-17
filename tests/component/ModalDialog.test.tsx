import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useRef, useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ModalDialog } from "@/components/feedback/ModalDialog"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { PairwiseBreakdownDialog } from "@/features/balances/PairwiseBreakdownDialog"
import { ShareSummaryModal } from "@/features/balances/ShareSummaryModal"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { ToastProvider } from "@/components/feedback/ToastProvider"

vi.mock("@/features/trips/api", () => ({
  listInvites: vi.fn().mockResolvedValue([
    { id: "inv-1", code: "TEST9999", is_active: true, expires_at: "2026-12-31T00:00:00Z", use_count: 0 },
  ]),
  createInvite: vi.fn().mockResolvedValue({ id: "inv-2", code: "NEW9999" }),
}))

describe("ModalDialog shared native <dialog> component", () => {
  let rootEl: HTMLDivElement

  beforeEach(() => {
    rootEl = document.createElement("div")
    rootEl.id = "root"
    document.body.appendChild(rootEl)
  })

  afterEach(() => {
    rootEl.remove()
    document.body.style.overflow = ""
  })

  it("renders native <dialog>, sets inert on #root, transfers focus, and restores focus on close", async () => {
    const user = userEvent.setup()

    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Modal
          </button>
          <ModalDialog open={open} onClose={() => setOpen(false)} labelledBy="test-title" describedBy="test-desc">
            <h2 id="test-title">Dialog Title</h2>
            <p id="test-desc">Dialog Description</p>
            <button type="button">First Action</button>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </ModalDialog>
        </div>
      )
    }

    render(<Harness />, { container: rootEl })
    const trigger = screen.getByRole("button", { name: "Open Modal" })
    trigger.focus()
    expect(trigger).toHaveFocus()

    await user.click(trigger)

    const dialog = screen.getByRole("dialog")
    expect(dialog.tagName).toBe("DIALOG")
    expect(dialog).toHaveAttribute("aria-labelledby", "test-title")
    expect(dialog).toHaveAttribute("aria-describedby", "test-desc")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(rootEl).toHaveAttribute("inert")
    expect(document.body.style.overflow).toBe("hidden")

    // Initial focus moves to first focusable descendant
    const firstBtn = screen.getByRole("button", { name: "First Action" })
    const closeBtn = screen.getByRole("button", { name: "Close" })
    expect(firstBtn).toHaveFocus()

    // Tab cycles strictly within the dialog
    await user.tab()
    expect(closeBtn).toHaveFocus()
    await user.tab()
    expect(firstBtn).toHaveFocus()
    await user.tab({ shift: true })
    expect(closeBtn).toHaveFocus()

    // Closing removes inert and restores focus to trigger
    await user.click(closeBtn)
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(rootEl).not.toHaveAttribute("inert")
    expect(document.body.style.overflow).toBe("")
    expect(trigger).toHaveFocus()
  })

  it("focuses initialFocusRef when provided and falls back to panel tabIndex=-1 when no focusable children exist", () => {
    function InitialFocusHarness() {
      const secondRef = useRef<HTMLButtonElement>(null)
      return (
        <ModalDialog open onClose={vi.fn()} ariaLabel="Custom initial focus" initialFocusRef={secondRef}>
          <button type="button">First</button>
          <button type="button" ref={secondRef}>
            Second
          </button>
        </ModalDialog>
      )
    }

    const { unmount } = render(<InitialFocusHarness />)
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-label", "Custom initial focus")
    expect(screen.getByRole("button", { name: "Second" })).toHaveFocus()
    unmount()

    render(
      <ModalDialog open onClose={vi.fn()} ariaLabel="No focusables" panelId="empty-panel">
        <p>Read-only notice</p>
      </ModalDialog>
    )
    const panel = document.getElementById("empty-panel")
    expect(panel).toHaveAttribute("tabindex", "-1")
    expect(panel).toHaveFocus()
  })

  it("reclaims focus inside the dialog if activeElement falls outside the focusable node list on Tab", () => {
    render(
      <ModalDialog open onClose={vi.fn()} ariaLabel="Strict trap" panelId="strict-panel">
        <button type="button">First</button>
        <button type="button">Last</button>
      </ModalDialog>,
      { container: rootEl }
    )

    const panel = document.getElementById("strict-panel")!
    const first = screen.getByRole("button", { name: "First" })
    const last = screen.getByRole("button", { name: "Last" })

    // Simulate focus on dialog container (outside the focusable list)
    panel.focus()
    expect(panel).toHaveFocus()

    fireEvent.keyDown(window, { key: "Tab" })
    expect(first).toHaveFocus()

    // Simulate focus escaping to body
    document.body.focus()
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true })
    expect(last).toHaveFocus()
  })

  it("blocks Escape, native cancel event, and backdrop click when preventClose is true", () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <ModalDialog open onClose={onClose} preventClose={true} ariaLabel="Locked modal">
        <button type="button">Working</button>
      </ModalDialog>,
      { container: rootEl }
    )

    const dialog = screen.getByRole("dialog")

    // Escape key blocked
    fireEvent.keyDown(window, { key: "Escape" })
    expect(onClose).not.toHaveBeenCalled()

    // Native cancel event blocked
    const cancelEvent = new Event("cancel", { cancelable: true })
    dialog.dispatchEvent(cancelEvent)
    expect(cancelEvent.defaultPrevented).toBe(true)
    expect(onClose).not.toHaveBeenCalled()

    // Backdrop click blocked
    fireEvent.click(dialog)
    expect(onClose).not.toHaveBeenCalled()

    // Once preventClose becomes false, cancel and backdrop click invoke onClose
    rerender(
      <ModalDialog open onClose={onClose} preventClose={false} ariaLabel="Locked modal">
        <button type="button">Working</button>
      </ModalDialog>
    )

    const allowedCancel = new Event("cancel", { cancelable: true })
    dialog.dispatchEvent(allowedCancel)
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(dialog)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it("does not re-run cleanup or restore focus when ConfirmDialog pending state changes while open", async () => {
    const user = userEvent.setup()

    function ConfirmHarness() {
      const [open, setOpen] = useState(false)
      const [pending, setPending] = useState(false)
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Delete Item
          </button>
          <button type="button" onClick={() => setPending((p) => !p)}>
            Toggle Pending
          </button>
          <ConfirmDialog
            open={open}
            pending={pending}
            onClose={() => setOpen(false)}
            onConfirm={() => {
              setPending(true)
              return new Promise(() => {})
            }}
            title="Delete expense?"
            description="Cannot be undone."
            confirmLabel="Delete"
            danger
          />
        </div>
      )
    }

    render(<ConfirmHarness />, { container: rootEl })
    const trigger = screen.getByRole("button", { name: "Delete Item" })
    trigger.focus()
    await user.click(trigger)

    const cancelBtn = screen.getByRole("button", { name: "Cancel" })
    expect(cancelBtn).toHaveFocus()

    // Click Delete -> sets pending=true while dialog stays open
    const confirmBtn = screen.getByRole("button", { name: "Delete" })
    await user.click(confirmBtn)

    // Focus MUST NOT return to trigger while open
    expect(trigger).not.toHaveFocus()
    expect(rootEl).toHaveAttribute("inert")

    // Escape is blocked while pending
    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  it("does not restore focus when ShareSummaryModal opts prop changes while open", () => {
    const trigger = document.createElement("button")
    trigger.textContent = "Share"
    rootEl.appendChild(trigger)
    trigger.focus()

    const baseOpts = {
      tripName: "Lisbon Trip",
      currency: "EUR",
      totalMinor: 50000,
      expenseCount: 3,
      memberCount: 2,
      transfers: [],
      categories: [],
    }

    const { rerender, unmount } = render(
      <ToastProvider>
        <ShareSummaryModal open={true} onClose={vi.fn()} opts={baseOpts} />
      </ToastProvider>
    )

    // Focus moved inside the dialog (first focusable is Close button)
    const closeBtn = screen.getByRole("button", { name: "Close dialog" })
    expect(closeBtn).toHaveFocus()

    // Re-render with a fresh inline opts object
    rerender(
      <ToastProvider>
        <ShareSummaryModal open={true} onClose={vi.fn()} opts={{ ...baseOpts, expenseCount: 4 }} />
      </ToastProvider>
    )

    // Focus must remain inside the dialog, NOT bounce back to trigger
    expect(closeBtn).toHaveFocus()
    expect(trigger).not.toHaveFocus()

    unmount()
    expect(trigger).toHaveFocus()
  })

  it("moves initial focus inside PairwiseBreakdownDialog, InviteTravelerModal, and SettlementDialog", () => {
    const trigger = document.createElement("button")
    trigger.textContent = "Trigger"
    rootEl.appendChild(trigger)

    // 1. PairwiseBreakdownDialog
    trigger.focus()
    const pw = render(
      <PairwiseBreakdownDialog
        open={true}
        onClose={vi.fn()}
        expenses={[]}
        fromId="u1"
        toId="u2"
        fromName="Alice"
        toName="Bob"
        transferAmountMinor={1000}
        baseCurrency="INR"
      />
    )
    expect(screen.getByRole("button", { name: "Close dialog" })).toHaveFocus()
    pw.unmount()
    expect(trigger).toHaveFocus()

    // 2. InviteTravelerModal
    trigger.focus()
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const inv = render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <InviteTravelerModal open={true} onClose={vi.fn()} tripId="t1" tripName="Goa" />
        </ToastProvider>
      </QueryClientProvider>
    )
    expect(screen.getByRole("button", { name: "Close invite modal" })).toHaveFocus()
    inv.unmount()
    expect(trigger).toHaveFocus()

    // 3. SettlementDialog focuses amountInputRef
    trigger.focus()
    const settle = render(
      <SettlementDialog
        open={true}
        onClose={vi.fn()}
        tripId="t1"
        fromId="u1"
        toId="u2"
        fromName="Alice"
        toName="Bob"
        outstandingMinor={5000}
        currency="INR"
      />
    )
    expect(screen.getByLabelText(/Amount/i)).toHaveFocus()
    settle.unmount()
    expect(trigger).toHaveFocus()
  })
})
