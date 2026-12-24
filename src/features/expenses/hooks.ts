import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  fetchExpenses,
  fetchExpensesPage,
  fetchExpense,
  saveExpense,
  softDeleteExpense,
  restoreExpense,
  expenseToCursor,
  type ExpensePageCursor,
  type ExpensePageFilters,
} from "./api"

export const expenseKeys = {
  all: ["expenses"] as const,
  list: (tripId: string) => [...expenseKeys.all, tripId] as const,
  pages: (tripId: string) => [...expenseKeys.list(tripId), "pages"] as const,
  page: (tripId: string, filters?: ExpensePageFilters, limit = 50) =>
    [...expenseKeys.pages(tripId), filters ?? {}, limit] as const,
  detail: (tripId: string, expenseId: string) =>
    [...expenseKeys.list(tripId), "detail", expenseId] as const,
}

export function useExpenses(tripId: string, opts?: { includeDeleted?: boolean }) {
  return useQuery({
    queryKey: [...expenseKeys.list(tripId), opts?.includeDeleted ? "withDeleted" : "active"] as const,
    queryFn: () => fetchExpenses(tripId, opts),
    enabled: !!tripId,
  })
}

export function useInfiniteExpenses(
  tripId: string,
  filters?: ExpensePageFilters,
  limit = 50,
) {
  return useInfiniteQuery({
    queryKey: expenseKeys.page(tripId, filters, limit),
    queryFn: ({ pageParam }) =>
      fetchExpensesPage(tripId, {
        ...filters,
        limit,
        cursor: pageParam as ExpensePageCursor | undefined,
      }),
    initialPageParam: undefined as ExpensePageCursor | undefined,
    getNextPageParam: (lastPage: any[]) => {
      if (!lastPage || lastPage.length < limit) return undefined
      const last = lastPage[lastPage.length - 1]
      return last?.id ? expenseToCursor(last) : undefined
    },
    enabled: !!tripId,
  })
}

export function useExpense(tripId: string, expenseId: string) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: expenseKeys.detail(tripId, expenseId),
    queryFn: () => fetchExpense(tripId, expenseId),
    initialData: () => {
      if (!tripId || !expenseId) return undefined
      const pageQueries = qc.getQueriesData<{ pages?: any[][] }>({
        queryKey: expenseKeys.pages(tripId),
      })
      for (const [, data] of pageQueries) {
        if (!data?.pages) continue
        for (const page of data.pages) {
          const match = page?.find((e: any) => e?.id === expenseId)
          if (match) return match
        }
      }
      const listQueries = qc.getQueriesData<any[]>({
        queryKey: expenseKeys.list(tripId),
      })
      for (const [key, data] of listQueries) {
        if (!Array.isArray(data)) continue
        if (key.includes("detail") || key.includes("pages")) continue
        const match = data.find((e: any) => e?.id === expenseId)
        if (match) return match
      }
      return undefined
    },
    initialDataUpdatedAt: 0,
    enabled: !!tripId && !!expenseId,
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
