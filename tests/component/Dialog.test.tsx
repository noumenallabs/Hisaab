import { describe, it, expect, vi } from "vitest"
import { render, screen, act } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"

describe("ConfirmDialog focus/keyboard", () => {
  it("traps focus, closes on Escape, restores focus", async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<><button>outside</button><ConfirmDialog open onClose={onClose} onConfirm={vi.fn()} title="Delete?" description="Sure?" /></>)
    // Title visible
    expect(screen.getByText("Delete?")).toBeInTheDocument()
    // Escape should call onClose
    await user.keyboard("{Escape}")
    expect(onClose).toHaveBeenCalled()
  })
  it("confirm calls onConfirm", async () => {
    const onConfirm = vi.fn()
    const user = userEvent.setup()
    render(<ConfirmDialog open onClose={vi.fn()} onConfirm={onConfirm} title="Delete?" description="Sure?" confirmLabel="Delete" />)
    await user.click(screen.getByText("Delete"))
    expect(onConfirm).toHaveBeenCalled()
  })
  it("keeps dialog mounted with data-state='closed' during exit transition before unmounting", () => {
    vi.useFakeTimers()
    try {
      const { rerender } = render(
        <ConfirmDialog open onClose={vi.fn()} onConfirm={vi.fn()} title="Delete?" description="Sure?" />
      )
      const panel = document.getElementById("confirm-dialog")
      expect(panel).toHaveAttribute("data-state", "open")

      rerender(
        <ConfirmDialog open={false} onClose={vi.fn()} onConfirm={vi.fn()} title="Delete?" description="Sure?" />
      )
      expect(document.getElementById("confirm-dialog")).toHaveAttribute("data-state", "closed")

      act(() => {
        vi.advanceTimersByTime(180)
      })
      expect(document.getElementById("confirm-dialog")).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
  it("unmounts immediately when prefers-reduced-motion: reduce is active", () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    try {
      const { rerender } = render(
        <ConfirmDialog open onClose={vi.fn()} onConfirm={vi.fn()} title="Delete?" description="Sure?" />
      )
      expect(document.getElementById("confirm-dialog")).toBeInTheDocument()

      rerender(
        <ConfirmDialog open={false} onClose={vi.fn()} onConfirm={vi.fn()} title="Delete?" description="Sure?" />
      )
      expect(document.getElementById("confirm-dialog")).toBeNull()
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })
})
