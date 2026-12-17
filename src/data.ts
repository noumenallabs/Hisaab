// Production-safe metadata only per §3.5. Demo fixtures live in tests/fixtures/demo.ts (test-only).
// This file retains Category type + categoryMeta (UI display) and shared domain types.
// Do not add demo members/expenses/settlements/audit fixtures here.

import { CATEGORY_REGISTRY, type Category } from "@/lib/categories"

export type { Category }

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
  label: string; color: string; bg: string
}> = {
  food: { label: CATEGORY_REGISTRY.food.shortLabel, color: CATEGORY_REGISTRY.food.fgVar, bg: CATEGORY_REGISTRY.food.softVar },
  transport: { label: CATEGORY_REGISTRY.transport.shortLabel, color: CATEGORY_REGISTRY.transport.fgVar, bg: CATEGORY_REGISTRY.transport.softVar },
  accommodation: { label: CATEGORY_REGISTRY.accommodation.shortLabel, color: CATEGORY_REGISTRY.accommodation.fgVar, bg: CATEGORY_REGISTRY.accommodation.softVar },
  tickets: { label: CATEGORY_REGISTRY.tickets.shortLabel, color: CATEGORY_REGISTRY.tickets.fgVar, bg: CATEGORY_REGISTRY.tickets.softVar },
  shopping: { label: CATEGORY_REGISTRY.shopping.shortLabel, color: CATEGORY_REGISTRY.shopping.fgVar, bg: CATEGORY_REGISTRY.shopping.softVar },
  other: { label: CATEGORY_REGISTRY.other.shortLabel, color: CATEGORY_REGISTRY.other.fgVar, bg: CATEGORY_REGISTRY.other.softVar },
}
