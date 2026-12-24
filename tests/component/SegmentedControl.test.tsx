import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, act } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { SegmentedControl } from "@/components/navigation/SegmentedControl"

const OPTIONS = [
  { value: "all", label: "All" },
  { value: "expenses", label: "Expenses" },
  { value: "settlements", label: "Settlements" },
  { value: "members", label: "Members" },
] as const

function ControlledSegmented({
  initial = "all",
  variant = "brand",
  layout = "auto",
}: {
  initial?: "all" | "expenses" | "settlements" | "members"
  variant?: "brand" | "surface"
  layout?: "auto" | "equal"
}) {
  const [value, setValue] = useState(initial)
  return (
    <SegmentedControl
      options={OPTIONS}
      value={value}
      onChange={setValue}
      ariaLabel="Activity filter"
      variant={variant}
      layout={layout}
    />
  )
}

describe("SegmentedControl", () => {
  const originalResizeObserver = globalThis.ResizeObserver

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver
  })

  it("renders ARIA tablist, tabs, aria-selected, and roving tabIndex", () => {
    render(<ControlledSegmented />)

    const tablist = screen.getByRole("tablist", { name: "Activity filter" })
    expect(tablist).toHaveAttribute("aria-orientation", "horizontal")

    const tabs = screen.getAllByRole("tab")
    expect(tabs).toHaveLength(4)
    expect(tabs[0]).toHaveAttribute("aria-selected", "true")
    expect(tabs[0]).toHaveAttribute("tabindex", "0")
    expect(tabs[1]).toHaveAttribute("aria-selected", "false")
    expect(tabs[1]).toHaveAttribute("tabindex", "-1")
    expect(tabs[2]).toHaveAttribute("aria-selected", "false")
    expect(tabs[2]).toHaveAttribute("tabindex", "-1")
    expect(tabs[3]).toHaveAttribute("aria-selected", "false")
    expect(tabs[3]).toHaveAttribute("tabindex", "-1")
  })

  it("supports ArrowRight, ArrowLeft, Home, and End keyboard navigation with wrapping", async () => {
    const user = userEvent.setup()
    render(<ControlledSegmented />)

    const tabs = screen.getAllByRole("tab")
    tabs[0].focus()
    expect(tabs[0]).toHaveFocus()

    await user.keyboard("{ArrowRight}")
    expect(tabs[1]).toHaveFocus()
    expect(tabs[1]).toHaveAttribute("aria-selected", "true")
    expect(tabs[0]).toHaveAttribute("aria-selected", "false")
    expect(tabs[1]).toHaveAttribute("tabindex", "0")
    expect(tabs[0]).toHaveAttribute("tabindex", "-1")

    await user.keyboard("{End}")
    expect(tabs[3]).toHaveFocus()
    expect(tabs[3]).toHaveAttribute("aria-selected", "true")

    // Wrap around from last to first
    await user.keyboard("{ArrowRight}")
    expect(tabs[0]).toHaveFocus()
    expect(tabs[0]).toHaveAttribute("aria-selected", "true")

    // Wrap around from first to last
    await user.keyboard("{ArrowLeft}")
    expect(tabs[3]).toHaveFocus()
    expect(tabs[3]).toHaveAttribute("aria-selected", "true")

    await user.keyboard("{Home}")
    expect(tabs[0]).toHaveFocus()
    expect(tabs[0]).toHaveAttribute("aria-selected", "true")
  })

  it("falls back cleanly to static active styling when ResizeObserver is unavailable", () => {
    // @ts-expect-error simulating environment without ResizeObserver
    delete globalThis.ResizeObserver

    render(<ControlledSegmented variant="brand" />)
    expect(screen.queryByTestId("segmented-control-pill")).not.toBeInTheDocument()

    const activeTab = screen.getByRole("tab", { name: "All" })
    expect(activeTab.className).toContain("bg-brand")
    expect(activeTab.className).toContain("text-white")
  })

  it("measures unequal tab widths via ResizeObserver and animates only transform and width", async () => {
    let resizeCallback: ResizeObserverCallback | null = null
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver

    const rectByLabel: Record<string, { left: number; width: number }> = {
      All: { left: 104, width: 48 },
      Expenses: { left: 152, width: 84 },
      Settlements: { left: 236, width: 104 },
      Members: { left: 340, width: 80 },
    }

    const originalGetBCR = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.getAttribute("role") === "tablist") {
        return {
          left: 100,
          right: 424,
          top: 0,
          bottom: 40,
          width: 324,
          height: 40,
          x: 100,
          y: 0,
          toJSON: () => {},
        }
      }
      const label = this.textContent ?? ""
      const dims = rectByLabel[label]
      if (dims) {
        return {
          left: dims.left,
          right: dims.left + dims.width,
          top: 4,
          bottom: 36,
          width: dims.width,
          height: 32,
          x: dims.left,
          y: 4,
          toJSON: () => {},
        }
      }
      return originalGetBCR.call(this)
    }

    try {
      const user = userEvent.setup()
      render(<ControlledSegmented variant="surface" />)

      const pill = screen.getByTestId("segmented-control-pill")
      expect(pill).toHaveStyle({ width: "48px", transform: "translateX(4px)" })
      expect(pill.className).not.toContain("transition-all")

      // Wait for rAF to enable transitions after initial paint
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20))
      })
      expect(pill.className).toContain("transition-[transform,width]")
      expect(pill.className).toContain("ease-spring")
      expect(pill.className).toContain("motion-reduce:transition-none")

      // Switch to Settlements (unequal width)
      await user.click(screen.getByRole("tab", { name: "Settlements" }))
      expect(pill).toHaveStyle({ width: "104px", transform: "translateX(136px)" })

      // Simulate ResizeObserver update (e.g., viewport resize)
      rectByLabel.Settlements = { left: 250, width: 120 }
      act(() => {
        resizeCallback?.([], {} as ResizeObserver)
      })
      expect(pill).toHaveStyle({ width: "120px", transform: "translateX(150px)" })
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBCR
    }
  })

  it("supports equal-column CSS Grid layout", () => {
    render(<ControlledSegmented layout="equal" />)
    const tablist = screen.getByRole("tablist", { name: "Activity filter" })
    expect(tablist.className).toContain("grid-flow-col")
    expect(tablist.className).toContain("auto-cols-fr")
  })
})
