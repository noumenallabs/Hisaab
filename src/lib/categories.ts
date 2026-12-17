export type Category =
  | "food"
  | "transport"
  | "accommodation"
  | "tickets"
  | "shopping"
  | "other"

export type ExpenseCategory = Category

export interface CategoryDefinition {
  id: Category
  label: string
  shortLabel: string
  emoji: string
  /** CSS custom property name for the category hue (e.g. --cat-food) */
  tokenName: string
  /** CSS var() reference for SVG strokes and inline styles */
  colorVar: string
  /** CSS var() reference for soft tinted badge background */
  softVar: string
  /** CSS var() reference for WCAG AA foreground text/icon on soft tint */
  fgVar: string
  /** Semantic Tailwind background utility class (e.g. bg-cat-food) */
  bgClass: string
  /** Semantic Tailwind tinted badge classes (e.g. bg-cat-food-soft text-cat-food-fg) */
  badgeClass: string
  /** Fallback perceptual OKLCH string for non-DOM canvas rendering */
  fallbackOklch: string
}

export const CATEGORY_IDS: readonly Category[] = [
  "accommodation",
  "food",
  "transport",
  "tickets",
  "shopping",
  "other",
] as const

export const CATEGORY_REGISTRY: Record<Category, CategoryDefinition> = {
  accommodation: {
    id: "accommodation",
    label: "Stay & Lodging",
    shortLabel: "Stay",
    emoji: "🏨",
    tokenName: "--cat-accommodation",
    colorVar: "var(--cat-accommodation)",
    softVar: "var(--cat-accommodation-soft)",
    fgVar: "var(--cat-accommodation-fg)",
    bgClass: "bg-cat-accommodation",
    badgeClass: "bg-cat-accommodation-soft text-cat-accommodation-fg",
    fallbackOklch: "oklch(0.72 0.19 293)",
  },
  food: {
    id: "food",
    label: "Food & Dining",
    shortLabel: "Food",
    emoji: "🍕",
    tokenName: "--cat-food",
    colorVar: "var(--cat-food)",
    softVar: "var(--cat-food-soft)",
    fgVar: "var(--cat-food-fg)",
    bgClass: "bg-cat-food",
    badgeClass: "bg-cat-food-soft text-cat-food-fg",
    fallbackOklch: "oklch(0.75 0.17 50)",
  },
  transport: {
    id: "transport",
    label: "Transport & Fuel",
    shortLabel: "Transport",
    emoji: "🚕",
    tokenName: "--cat-transport",
    colorVar: "var(--cat-transport)",
    softVar: "var(--cat-transport-soft)",
    fgVar: "var(--cat-transport-fg)",
    bgClass: "bg-cat-transport",
    badgeClass: "bg-cat-transport-soft text-cat-transport-fg",
    fallbackOklch: "oklch(0.74 0.14 233)",
  },
  tickets: {
    id: "tickets",
    label: "Tickets & Activities",
    shortLabel: "Tickets",
    emoji: "🎟️",
    tokenName: "--cat-tickets",
    colorVar: "var(--cat-tickets)",
    softVar: "var(--cat-tickets-soft)",
    fgVar: "var(--cat-tickets-fg)",
    bgClass: "bg-cat-tickets",
    badgeClass: "bg-cat-tickets-soft text-cat-tickets-fg",
    fallbackOklch: "oklch(0.74 0.20 322)",
  },
  shopping: {
    id: "shopping",
    label: "Shopping",
    shortLabel: "Shopping",
    emoji: "🛍️",
    tokenName: "--cat-shopping",
    colorVar: "var(--cat-shopping)",
    softVar: "var(--cat-shopping-soft)",
    fgVar: "var(--cat-shopping-fg)",
    bgClass: "bg-cat-shopping",
    badgeClass: "bg-cat-shopping-soft text-cat-shopping-fg",
    fallbackOklch: "oklch(0.78 0.16 78)",
  },
  other: {
    id: "other",
    label: "Other / Misc",
    shortLabel: "Other",
    emoji: "📦",
    tokenName: "--cat-other",
    colorVar: "var(--cat-other)",
    softVar: "var(--cat-other-soft)",
    fgVar: "var(--cat-other-fg)",
    bgClass: "bg-cat-other",
    badgeClass: "bg-cat-other-soft text-cat-other-fg",
    fallbackOklch: "oklch(0.70 0.03 257)",
  },
}

export const CATEGORY_LIST: readonly CategoryDefinition[] = [
  CATEGORY_REGISTRY.food,
  CATEGORY_REGISTRY.transport,
  CATEGORY_REGISTRY.accommodation,
  CATEGORY_REGISTRY.tickets,
  CATEGORY_REGISTRY.shopping,
  CATEGORY_REGISTRY.other,
]

export function isCategory(value: string | null | undefined): value is Category {
  return !!value && Object.prototype.hasOwnProperty.call(CATEGORY_REGISTRY, value)
}

export function getCategoryMeta(category: string | null | undefined): CategoryDefinition {
  if (isCategory(category)) {
    return CATEGORY_REGISTRY[category]
  }
  return CATEGORY_REGISTRY.other
}

/**
 * Resolves a category's computed CSS custom property color for Canvas 2D rendering,
 * falling back to its OKLCH token value when styles are unavailable (e.g. jsdom).
 */
export function resolveCategoryColor(category: string | null | undefined): string {
  const def = getCategoryMeta(category)
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const computed = getComputedStyle(document.documentElement)
      .getPropertyValue(def.tokenName)
      .trim()
    if (computed) return computed
  }
  return def.fallbackOklch
}
