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
export async function fetchExpense(tripId: string, expenseId: string) {
  if (!getSupabase()) {
    return tripId === demoTripId
      ? demoExpenses.find((e) => e.id === expenseId) ?? null
      : null
  }
  const { data, error } = await client().rpc("get_expense_detail", {
    p_trip_id: tripId,
    p_expense_id: expenseId,
  })
  if (error) throw error
  if (data == null) return null
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid expense detail response")
  }
  return data as any
}
