// Production-safe metadata only per §3.5. Demo fixtures live in tests/fixtures/demo.ts (test-only).
// This file retains Category type + categoryMeta (UI display) and shared domain types.
// Do not add demo members/expenses/settlements/audit fixtures here.

import { CATEGORY_REGISTRY, type ExpenseCategory } from "@/lib/categories"

export type Category = ExpenseCategory

export type Member = {
  id: string; name: string; avatar: string; role: "owner" | "member"
}

export type Expense = {
  id: string; description: string; amount: number; category: Category
  date: string // ISO
  notes?: string; hasReceipt?: boolean; payers: { userId: string; amount: number }[]
  splits: { userId: string; amount: number }[]
  createdBy: string; deleted?: boolean
}

export type Settlement = {
  id: string; fromId: string; toId: string; amount: number; date: string; method: string; reference?: string; note?: string
}

export type AuditEntry = {
  id: string; actorId: string; action: string; entity: "expense" | "settlement" | "member" | "trip"
  summary: string; changes?: { field: string; from: string; to: string }[]
  at: string // ISO datetime
}

export type Transfer = { fromId: string; toId: string; amount: number }

export const categoryMeta: Record<Category, {
  label: string; badgeClass: string; color: string; bg: string
}> = {
  food: { label: CATEGORY_REGISTRY.food.shortLabel, badgeClass: CATEGORY_REGISTRY.food.badgeClass, color: "var(--color-cat-food-fg)", bg: "var(--color-cat-food-bg)" },
  transport: { label: CATEGORY_REGISTRY.transport.shortLabel, badgeClass: CATEGORY_REGISTRY.transport.badgeClass, color: "var(--color-cat-transport-fg)", bg: "var(--color-cat-transport-bg)" },
  accommodation: { label: CATEGORY_REGISTRY.accommodation.shortLabel, badgeClass: CATEGORY_REGISTRY.accommodation.badgeClass, color: "var(--color-cat-accommodation-fg)", bg: "var(--color-cat-accommodation-bg)" },
  tickets: { label: CATEGORY_REGISTRY.tickets.shortLabel, badgeClass: CATEGORY_REGISTRY.tickets.badgeClass, color: "var(--color-cat-tickets-fg)", bg: "var(--color-cat-tickets-bg)" },
  shopping: { label: CATEGORY_REGISTRY.shopping.shortLabel, badgeClass: CATEGORY_REGISTRY.shopping.badgeClass, color: "var(--color-cat-shopping-fg)", bg: "var(--color-cat-shopping-bg)" },
  other: { label: CATEGORY_REGISTRY.other.shortLabel, badgeClass: CATEGORY_REGISTRY.other.badgeClass, color: "var(--color-cat-other-fg)", bg: "var(--color-cat-other-bg)" },
}
