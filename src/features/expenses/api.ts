import { getSupabase } from "@/lib/supabase"
import type { Json } from "@/types/database"
import type { SaveExpenseInput } from "./schemas"
import { demoExpenses } from "@/lib/demoExpenses"
import { demoTripId } from "@/lib/demo"

function client() {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Expenses are unavailable in demo mode.")
  return supabase
}

export async function saveExpense(input: SaveExpenseInput) {
  const { data, error } = await client().rpc("save_expense", { p_payload: input as unknown as Json })
  if (error) throw error
  return data
}
export async function softDeleteExpense(expenseId: string, requestId: string) {
  const { error } = await client().rpc("soft_delete_expense", { p_expense_id: expenseId, p_request_id: requestId })
  if (error) throw error
}
export async function restoreExpense(expenseId: string, requestId: string) {
  const { error } = await client().rpc("restore_expense", { p_expense_id: expenseId, p_request_id: requestId })
  if (error) throw error
}
export type ExpenseSortBy = "newest" | "oldest" | "amount" | "updated"

export interface ExpensePageCursor {
  expense_date: string
  created_at: string
  id: string
}

export interface ExpensePageFilters {
  includeDeleted?: boolean
  category?: string
  payerId?: string
  dateFrom?: string
  dateTo?: string
  search?: string
  sortBy?: ExpenseSortBy
}

export interface FetchExpensesPageOptions extends ExpensePageFilters {
  limit?: number
  cursor?: ExpensePageCursor
}

function filterAndSortDemoExpenses(items: any[], opts?: ExpensePageFilters) {
  const includeDeleted = opts?.includeDeleted ?? false
  const category = opts?.category && opts.category !== "all" ? opts.category : null
  const payerId = opts?.payerId && opts.payerId !== "all" ? opts.payerId : null
  const dateFrom = opts?.dateFrom || null
  const dateTo = opts?.dateTo || null
  const search = opts?.search?.trim().toLowerCase() || ""
  const sortBy = opts?.sortBy ?? "newest"

  const filtered = items.filter((e: any) => {
    if (!includeDeleted && e.deleted_at) return false
    if (category && e.category !== category) return false
    const d = String(e.expense_date ?? e.date ?? "")
    if (dateFrom && d < dateFrom) return false
    if (dateTo && d > dateTo) return false
    if (search) {
      const desc = String(e.description ?? "").toLowerCase()
      const notes = String(e.notes ?? "").toLowerCase()
      if (!desc.includes(search) && !notes.includes(search)) return false
    }
    if (payerId) {
      const payers = (e.expense_payers ?? e.payers ?? []) as any[]
      if (!payers.some((p: any) => (p.user_id ?? p.userId) === payerId)) return false
    }
    return true
  })

  return [...filtered].sort((a: any, b: any) => {
    if (sortBy === "oldest") {
      return (
        String(a.expense_date ?? "").localeCompare(String(b.expense_date ?? "")) ||
        String(a.created_at ?? a.updated_at ?? "").localeCompare(String(b.created_at ?? b.updated_at ?? "")) ||
        String(a.id).localeCompare(String(b.id))
      )
    }
    if (sortBy === "amount") {
      return (
        (b.amount_minor ?? 0) - (a.amount_minor ?? 0) ||
        String(b.expense_date ?? "").localeCompare(String(a.expense_date ?? "")) ||
        String(b.id).localeCompare(String(a.id))
      )
    }
    if (sortBy === "updated") {
      return (
        String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")) ||
        String(b.id).localeCompare(String(a.id))
      )
    }
    return (
      String(b.expense_date ?? "").localeCompare(String(a.expense_date ?? "")) ||
      String(b.created_at ?? b.updated_at ?? "").localeCompare(String(a.created_at ?? a.updated_at ?? "")) ||
      String(b.id).localeCompare(String(a.id))
    )
  })
}

export function expenseToCursor(expense: any): ExpensePageCursor {
  return {
    expense_date: String(expense.expense_date ?? expense.date ?? ""),
    created_at: String(expense.created_at ?? expense.updated_at ?? ""),
    id: String(expense.id),
  }
}

export async function fetchExpenses(tripId: string, opts?: { includeDeleted?: boolean }) {
  if (!getSupabase()) return tripId === demoTripId ? demoExpenses : []
  const { data, error } = await client().rpc("get_trip_expenses_list", {
    p_trip_id: tripId,
    p_include_deleted: opts?.includeDeleted ?? false,
  })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error("Invalid expense list response")
  return data as any[]
}

export async function fetchExpensesPage(tripId: string, opts?: FetchExpensesPageOptions) {
  const limit = opts?.limit ?? 50
  if (!getSupabase()) {
    if (tripId !== demoTripId) return []
    const sorted = filterAndSortDemoExpenses(demoExpenses, opts)
    if (!opts?.cursor?.id) return sorted.slice(0, limit)
    const idx = sorted.findIndex((e) => e.id === opts.cursor?.id)
    if (idx === -1) return []
    return sorted.slice(idx + 1, idx + 1 + limit)
  }
  const { data, error } = await client().rpc("get_trip_expenses_page", {
    p_trip_id: tripId,
    p_include_deleted: opts?.includeDeleted ?? false,
    p_limit: limit,
    p_cursor_date: opts?.cursor?.expense_date ?? null,
    p_cursor_created_at: opts?.cursor?.created_at ?? null,
    p_cursor_id: opts?.cursor?.id ?? null,
    p_category: opts?.category && opts.category !== "all" ? opts.category : null,
    p_payer_id: opts?.payerId && opts.payerId !== "all" ? opts.payerId : null,
    p_date_from: opts?.dateFrom || null,
    p_date_to: opts?.dateTo || null,
    p_search: opts?.search?.trim() || null,
    p_sort_by: opts?.sortBy ?? "newest",
  })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error("Invalid expense page response")
  return data as any[]
}

export async function fetchAllFilteredExpenses(
  tripId: string,
  filters?: ExpensePageFilters,
  existingItems: any[] = [],
) {
  const batchSize = 200
  const maxPages = 100
  const seen = new Set<string>()
  const combined: any[] = []
  for (const item of existingItems) {
    if (item?.id && !seen.has(item.id)) {
      seen.add(item.id)
      combined.push(item)
    }
  }
  let cursor = combined.length > 0 ? expenseToCursor(combined[combined.length - 1]) : undefined

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const page = await fetchExpensesPage(tripId, {
      ...filters,
      limit: batchSize,
      cursor,
    })
    if (page.length === 0) break
    let added = 0
    for (const item of page) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id)
        combined.push(item)
        added++
      }
    }
    if (page.length < batchSize || added === 0) break
    cursor = expenseToCursor(page[page.length - 1])
  }

  return combined
}

export async function fetchExpense(tripId: string, expenseId: string) {
  if (!getSupabase()) {
    return tripId === demoTripId
      ? (demoExpenses.find((e) => e.id === expenseId) ?? null)
      : null
  }
  const { data, error } = await client().rpc("get_trip_expense_detail", {
    p_trip_id: tripId,
    p_expense_id: expenseId,
  })
  if (error) throw error
  if (data === null || data === undefined) return null
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid expense detail response")
  }
  return data as any
}
