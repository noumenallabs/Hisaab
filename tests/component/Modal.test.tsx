import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useRef, useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router"
import { Modal } from "@/components/ui/Modal"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { PairwiseBreakdownDialog } from "@/features/balances/PairwiseBreakdownDialog"
import { ShareSummaryModal } from "@/features/balances/ShareSummaryModal"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"

vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock("@/features/trips/api", () => ({
  listInvites: vi.fn().mockResolvedValue([
    {
      id: "inv-1",
      code: "CREW2026",
      is_active: true,
      expires_at: "2026-12-31T00:00:00Z",
      use_count: 0,
    },
  ]),
  createInvite: vi.fn().mockResolvedValue({ code: "CREW2026" }),
}))

vi.mock("@/features/balances/generateSummaryCanvas", () => ({
  generateSummaryImageDataUrl: vi.fn(() => "data:image/png;base64,fake"),
  shareSummaryImageCard: vi.fn(),
  downloadSummaryImage: vi.fn(),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: vi.fn(() => ({ rpc: vi.fn().mockResolvedValue({ error: null }) })),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ session: { user: { id: "u1" } } }),
}))

vi.mock("@/lib/receipts", () => ({
  getSignedReceiptUrl: vi.fn().mockResolvedValue("https://example.com/receipt.jpg"),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({ data: { id: "t1", status: "active", base_currency: "INR" } }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [{ user_id: "u1", name: "Arun", role: "owner" }],
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpense: () => ({
    data: {
      id: "e1",
      description: "Beach Shack Dinner",
      category: "food",
      amount_minor: 45000,
      currency: "INR",
      expense_date: "2026-08-15",
      receipt_path: "t1/receipt.jpg",
      created_by: "u1",
      created_at: "2026-08-15T12:00:00Z",
      updated_at: "2026-08-15T12:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 45000 }],
      expense_splits: [{ user_id: "u1", amount_owed_minor: 45000 }],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => ({
    data: { pages: [[]] },
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
}))

function ensureAppRoot() {
  let root = document.getElementById("root")
  if (!root) {
    root = document.createElement("div")
    root.id = "root"
    document.body.appendChild(root)
  }
  return root
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

describe("Shared Modal primitive", () => {
  beforeEach(() => {
    const root = ensureAppRoot()
    root.removeAttribute("aria-hidden")
    root.removeAttribute("inert")
    document.body.style.overflow = ""
  })

  afterEach(() => {
    const root = document.getElementById("root")
    if (root) {
      root.removeAttribute("aria-hidden")
      root.removeAttribute("inert")
    }
    document.body.style.overflow = ""
  })

  it("moves initial focus to initialFocusRef, traps Tab/Shift+Tab even from outside, locks scroll, hides #root with inert, and restores focus", async () => {
    const user = userEvent.setup()
    const root = ensureAppRoot()

    function Harness() {
      const [open, setOpen] = useState(false)
      const secondRef = useRef<HTMLButtonElement>(null)
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open modal
          </button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            initialFocusRef={secondRef}
            ariaLabelledBy="m-title"
            ariaDescribedBy="m-desc"
            panelId="test-modal-panel"
          >
            <h2 id="m-title">Title</h2>
            <p id="m-desc">Description</p>
            <button type="button">First</button>
            <button type="button" ref={secondRef}>
              Second
            </button>
          </Modal>
        </div>
      )
    }

    render(<Harness />, { container: root })
    const trigger = screen.getByRole("button", { name: "Open modal" })
    trigger.focus()
    await user.click(trigger)

    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(dialog).toHaveAttribute("aria-labelledby", "m-title")
    expect(dialog).toHaveAttribute("aria-describedby", "m-desc")
    expect(document.body.style.overflow).toBe("hidden")
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    const firstBtn = screen.getByRole("button", { name: "First" })
    const secondBtn = screen.getByRole("button", { name: "Second" })
    expect(document.activeElement).toBe(secondBtn)

    // Tab wraps from last -> first
    await user.tab()
    expect(document.activeElement).toBe(firstBtn)

    // Shift+Tab wraps from first -> last
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(secondBtn)

    // If focus somehow escapes outside dialog, Tab pulls it back inside
    secondBtn.blur()
    expect(document.activeElement).toBe(document.body)
    fireEvent.keyDown(window, { key: "Tab" })
    expect(document.activeElement).toBe(firstBtn)

    firstBtn.blur()
    expect(document.activeElement).toBe(document.body)
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true })
    expect(document.activeElement).toBe(secondBtn)

    // Escape closes and restores focus + background
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe("")
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(root).not.toHaveAttribute("inert")
    expect(document.activeElement).toBe(trigger)
  })

  it("focuses the dialog container (tabIndex=-1) when no focusable children exist", () => {
    render(
      <Modal open onClose={vi.fn()} ariaLabel="Empty dialog" panelId="empty-panel">
        <p>No interactive controls</p>
      </Modal>,
    )
    const panel = document.getElementById("empty-panel")
    expect(panel).toHaveAttribute("tabindex", "-1")
    expect(document.activeElement).toBe(panel)

    fireEvent.keyDown(window, { key: "Tab" })
    expect(document.activeElement).toBe(panel)
  })

  it("blocks Escape and backdrop dismissal when disableDismiss is true and supports 44x44px optional close button", () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <Modal
        open
        onClose={onClose}
        disableDismiss
        showCloseButton
        closeButtonLabel="Dismiss sheet"
        ariaLabel="Busy dialog"
      >
        <p>Working...</p>
      </Modal>,
    )

    const closeBtn = screen.getByRole("button", { name: "Dismiss sheet" })
    expect(closeBtn).toHaveClass("h-11", "w-11")
    expect(closeBtn).toBeDisabled()

    fireEvent.keyDown(window, { key: "Escape" })
    const backdrop = document.querySelector(".animate-modal-backdrop") as HTMLElement
    fireEvent.click(backdrop)
    expect(onClose).not.toHaveBeenCalled()

    rerender(
      <Modal
        open
        onClose={onClose}
        disableDismiss={false}
        showCloseButton
        closeButtonLabel="Dismiss sheet"
        ariaLabel="Busy dialog"
      >
        <p>Done</p>
      </Modal>,
    )
    fireEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("keeps body scroll locked and #root inert until the last stacked modal closes", async () => {
    const user = userEvent.setup()
    const root = ensureAppRoot()

    function StackedHarness() {
      const [firstOpen, setFirstOpen] = useState(true)
      const [secondOpen, setSecondOpen] = useState(false)
      return (
        <>
          <Modal open={firstOpen} onClose={() => setFirstOpen(false)} ariaLabel="First modal">
            <button type="button" onClick={() => setSecondOpen(true)}>
              Open second
            </button>
          </Modal>
          <Modal open={secondOpen} onClose={() => setSecondOpen(false)} ariaLabel="Second modal">
            <button type="button" onClick={() => setSecondOpen(false)}>
              Close second
            </button>
          </Modal>
        </>
      )
    }

    render(<StackedHarness />, { container: root })
    expect(document.body.style.overflow).toBe("hidden")
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    await user.click(screen.getByRole("button", { name: "Open second" }))
    expect(screen.getByRole("dialog", { name: "Second modal" })).toBeInTheDocument()

    // Escape closes ONLY the topmost (Second) modal
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog", { name: "Second modal" })).not.toBeInTheDocument()
    expect(screen.getByRole("dialog", { name: "First modal" })).toBeInTheDocument()

    // Background MUST remain locked while First modal is still open
    expect(document.body.style.overflow).toBe("hidden")
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    // Closing First modal finally releases background lock
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog", { name: "First modal" })).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe("")
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(root).not.toHaveAttribute("inert")
  })
})

describe("Migrated dialogs focus & accessibility", () => {
  beforeEach(() => {
    const root = ensureAppRoot()
    root.removeAttribute("aria-hidden")
    root.removeAttribute("inert")
    document.body.style.overflow = ""
  })

  it("PairwiseBreakdownDialog moves initial focus inside, traps Tab, sets #root inert, and restores focus", async () => {
    const user = userEvent.setup()
    const root = ensureAppRoot()
    const trigger = document.createElement("button")
    trigger.textContent = "Trigger"
    root.appendChild(trigger)
    trigger.focus()

    const onClose = vi.fn()
    const { unmount } = render(
      <PairwiseBreakdownDialog
        open
        onClose={onClose}
        expenses={[]}
        fromId="u2"
        toId="u1"
        fromName="Sneha"
        toName="Arun"
        transferAmountMinor={2000}
        baseCurrency="INR"
      />,
    )

    const panel = document.getElementById("pairwise-dialog")!
    expect(panel.contains(document.activeElement)).toBe(true)
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    const closeBtn = screen.getByRole("button", { name: "Close dialog" })
    const doneBtn = screen.getByRole("button", { name: "Done" })
    expect(closeBtn).toHaveClass("h-11", "w-11")
    expect(document.activeElement).toBe(closeBtn)

    await user.tab()
    expect(document.activeElement).toBe(doneBtn)
    await user.tab()
    expect(document.activeElement).toBe(closeBtn)

    unmount()
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(root).not.toHaveAttribute("inert")
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it("ShareSummaryModal moves initial focus inside, traps Tab, and sets #root inert", async () => {
    const user = userEvent.setup()
    const root = ensureAppRoot()

    const { unmount } = render(
      <ShareSummaryModal
        open
        onClose={vi.fn()}
        opts={{
          tripName: "Goa",
          currency: "INR",
          totalMinor: 10000,
          expenseCount: 2,
          transfers: [],
        }}
      />,
    )

    const panel = document.getElementById("share-dialog")!
    expect(panel.contains(document.activeElement)).toBe(true)
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    const closeBtn = screen.getByRole("button", { name: "Close dialog" })
    expect(closeBtn).toHaveClass("h-11", "w-11")
    expect(document.activeElement).toBe(closeBtn)

    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /WhatsApp/i }))

    unmount()
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(root).not.toHaveAttribute("inert")
  })

  it("InviteTravelerModal moves initial focus inside, traps Tab, and sets #root inert", async () => {
    const user = userEvent.setup()
    const root = ensureAppRoot()

    const { unmount } = renderWithQuery(
      <InviteTravelerModal open onClose={vi.fn()} tripId="t1" tripName="Goa" />,
    )

    const panel = document.getElementById("invite-dialog")!
    expect(panel.contains(document.activeElement)).toBe(true)
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    const closeHeaderBtn = screen.getByRole("button", { name: "Close invite modal" })
    expect(closeHeaderBtn).toHaveClass("h-11", "w-11")
    expect(document.activeElement).toBe(closeHeaderBtn)

    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }))

    unmount()
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(root).not.toHaveAttribute("inert")
  })

  it("ConfirmDialog focuses Cancel and SettlementDialog focuses amount input on mount", () => {
    const root = ensureAppRoot()
    const { unmount: unmountConfirm } = render(
      <ConfirmDialog open onClose={vi.fn()} onConfirm={vi.fn()} title="Confirm" description="Desc" />,
    )
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }))
    expect(root).toHaveAttribute("inert")
    unmountConfirm()
    expect(root).not.toHaveAttribute("inert")

    const { unmount: unmountSettle } = render(
      <SettlementDialog
        open
        onClose={vi.fn()}
        tripId="t1"
        fromId="u2"
        toId="u1"
        outstandingMinor={5000}
        currency="INR"
      />,
    )
    expect(document.activeElement).toBe(screen.getByLabelText(/Amount/i))
    expect(root).toHaveAttribute("inert")
    unmountSettle()
    expect(root).not.toHaveAttribute("inert")
  })

  it("ExpenseDetailPage receipt lightbox traps focus, locks scroll, sets #root inert, uses 44x44px close button, and restores focus", async () => {
    const user = userEvent.setup()
    const root = ensureAppRoot()

    render(
      <MemoryRouter initialEntries={["/trips/t1/expenses/e1"]}>
        <Routes>
          <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
        </Routes>
      </MemoryRouter>,
      { container: root },
    )

    const openLightboxBtn = await screen.findByRole("button", { name: "View full receipt" })
    openLightboxBtn.focus()
    await user.click(openLightboxBtn)

    const dialog = screen.getByRole("dialog", { name: "Receipt preview lightbox" })
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(document.body.style.overflow).toBe("hidden")
    expect(root).toHaveAttribute("aria-hidden", "true")
    expect(root).toHaveAttribute("inert")

    const lightboxPanel = document.getElementById("receipt-lightbox")!
    expect(lightboxPanel.contains(document.activeElement)).toBe(true)

    const downloadLink = screen.getByRole("link", { name: "Download" })
    const closeBtn = screen.getByRole("button", { name: "Close lightbox" })
    expect(closeBtn).toHaveClass("h-11", "w-11")
    expect(document.activeElement).toBe(downloadLink)

    await user.tab()
    expect(document.activeElement).toBe(closeBtn)
    await user.tab()
    expect(document.activeElement).toBe(downloadLink)

    // Escape closes and restores focus to trigger
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Receipt preview lightbox" })).not.toBeInTheDocument()
    })
    expect(document.body.style.overflow).toBe("")
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(root).not.toHaveAttribute("inert")
    expect(document.activeElement).toBe(openLightboxBtn)

    // Re-open and close via backdrop click
    await user.click(openLightboxBtn)
    const backdrop = document.querySelector(".animate-modal-backdrop") as HTMLElement
    fireEvent.click(backdrop)
    expect(screen.queryByRole("dialog", { name: "Receipt preview lightbox" })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(openLightboxBtn)
  })
})
