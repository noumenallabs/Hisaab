import { describe, it, expect } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { Donut, DailyBars } from "@/charts"
import { CATEGORY_REGISTRY, CATEGORY_ORDER, getCategoryMeta } from "@/lib/categories"
import { CATEGORY_META, computeCategoryBreakdown } from "@/features/balances/categoryMath"
import { CategoryIcon } from "@/components/CategoryIcon"
import { CategoryBreakdown } from "@/features/balances/CategoryBreakdown"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}]/u

describe("DailyBars chart alignment, edge clamping, tokens, and icons", () => {
  it("anchors the dashed average line to the exact 72px bar track at bottom: 92% when avgHeightPct is 92%", () => {
    const { container } = render(
      <DailyBars
        days={[
          { label: "D1", amountMinor: 9200, date: "2026-08-20" },
          { label: "D2", amountMinor: 10000, date: "2026-08-21" },
          { label: "D3", amountMinor: 9200, date: "2026-08-22" },
        ]}
        avgMinor={9200}
        currency="INR"
      />,
    )

    const avgLine = screen.getByTestId("daily-bars-avg-line")
    expect(avgLine.style.bottom).toBe("92%")
    expect(avgLine.parentElement?.style.height).toBe("72px")

    const bar0 = screen.getByTestId("daily-bar-fill-0")
    expect(bar0.style.height).toBe("92%")
    expect(bar0.parentElement?.style.height).toBe("72px")

    // Semantic surface tokens instead of bg-slate-200 dark:bg-slate-700
    expect(bar0.className).toContain("bg-hair-opaque")
    expect(container.innerHTML).not.toContain("bg-slate-200")
    expect(container.innerHTML).not.toContain("dark:bg-slate-700")
  })

  it("clamps edge tooltips on first and last bars while centering middle bars", () => {
    render(
      <DailyBars
        days={[
          { label: "May 1", amountMinor: 3000, date: "2026-05-01" },
          { label: "May 2", amountMinor: 9000, date: "2026-05-02" },
          { label: "May 3", amountMinor: 4000, date: "2026-05-03" },
        ]}
        currency="INR"
      />,
    )

    const buttons = screen.getAllByRole("button")
    expect(buttons).toHaveLength(3)

    // First bar clamps left
    fireEvent.mouseEnter(buttons[0])
    const firstTip = screen.getByTestId("daily-bars-tooltip")
    expect(firstTip.className).toContain("left-0")
    expect(firstTip.className).not.toContain("-translate-x-1/2")
    fireEvent.mouseLeave(buttons[0])

    // Middle bar centers
    fireEvent.mouseEnter(buttons[1])
    const midTip = screen.getByTestId("daily-bars-tooltip")
    expect(midTip.className).toContain("left-1/2")
    expect(midTip.className).toContain("-translate-x-1/2")
    fireEvent.mouseLeave(buttons[1])

    // Last bar clamps right
    fireEvent.mouseEnter(buttons[2])
    const lastTip = screen.getByTestId("daily-bars-tooltip")
    expect(lastTip.className).toContain("right-0")
    expect(lastTip.className).not.toContain("-translate-x-1/2")
    fireEvent.mouseLeave(buttons[2])
  })

  it("uses vector Lucide Crown for peak day and exposes keyboard focus ring", () => {
    const { container } = render(
      <DailyBars
        days={[
          { label: "D1", amountMinor: 2000, date: "2026-05-01" },
          { label: "D2", amountMinor: 8000, date: "2026-05-02" },
        ]}
        currency="INR"
      />,
    )

    const peakMarker = screen.getByTestId("daily-bars-peak-marker")
    expect(peakMarker.querySelector("svg")).toBeInTheDocument()
    expect(container.textContent).not.toMatch(EMOJI_RE)

    const firstBtn = screen.getAllByRole("button")[0]
    expect(firstBtn.className).toContain("focus-visible:outline-2")
    expect(firstBtn.className).toContain("focus-visible:outline-brand")
  })
})

describe("Donut chart accessibility, wording, and 4-digit readout", () => {
  it("removes outline: none from focusable arcs, uses full category/categories copy, and renders 4-digit totals cleanly", () => {
    const { container } = render(
      <Donut
        data={[
          { label: "Accommodation", value: 1200000, color: CATEGORY_REGISTRY.accommodation.hex },
          { label: "Food & Drinks", value: 225000, color: CATEGORY_REGISTRY.food.hex },
        ]}
        currency="INR"
      />,
    )

    expect(screen.getByText("₹14,250.00")).toBeInTheDocument()
    expect(screen.getByText("2 categories")).toBeInTheDocument()
    expect(screen.queryByText(/cats/i)).not.toBeInTheDocument()

    const focusableArcs = container.querySelectorAll('circle[tabindex="0"]')
    expect(focusableArcs.length).toBe(2)
    focusableArcs.forEach((arc) => {
      const styleAttr = arc.getAttribute("style") ?? ""
      expect(styleAttr).not.toContain("outline: none")
      expect(arc.getAttribute("class") ?? "").toContain("focus-visible:outline-brand")
    })
  })
})

describe("Canonical category registry and CategoryBreakdown", () => {
  it("keeps CATEGORY_META synchronized with CATEGORY_REGISTRY hex colors and zero emojis", () => {
    for (const id of CATEGORY_ORDER) {
      const reg = getCategoryMeta(id)
      const mathMeta = CATEGORY_META[id]
      expect(mathMeta.hex).toBe(reg.hex)
      expect(mathMeta.label).toBe(reg.label)
      expect(mathMeta.barColor).toBe(reg.barClass)
      expect(reg.label).not.toMatch(EMOJI_RE)
      expect(reg.shortLabel).not.toMatch(EMOJI_RE)
    }
  })

  it("renders CategoryIcon at strict 14/16/20px sizes without raw emojis", () => {
    const { container } = render(
      <div>
        <CategoryIcon category="food" size={14} />
        <CategoryIcon category="accommodation" size={16} />
        <CategoryIcon category="transport" size={20} />
      </div>,
    )
    const svgs = container.querySelectorAll("svg")
    expect(svgs).toHaveLength(3)
    expect(svgs[0].getAttribute("width")).toBe("14")
    expect(svgs[1].getAttribute("width")).toBe("16")
    expect(svgs[2].getAttribute("width")).toBe("20")
    expect(container.textContent).not.toMatch(EMOJI_RE)
  })

  it("renders CategoryBreakdown with canonical color swatches and zero raw emojis", () => {
    const expenses = [
      {
        id: "e1",
        amount_minor: 1200000,
        category: "accommodation",
        expense_splits: [{ user_id: "u1", amount_owed_minor: 600000 }],
      },
      {
        id: "e2",
        amount_minor: 225000,
        category: "food",
        expense_splits: [{ user_id: "u1", amount_owed_minor: 112500 }],
      },
    ]

    const { container } = render(
      <CategoryBreakdown
        expenses={expenses}
        members={[{ user_id: "u1", name: "Maya" }]}
        baseCurrency="INR"
      />,
    )

    expect(container.textContent).not.toMatch(EMOJI_RE)
    const breakdown = computeCategoryBreakdown(expenses, "group")
    expect(breakdown[0].hex).toBe(CATEGORY_REGISTRY.accommodation.hex)
    expect(breakdown[1].hex).toBe(CATEGORY_REGISTRY.food.hex)
  })
})
