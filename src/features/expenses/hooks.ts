import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  fetchExpenses,
  fetchExpense,
  saveExpense,
  softDeleteExpense,
  restoreExpense,
} from "./api"
import { getSupabase } from "@/lib/supabase"
import { getSignedReceiptUrl } from "@/lib/receipts"

export const expenseKeys = {
  all: ["expenses"] as const,
  list: (tripId: string) => [...expenseKeys.all, tripId] as const,
}

export function useExpenses(tripId: string, opts?: { includeDeleted?: boolean }) {
  return useQuery({
    queryKey: [...expenseKeys.list(tripId), opts?.includeDeleted ? "withDeleted" : "active"] as const,
    queryFn: () => fetchExpenses(tripId, opts),
    enabled: !!tripId,
  })
}
export function useExpense(tripId: string, expenseId: string) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: [...expenseKeys.list(tripId), "detail", expenseId],
    queryFn: () => fetchExpense(tripId, expenseId),
    enabled: !!tripId && !!expenseId,
    initialData: () => {
      if (!tripId || !expenseId) return undefined
      const activeList = qc.getQueryData<any[]>([...expenseKeys.list(tripId), "active"])
      const fromActive = activeList?.find((e) => e.id === expenseId)
      if (fromActive) return fromActive
      const withDeletedList = qc.getQueryData<any[]>([...expenseKeys.list(tripId), "withDeleted"])
      return withDeletedList?.find((e) => e.id === expenseId)
    },
    initialDataUpdatedAt: () => {
      if (!tripId || !expenseId) return undefined
      const activeState = qc.getQueryState<any[]>([...expenseKeys.list(tripId), "active"])
      if (activeState?.data?.some((e) => e.id === expenseId)) {
        return activeState.dataUpdatedAt
      }
      const withDeletedState = qc.getQueryState<any[]>([...expenseKeys.list(tripId), "withDeleted"])
      if (withDeletedState?.data?.some((e) => e.id === expenseId)) {
        return withDeletedState.dataUpdatedAt
      }
      return undefined
    },
  })
}
export function useSignedReceiptUrl(receiptPath: string | null | undefined) {
  const supabase = getSupabase()
  return useQuery({
    queryKey: ["receipt_url", receiptPath] as const,
    queryFn: () => getSignedReceiptUrl(receiptPath!),
    enabled: !!receiptPath && !!supabase,
    staleTime: 5 * 60 * 1000,
  })
}
export function useSaveExpense(tripId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: saveExpense,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: expenseKeys.list(tripId) })
      qc.invalidateQueries({ queryKey: ["balances", tripId] })
    },
  })
}
export function useSoftDelete(tripId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, req }: { id: string; req: string }) =>
      softDeleteExpense(id, req),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: expenseKeys.list(tripId) }),
  })
}
