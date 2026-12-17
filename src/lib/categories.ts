export type ExpenseCategory =
  | "food"
  | "transport"
  | "accommodation"
  | "tickets"
  | "shopping"
  | "other"

export interface CategoryMeta {
  id: ExpenseCategory
  label: string
  shortLabel: string
  emoji: string
  badgeClass: string
  barClass: string
  chartColor: string
}

export const CATEGORY_REGISTRY: Record<ExpenseCategory, CategoryMeta> = {
  food: {
    id: "food",
    label: "Food & Dining",
    shortLabel: "Food",
    emoji: "🍕",
    badgeClass: "bg-cat-food-bg text-cat-food-fg",
    barClass: "bg-cat-food-bar",
    chartColor: "var(--color-cat-food-bar)",
  },
  transport: {
    id: "transport",
    label: "Transport & Fuel",
    shortLabel: "Transport",
    emoji: "🚕",
    badgeClass: "bg-cat-transport-bg text-cat-transport-fg",
    barClass: "bg-cat-transport-bar",
    chartColor: "var(--color-cat-transport-bar)",
  },
  accommodation: {
    id: "accommodation",
    label: "Stay & Lodging",
    shortLabel: "Stay",
    emoji: "🏨",
    badgeClass: "bg-cat-accommodation-bg text-cat-accommodation-fg",
    barClass: "bg-cat-accommodation-bar",
    chartColor: "var(--color-cat-accommodation-bar)",
  },
  tickets: {
    id: "tickets",
    label: "Tickets & Activities",
    shortLabel: "Tickets",
    emoji: "🎟️",
    badgeClass: "bg-cat-tickets-bg text-cat-tickets-fg",
    barClass: "bg-cat-tickets-bar",
    chartColor: "var(--color-cat-tickets-bar)",
  },
  shopping: {
    id: "shopping",
    label: "Shopping",
    shortLabel: "Shopping",
    emoji: "🛍️",
    badgeClass: "bg-cat-shopping-bg text-cat-shopping-fg",
    barClass: "bg-cat-shopping-bar",
    chartColor: "var(--color-cat-shopping-bar)",
  },
  other: {
    id: "other",
    label: "Other / Misc",
    shortLabel: "Other",
    emoji: "📦",
    badgeClass: "bg-cat-other-bg text-cat-other-fg",
    barClass: "bg-cat-other-bar",
    chartColor: "var(--color-cat-other-bar)",
  },
}

export const CATEGORY_LIST: CategoryMeta[] = [
  CATEGORY_REGISTRY.food,
  CATEGORY_REGISTRY.transport,
  CATEGORY_REGISTRY.accommodation,
  CATEGORY_REGISTRY.tickets,
  CATEGORY_REGISTRY.shopping,
  CATEGORY_REGISTRY.other,
]

export function getCategoryMeta(category?: string | null): CategoryMeta {
  if (category && category in CATEGORY_REGISTRY) {
    return CATEGORY_REGISTRY[category as ExpenseCategory]
  }
  return CATEGORY_REGISTRY.other
}
