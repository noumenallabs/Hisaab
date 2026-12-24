import {
  BedDouble,
  Car,
  Package,
  ShoppingBag,
  Ticket,
  Utensils,
  type LucideIcon,
} from "lucide-react"

export type ExpenseCategory =
  | "food"
  | "transport"
  | "accommodation"
  | "tickets"
  | "shopping"
  | "other"

export interface CategoryDefinition {
  id: ExpenseCategory
  label: string
  shortLabel: string
  hex: string
  swatchClass: string
  icon: LucideIcon
}

export const CATEGORY_REGISTRY: Record<ExpenseCategory, CategoryDefinition> = {
  accommodation: {
    id: "accommodation",
    label: "Stay & Lodging",
    shortLabel: "Stay",
    hex: "#4f46e5",
    swatchClass: "bg-indigo-600",
    icon: BedDouble,
  },
  food: {
    id: "food",
    label: "Food & Dining",
    shortLabel: "Food",
    hex: "#f97316",
    swatchClass: "bg-orange-500",
    icon: Utensils,
  },
  transport: {
    id: "transport",
    label: "Transport & Fuel",
    shortLabel: "Transport",
    hex: "#f59e0b",
    swatchClass: "bg-amber-500",
    icon: Car,
  },
  tickets: {
    id: "tickets",
    label: "Tickets & Activities",
    shortLabel: "Tickets",
    hex: "#9333ea",
    swatchClass: "bg-purple-600",
    icon: Ticket,
  },
  shopping: {
    id: "shopping",
    label: "Shopping",
    shortLabel: "Shopping",
    hex: "#ec4899",
    swatchClass: "bg-pink-500",
    icon: ShoppingBag,
  },
  other: {
    id: "other",
    label: "Other / Misc",
    shortLabel: "Other",
    hex: "#64748b",
    swatchClass: "bg-slate-500",
    icon: Package,
  },
}

export const CATEGORY_ORDER: ExpenseCategory[] = [
  "accommodation",
  "food",
  "transport",
  "tickets",
  "shopping",
  "other",
]

export const CATEGORY_LIST: CategoryDefinition[] = CATEGORY_ORDER.map(
  (id) => CATEGORY_REGISTRY[id],
)

export function getCategoryMeta(category?: string | null): CategoryDefinition {
  if (category && category in CATEGORY_REGISTRY) {
    return CATEGORY_REGISTRY[category as ExpenseCategory]
  }
  return CATEGORY_REGISTRY.other
}
