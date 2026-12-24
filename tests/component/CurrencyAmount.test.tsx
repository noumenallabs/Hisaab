import { describe, it, expect } from "vitest"
import { render, screen } from "@testing-library/react"
import { CurrencyAmount } from "@/components/finance/CurrencyAmount"

describe("CurrencyAmount", () => {
  it("always includes tnum, tabular-nums, and font-mono classes", () => {
    const { container } = render(<CurrencyAmount minor={125050} currency="INR" />)
    const el = container.firstChild as HTMLElement
    expect(el.tagName).toBe("SPAN")
    expect(el).toHaveClass("tnum", "tabular-nums", "font-mono", "text-ink")
    expect(el.textContent).toContain("1,250.50")
  })

  it("supports all semantic tones including brand and inherit", () => {
    const cases = [
      { tone: "ink" as const, expected: "text-ink" },
      { tone: "owed" as const, expected: "text-owed" },
      { tone: "owe" as const, expected: "text-owe" },
      { tone: "faint" as const, expected: "text-ink-faint" },
      { tone: "brand" as const, expected: "text-brand" },
    ]
    for (const { tone, expected } of cases) {
      const { container, unmount } = render(<CurrencyAmount minor={500} tone={tone} />)
      expect(container.firstChild).toHaveClass("tnum", "tabular-nums", "font-mono", expected)
      unmount()
    }

    const { container } = render(
      <CurrencyAmount minor={500} tone="inherit" className="text-emerald-600 font-bold" />,
    )
    const el = container.firstChild as HTMLElement
    expect(el).toHaveClass("tnum", "tabular-nums", "font-mono", "text-emerald-600", "font-bold")
    expect(el).not.toHaveClass("text-ink")
  })

  it("formats explicit sign prefixes for sign='always' and strips signs for sign='never'", () => {
    const { rerender, container } = render(
      <CurrencyAmount minor={15000} currency="INR" sign="always" />,
    )
    expect(container.textContent).toMatch(/^\+.*150\.00$/)

    rerender(<CurrencyAmount minor={-15000} currency="INR" sign="always" />)
    expect(container.textContent).toMatch(/^-.*150\.00$/)

    rerender(<CurrencyAmount minor={0} currency="INR" sign="always" />)
    expect(container.textContent).not.toMatch(/^[+-]/)

    rerender(<CurrencyAmount minor={-25000} currency="INR" sign="never" />)
    expect(container.textContent).not.toContain("-")
    expect(container.textContent).toContain("250.00")
  })

  it("applies settled zero styling when settledZero is true and minor is 0", () => {
    const { rerender, container } = render(
      <CurrencyAmount minor={0} tone="owed" settledZero />,
    )
    expect(container.firstChild).toHaveClass("text-ink-soft")
    expect(container.firstChild).not.toHaveClass("text-owed")

    rerender(<CurrencyAmount minor={1000} tone="owed" settledZero />)
    expect(container.firstChild).toHaveClass("text-owed")
    expect(container.firstChild).not.toHaveClass("text-ink-soft")
  })

  it("renders prefix, suffix, and compound secondaryMinor in a single tabular span", () => {
    render(
      <CurrencyAmount
        prefix="Allocated "
        minor={1000}
        secondaryMinor={2000}
        separator=" / "
        currency="INR"
      />,
    )
    const el = screen.getByText(/Allocated .*10\.00 \/ .*20\.00/)
    expect(el).toHaveClass("tnum", "tabular-nums", "font-mono")
  })

  it("safely normalizes non-finite values to zero", () => {
    const { container } = render(<CurrencyAmount minor={Number.NaN} currency="USD" sign="always" />)
    expect(container.textContent).toContain("0.00")
    expect(container.textContent).not.toMatch(/^[+-]/)
  })
})
