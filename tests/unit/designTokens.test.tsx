import { describe, it, expect, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { ThemeProvider, useTheme, THEME_CANVAS_COLORS } from "@/lib/theme"
import { CATEGORY_LIST, CATEGORY_REGISTRY, getCategoryMeta } from "@/lib/categories"
import { categoryMeta } from "@/data"
import { CATEGORY_META } from "@/features/balances/categoryMath"
import { ExpenseRow } from "@/components/finance/ExpenseRow"

function ThemeHarness() {
  const { resolvedTheme, toggleTheme } = useTheme()
  return (
    <div>
      <span data-testid="resolved">{resolvedTheme}</span>
      <button type="button" onClick={toggleTheme}>
        Toggle theme
      </button>
    </div>
  )
}

describe("ThemeProvider theme-color synchronization", () => {
  let metaEl: HTMLMetaElement

  beforeEach(() => {
    localStorage.clear()
    metaEl = document.createElement("meta")
    metaEl.setAttribute("name", "theme-color")
    metaEl.setAttribute("content", "#1c2430")
    document.head.appendChild(metaEl)
  })

  afterEach(() => {
    metaEl.remove()
    document.documentElement.classList.remove("dark", "light")
  })

  it("sets meta[name=theme-color] to light canvas on mount and updates on toggle", () => {
    localStorage.setItem("hissaab-theme", "light")
    render(
      <ThemeProvider>
        <ThemeHarness />
      </ThemeProvider>
    )

    expect(screen.getByTestId("resolved")).toHaveTextContent("light")
    expect(metaEl.getAttribute("content")).toBe(THEME_CANVAS_COLORS.light)
    expect(metaEl.getAttribute("content")).toBe("#f2f2f7")

    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }))
    expect(screen.getByTestId("resolved")).toHaveTextContent("dark")
    expect(metaEl.getAttribute("content")).toBe(THEME_CANVAS_COLORS.dark)
    expect(metaEl.getAttribute("content")).toBe("#000000")
  })
})

describe("Unified category registry", () => {
  it("exposes all 6 categories consistently across CATEGORY_LIST, categoryMeta, and CATEGORY_META", () => {
    expect(CATEGORY_LIST).toHaveLength(6)
    for (const cat of CATEGORY_LIST) {
      expect(CATEGORY_REGISTRY[cat.id]).toEqual(cat)
      expect(categoryMeta[cat.id].label).toBe(cat.shortLabel)
      expect(categoryMeta[cat.id].badgeClass).toBe(cat.badgeClass)
      expect(CATEGORY_META[cat.id].label).toBe(cat.label)
      expect(CATEGORY_META[cat.id].emoji).toBe(cat.emoji)
      expect(CATEGORY_META[cat.id].color).toBe(cat.barClass)
    }
    expect(getCategoryMeta("unknown")).toEqual(CATEGORY_REGISTRY.other)
  })

  it("renders ExpenseRow category badge with tokenized CSS classes and no inline color styles", () => {
    render(
      <MemoryRouter>
        <ExpenseRow
          tripId="t1"
          expense={{
            id: "e1",
            description: "Pastel de nata",
            category: "food",
            amount_minor: 450,
            currency: "EUR",
            expense_date: "2026-08-20",
          }}
        />
      </MemoryRouter>
    )

    const badge = screen.getByText("Food")
    expect(badge.className).toContain("bg-cat-food-bg")
    expect(badge.className).toContain("text-cat-food-fg")
    expect(badge.getAttribute("style")).toBeNull()
  })
})
