import { describe, it, expect } from "vitest"
import { CATEGORY_IDS, CATEGORY_REGISTRY, getCategoryMeta } from "@/lib/categories"
import { categoryMeta } from "@/data"
import { CATEGORY_META } from "@/features/balances/categoryMath"

describe("Canonical Category Registry", () => {
  it("preserves all six database category identifiers", () => {
    expect([...CATEGORY_IDS].sort()).toEqual([
      "accommodation",
      "food",
      "other",
      "shopping",
      "tickets",
      "transport",
    ])
  })

  it("exposes identical semantic CSS tokens across data.ts, categoryMath.ts, and lib/categories.ts", () => {
    for (const id of CATEGORY_IDS) {
      const canonical = CATEGORY_REGISTRY[id]
      expect(canonical.colorVar).toBe(`var(--cat-${id})`)
      expect(canonical.bgClass).toBe(`bg-cat-${id}`)
      expect(canonical.badgeClass).toBe(`bg-cat-${id}-soft text-cat-${id}-fg`)

      // src/data.ts derives from the canonical registry
      expect(categoryMeta[id].label).toBe(canonical.shortLabel)
      expect(categoryMeta[id].color).toBe(canonical.fgVar)
      expect(categoryMeta[id].bg).toBe(canonical.softVar)

      // src/features/balances/categoryMath.ts derives from the canonical registry
      expect(CATEGORY_META[id].label).toBe(canonical.label)
      expect(CATEGORY_META[id].emoji).toBe(canonical.emoji)
      expect(CATEGORY_META[id].color).toBe(canonical.bgClass)
      expect(CATEGORY_META[id].colorVar).toBe(canonical.colorVar)
    }
  })

  it("falls back safely to 'other' for unknown category values", () => {
    expect(getCategoryMeta("unknown")).toEqual(CATEGORY_REGISTRY.other)
    expect(getCategoryMeta(undefined)).toEqual(CATEGORY_REGISTRY.other)
    expect(getCategoryMeta(null)).toEqual(CATEGORY_REGISTRY.other)
  })
})
