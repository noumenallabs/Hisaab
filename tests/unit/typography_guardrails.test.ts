import { describe, it, expect } from "vitest"
import fs from "node:fs"
import path from "node:path"

const SRC_ROOT = path.resolve(process.cwd(), "src")

function collectTsxFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(full))
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      files.push(full)
    }
  }
  return files
}

describe("typography guardrails", () => {
  it("forbids raw visual JSX formatMinor calls outside CurrencyAmount.tsx", () => {
    const tsxFiles = collectTsxFiles(SRC_ROOT)
    const violations: string[] = []

    for (const file of tsxFiles) {
      const rel = path.relative(SRC_ROOT, file).replace(/\\/g, "/")
      if (rel === "components/finance/CurrencyAmount.tsx") continue

      const lines = fs.readFileSync(file, "utf8").split("\n")
      lines.forEach((line, idx) => {
        if (!line.includes("formatMinor(")) return
        // Allowed non-JSX string contexts: aria-label, title, setErr, or template strings in callbacks
        const trimmed = line.trim()
        const isAllowedNonVisual =
          trimmed.startsWith("aria-label=") ||
          trimmed.startsWith("title=") ||
          trimmed.includes("setErr(") ||
          trimmed.startsWith("//")
        if (!isAllowedNonVisual) {
          violations.push(`${rel}:${idx + 1}: ${trimmed}`)
        }
      })
    }

    expect(violations).toEqual([])
  })

  it("prevents duplicate <h1> tags in trip child route components", () => {
    const tripChildRoutes = [
      "features/trips/TripOverviewPage.tsx",
      "features/balances/BalancesPage.tsx",
      "features/expenses/ExpensesPage.tsx",
      "features/expenses/ExpenseFormPage.tsx",
      "features/expenses/ExpenseDetailPage.tsx",
      "features/activity/ActivityPage.tsx",
      "features/settings/TripSettingsPage.tsx",
    ]

    for (const rel of tripChildRoutes) {
      const content = fs.readFileSync(path.join(SRC_ROOT, rel), "utf8")
      expect(content, `${rel} must not render <h1>`).not.toMatch(/<h1[\s>]/)
    }

    const layoutContent = fs.readFileSync(path.join(SRC_ROOT, "layouts/TripLayout.tsx"), "utf8")
    const h1Matches = layoutContent.match(/<h1[\s>]/g) ?? []
    expect(h1Matches.length).toBe(1)
  })

  it("ensures SectionHeader is used for section headings across all 8 required screens", () => {
    const requiredSectionHeaderFiles = [
      "features/balances/BalancesPage.tsx",
      "features/balances/DailyBreakdown.tsx",
      "features/balances/CategoryBreakdown.tsx",
      "features/balances/SettlementHistory.tsx",
      "features/trips/TripOverviewPage.tsx",
      "features/activity/ActivityPage.tsx",
      "features/expenses/ExpenseDetailPage.tsx",
      "features/settings/TripSettingsPage.tsx",
    ]

    for (const rel of requiredSectionHeaderFiles) {
      const content = fs.readFileSync(path.join(SRC_ROOT, rel), "utf8")
      expect(content, `${rel} must import SectionHeader`).toContain("SectionHeader")
      expect(content, `${rel} must render <SectionHeader`).toMatch(/<SectionHeader[\s/>]/)
    }
  })
})
