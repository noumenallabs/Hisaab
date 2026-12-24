import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  fetchExpenses,
  fetchExpense,
  saveExpense,
  softDeleteExpense,
} from "./api"
import { useOfflineBlock } from "@/lib/network"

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
  return useQuery({
    queryKey: [...expenseKeys.list(tripId), "detail", expenseId],
    queryFn: () => fetchExpense(tripId, expenseId),
    enabled: !!tripId && !!expenseId,
  })
}
export function useSaveExpense(tripId: string) {
  const qc = useQueryClient()
  const { blockIfOffline } = useOfflineBlock()
  return useMutation({
    mutationFn: (input: Parameters<typeof saveExpense>[0]) => {
      blockIfOffline()
      return saveExpense(input)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: expenseKeys.list(tripId) })
      qc.invalidateQueries({ queryKey: ["balances", tripId] })
    },
  })
}
export function useSoftDelete(tripId: string) {
  const qc = useQueryClient()
  const { blockIfOffline } = useOfflineBlock()
  return useMutation({
    mutationFn: ({ id, req }: { id: string; req: string }) => {
      blockIfOffline()
      return softDeleteExpense(id, req)
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: expenseKeys.list(tripId) }),
  })
}
