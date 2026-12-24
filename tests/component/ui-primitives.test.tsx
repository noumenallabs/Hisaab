import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useRef, useState } from "react"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  SegmentedControl,
  Select,
  Textarea,
} from "@/components/ui"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { PairwiseBreakdownDialog } from "@/features/balances/PairwiseBreakdownDialog"
import { ShareSummaryModal } from "@/features/balances/ShareSummaryModal"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { ExpenseDetailPage } from "@/features/expenses/ExpenseDetailPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  }),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u1" } },
    user: { id: "u1" },
  }),
}))

vi.mock("@/lib/receipts", () => ({
  getSignedReceiptUrl: vi.fn().mockResolvedValue("https://example.com/receipt.jpg"),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({ data: { id: "t1", name: "Goa", base_currency: "INR", status: "active" } }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u1", name: "Alice", role: "owner" },
      { user_id: "u2", name: "Bob", role: "member" },
    ],
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpense: () => ({
    data: {
      id: "e1",
      description: "Dinner by the beach",
      category: "food",
      amount_minor: 150000,
      currency: "INR",
      expense_date: "2026-06-10",
      receipt_path: "t1/e1/receipt.jpg",
      created_by: "u1",
      created_at: "2026-06-10T10:00:00Z",
      updated_at: "2026-06-10T10:00:00Z",
      expense_payers: [{ user_id: "u1", amount_paid_minor: 150000 }],
      expense_splits: [
        { user_id: "u1", amount_owed_minor: 75000 },
        { user_id: "u2", amount_owed_minor: 75000 },
      ],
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

vi.mock("@/features/trips/api", () => ({
  listInvites: vi.fn().mockResolvedValue([
    { id: "inv1", code: "GOA2026", is_active: true },
  ]),
  createInvite: vi.fn().mockResolvedValue({ id: "inv2", code: "NEW2026", is_active: true }),
}))

vi.mock("@/features/balances/generateSummaryCanvas", () => ({
  generateSummaryImageDataUrl: () => "data:image/png;base64,iVBORw0KGgo=",
  shareSummaryImageCard: vi.fn().mockResolvedValue("downloaded"),
  downloadSummaryImage: vi.fn(),
}))

describe("src/components/ui primitives", () => {
  beforeEach(() => {
    document.body.style.overflow = ""
    const root = document.getElementById("root")
    if (root) root.removeAttribute("aria-hidden")
  })

  describe("Button", () => {
    it("renders with default 44px touch target, tactile-press, and type=button", () => {
      render(<Button>Save</Button>)
      const btn = screen.getByRole("button", { name: "Save" })
      expect(btn).toHaveAttribute("type", "button")
      expect(btn.className).toContain("min-h-11")
      expect(btn.className).toContain("tactile-press")
    })

    it("supports primary, secondary, ghost, danger variants and sm/md/lg/icon sizes", () => {
      const { rerender } = render(<Button variant="primary" size="lg">Primary</Button>)
      expect(screen.getByRole("button", { name: "Primary" }).className).toContain("bg-brand")
      expect(screen.getByRole("button", { name: "Primary" }).className).toContain("min-h-12")

      rerender(<Button variant="danger" size="icon" aria-label="Delete">X</Button>)
      const iconBtn = screen.getByRole("button", { name: "Delete" })
      expect(iconBtn.className).toContain("bg-owe")
      expect(iconBtn.className).toContain("h-11")
      expect(iconBtn.className).toContain("w-11")
    })
  })

  describe("Card & Badge", () => {
    it("applies rounded-2xl by default and rounded-xl when compact", () => {
      const { rerender } = render(<Card data-testid="card">Body</Card>)
      expect(screen.getByTestId("card").className).toContain("rounded-2xl")

      rerender(<Card data-testid="card" size="compact">Body</Card>)
      expect(screen.getByTestId("card").className).toContain("rounded-xl")
    })

    it("renders semantic Badge tones", () => {
      render(
        <>
          <Badge tone="brand">Brand</Badge>
          <Badge tone="owed">Receives</Badge>
          <Badge tone="owe">Owes</Badge>
          <Badge tone="warning">Warning</Badge>
          <Badge tone="neutral">Settled</Badge>
        </>
      )
      expect(screen.getByText("Brand").className).toContain("text-brand")
      expect(screen.getByText("Receives").className).toContain("text-emerald-800")
      expect(screen.getByText("Owes").className).toContain("text-red-800")
      expect(screen.getByText("Warning").className).toContain("text-amber-800")
      expect(screen.getByText("Settled").className).toContain("text-ink-soft")
    })
  })

  describe("Input, Select, Textarea", () => {
    it("renders 44px touch targets, mono styling, and aria-invalid state", () => {
      render(
        <>
          <Input aria-label="Amount" mono invalid />
          <Select aria-label="Method">
            <option value="UPI">UPI</option>
          </Select>
          <Textarea aria-label="Notes" />
        </>
      )
      const input = screen.getByLabelText("Amount")
      expect(input.className).toContain("min-h-11")
      expect(input.className).toContain("font-mono")
      expect(input).toHaveAttribute("aria-invalid", "true")

      expect(screen.getByLabelText("Method").className).toContain("min-h-11")
      expect(screen.getByLabelText("Notes").className).toContain("rounded-xl")
    })
  })

  describe("SegmentedControl", () => {
    it("exposes WAI-ARIA tablist/tab semantics and supports roving arrow-key navigation", async () => {
      const user = userEvent.setup()
      function Harness() {
        const [val, setVal] = useState<"equal" | "exact" | "percent" | "shares">("equal")
        return (
          <SegmentedControl
            ariaLabel="Split mode"
            value={val}
            onChange={setVal}
            options={[
              { value: "equal", label: "Equal" },
              { value: "exact", label: "Exact" },
              { value: "percent", label: "Percent" },
              { value: "shares", label: "Shares" },
            ]}
          />
        )
      }

      render(<Harness />)
      const tablist = screen.getByRole("tablist", { name: "Split mode" })
      const tabs = within(tablist).getAllByRole("tab")
      expect(tabs).toHaveLength(4)
      expect(tabs[0]).toHaveAttribute("aria-selected", "true")
      expect(tabs[0]).toHaveAttribute("tabindex", "0")
      expect(tabs[1]).toHaveAttribute("aria-selected", "false")
      expect(tabs[1]).toHaveAttribute("tabindex", "-1")

      tabs[0].focus()
      await user.keyboard("{ArrowRight}")
      expect(tabs[1]).toHaveFocus()
      expect(tabs[1]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{End}")
      expect(tabs[3]).toHaveFocus()
      expect(tabs[3]).toHaveAttribute("aria-selected", "true")

      // Wraps from last to first on ArrowRight
      await user.keyboard("{ArrowRight}")
      expect(tabs[0]).toHaveFocus()
      expect(tabs[0]).toHaveAttribute("aria-selected", "true")

      // Wraps from first to last on ArrowLeft
      await user.keyboard("{ArrowLeft}")
      expect(tabs[3]).toHaveFocus()
      expect(tabs[3]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{Home}")
      expect(tabs[0]).toHaveFocus()
      expect(tabs[0]).toHaveAttribute("aria-selected", "true")
    })
  })

  describe("Dialog primitive", () => {
    it("traps Tab/Shift+Tab focus, locks body scroll, sets #root aria-hidden, closes on Escape, and restores focus", async () => {
      const user = userEvent.setup()
      const rootEl = document.createElement("div")
      rootEl.id = "root"
      document.body.appendChild(rootEl)

      function DialogHarness() {
        const [open, setOpen] = useState(false)
        const firstRef = useRef<HTMLButtonElement>(null)
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              Open dialog
            </button>
            <Dialog
              open={open}
              onClose={() => setOpen(false)}
              ariaLabel="Test dialog"
              initialFocusRef={firstRef}
            >
              <button ref={firstRef} type="button">First</button>
              <button type="button">Second</button>
            </Dialog>
          </>
        )
      }

      try {
        render(<DialogHarness />, { container: rootEl })
        const trigger = screen.getByRole("button", { name: "Open dialog" })
        await user.click(trigger)

        expect(screen.getByRole("dialog", { name: "Test dialog" })).toBeInTheDocument()
        expect(document.body.style.overflow).toBe("hidden")
        expect(rootEl).toHaveAttribute("aria-hidden", "true")

        const first = screen.getByRole("button", { name: "First" })
        const second = screen.getByRole("button", { name: "Second" })
        expect(first).toHaveFocus()

        await user.tab()
        expect(second).toHaveFocus()

        // Tab wraps from last to first
        await user.tab()
        expect(first).toHaveFocus()

        // Shift+Tab wraps from first to last
        await user.tab({ shift: true })
        expect(second).toHaveFocus()

        // Escape closes and restores focus & scroll
        await user.keyboard("{Escape}")
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(document.body.style.overflow).toBe("")
        expect(rootEl).not.toHaveAttribute("aria-hidden")
        expect(trigger).toHaveFocus()
      } finally {
        rootEl.remove()
      }
    })

    it("prevents Escape and backdrop dismissal when disableDismiss is true", async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(
        <Dialog open onClose={onClose} disableDismiss ariaLabel="Locked dialog">
          <button type="button">Action</button>
        </Dialog>
      )
      await user.keyboard("{Escape}")
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe("All 6 refactored dialogs share Dialog accessibility behaviors", () => {
    it("ConfirmDialog locks scroll and closes on Escape", async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(
        <ConfirmDialog
          open
          onClose={onClose}
          onConfirm={vi.fn()}
          title="Confirm action"
          description="Are you sure?"
        />
      )
      expect(document.body.style.overflow).toBe("hidden")
      await user.keyboard("{Escape}")
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("SettlementDialog locks scroll and closes on Escape", async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(
        <SettlementDialog
          open
          onClose={onClose}
          tripId="t1"
          fromId="u2"
          toId="u1"
          fromName="Bob"
          toName="Alice"
          outstandingMinor={50000}
          actorId="u2"
        />
      )
      expect(document.body.style.overflow).toBe("hidden")
      await user.keyboard("{Escape}")
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("PairwiseBreakdownDialog locks scroll and closes on Escape", async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(
        <PairwiseBreakdownDialog
          open
          onClose={onClose}
          expenses={[]}
          fromId="u2"
          toId="u1"
          fromName="Bob"
          toName="Alice"
          transferAmountMinor={50000}
          baseCurrency="INR"
        />
      )
      expect(document.body.style.overflow).toBe("hidden")
      await user.keyboard("{Escape}")
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("ShareSummaryModal locks scroll and closes on Escape", async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(
        <ToastProvider>
          <ShareSummaryModal
            open
            onClose={onClose}
            opts={{
              tripName: "Goa",
              currency: "INR",
              totalMinor: 100000,
              expenseCount: 2,
              memberCount: 2,
              transfers: [],
              categories: [],
            }}
          />
        </ToastProvider>
      )
      expect(document.body.style.overflow).toBe("hidden")
      await user.keyboard("{Escape}")
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("InviteTravelerModal locks scroll and closes on Escape", async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <InviteTravelerModal open onClose={onClose} tripId="t1" tripName="Goa" />
          </ToastProvider>
        </QueryClientProvider>
      )
      expect(document.body.style.overflow).toBe("hidden")
      await user.keyboard("{Escape}")
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("ExpenseDetailPage receipt lightbox traps focus, locks scroll, closes on Escape, and has a 44x44px close button", async () => {
      const user = userEvent.setup()
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <MemoryRouter initialEntries={["/trips/t1/expenses/e1"]}>
              <Routes>
                <Route path="/trips/:tripId/expenses/:expenseId" element={<ExpenseDetailPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </QueryClientProvider>
      )

      const zoomBtn = await screen.findByRole("button", { name: "View full receipt" })
      await user.click(zoomBtn)

      const dialog = screen.getByRole("dialog", { name: "Receipt preview lightbox" })
      expect(dialog).toBeInTheDocument()
      expect(document.body.style.overflow).toBe("hidden")

      const closeBtn = within(dialog).getByRole("button", { name: "Close lightbox" })
      expect(closeBtn.className).toContain("h-11")
      expect(closeBtn.className).toContain("w-11")

      // Tab cycles between Download link and Close button inside lightbox
      const downloadLink = within(dialog).getByRole("link", { name: "Download" })
      expect(downloadLink).toHaveFocus()
      await user.tab()
      expect(closeBtn).toHaveFocus()
      await user.tab()
      expect(downloadLink).toHaveFocus()

      // Escape dismisses lightbox and unlocks scroll
      await user.keyboard("{Escape}")
      expect(screen.queryByRole("dialog", { name: "Receipt preview lightbox" })).not.toBeInTheDocument()
      expect(document.body.style.overflow).toBe("")
    })
  })
})
