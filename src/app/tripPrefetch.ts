import { waitForAuthReady } from "@/lib/auth"
import { queryClient } from "@/lib/queryClient"
import { getSupabase } from "@/lib/supabase"
import { fetchTrip, listInvites, type Trip } from "@/features/trips/api"
import { tripKeys } from "@/features/trips/hooks"
import { fetchTripMembers, tripMembersKeys } from "@/features/trips/useMembers"
import { fetchExpense, fetchExpenses } from "@/features/expenses/api"
import { expenseKeys } from "@/features/expenses/hooks"
import { fetchBalances, fetchSettlements } from "@/features/balances/hooks"
import { fetchAudit } from "@/features/activity/api"
import {
  getSignedReceiptUrl,
  receiptUrlKeys,
  RECEIPT_URL_STALE_TIME,
  RECEIPT_URL_GC_TIME,
} from "@/lib/receipts"

export const preloadTripOverviewPage = () => import("@/features/trips/TripOverviewPage")
export const preloadExpensesPage = () => import("@/features/expenses/ExpensesPage")
export const preloadExpenseFormPage = () => import("@/features/expenses/ExpenseFormPage")
export const preloadExpenseDetailPage = () => import("@/features/expenses/ExpenseDetailPage")
export const preloadBalancesPage = () => import("@/features/balances/BalancesPage")
export const preloadActivityPage = () => import("@/features/activity/ActivityPage")
export const preloadTripSettingsPage = () => import("@/features/settings/TripSettingsPage")

export type TripTab = "" | "expenses" | "balances" | "activity" | "settings"

function safePreload(preload: () => Promise<unknown>) {
  void preload().catch(() => {})
}

function runWhenAuthenticated(fn: () => void | Promise<void>) {
  void waitForAuthReady()
    .then((auth) => {
      if (!auth.authenticated) return
      return fn()
    })
    .catch(() => {})
}

function prefetchTripCoreQueries(tripId: string) {
  const tripPromise = queryClient.prefetchQuery({
    queryKey: tripKeys.detail(tripId),
    queryFn: () => fetchTrip(tripId),
    retry: false,
  })
  void queryClient.prefetchQuery({
    queryKey: tripMembersKeys.list(tripId),
    queryFn: () => fetchTripMembers(tripId),
  })
  return tripPromise
}

function prefetchActiveExpensesQuery(tripId: string) {
  void queryClient.prefetchQuery({
    queryKey: [...expenseKeys.list(tripId), "active"] as const,
    queryFn: () => fetchExpenses(tripId),
  })
}

function prefetchActivityInfiniteQuery(tripId: string) {
  void queryClient.prefetchInfiniteQuery({
    queryKey: ["activity", tripId],
    queryFn: ({ pageParam }) =>
      fetchAudit(tripId, pageParam as { created_at: string; id: number } | undefined, 20),
    initialPageParam: undefined as { created_at: string; id: number } | undefined,
  })
}

export function prefetchTripCore(tripId: string | undefined) {
  if (!tripId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
  })
}

export function prefetchTripOverview(tripId: string | undefined) {
  safePreload(preloadTripOverviewPage)
  if (!tripId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
    prefetchActiveExpensesQuery(tripId)
    void queryClient.prefetchQuery({
      queryKey: ["balances", tripId],
      queryFn: () => fetchBalances(tripId),
    })
  })
}

export function prefetchTripExpenses(tripId: string | undefined) {
  safePreload(preloadExpensesPage)
  if (!tripId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
    prefetchActiveExpensesQuery(tripId)
  })
}

export function prefetchTripExpenseForm(tripId: string | undefined, expenseId?: string) {
  safePreload(preloadExpenseFormPage)
  if (!tripId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
    if (expenseId) {
      void queryClient.prefetchQuery({
        queryKey: [...expenseKeys.list(tripId), "detail", expenseId],
        queryFn: () => fetchExpense(tripId, expenseId),
      })
    }
  })
}

export function prefetchTripExpenseDetail(tripId: string | undefined, expenseId: string | undefined) {
  safePreload(preloadExpenseDetailPage)
  if (!tripId || !expenseId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
    prefetchActivityInfiniteQuery(tripId)
    const detailKey = [...expenseKeys.list(tripId), "detail", expenseId]
    void queryClient
      .prefetchQuery({
        queryKey: detailKey,
        queryFn: () => fetchExpense(tripId, expenseId),
      })
      .then(() => {
        const expense = queryClient.getQueryData<{ receipt_path?: string | null }>(detailKey)
        const receiptPath = expense?.receipt_path
        if (receiptPath && getSupabase()) {
          return queryClient.prefetchQuery({
            queryKey: receiptUrlKeys.detail(receiptPath),
            queryFn: () => getSignedReceiptUrl(receiptPath),
            staleTime: RECEIPT_URL_STALE_TIME,
            gcTime: RECEIPT_URL_GC_TIME,
          })
        }
      })
      .catch(() => {})
  })
}

export function prefetchTripBalances(tripId: string | undefined) {
  safePreload(preloadBalancesPage)
  if (!tripId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
    void queryClient.prefetchQuery({
      queryKey: ["balances", tripId],
      queryFn: () => fetchBalances(tripId),
    })
    prefetchActiveExpensesQuery(tripId)
    void queryClient.prefetchQuery({
      queryKey: ["settlements", tripId],
      queryFn: () => fetchSettlements(tripId),
    })
  })
}

export function prefetchTripActivity(tripId: string | undefined) {
  safePreload(preloadActivityPage)
  if (!tripId) return
  runWhenAuthenticated(() => {
    void prefetchTripCoreQueries(tripId)
    prefetchActivityInfiniteQuery(tripId)
    prefetchActiveExpensesQuery(tripId)
  })
}

export function prefetchTripSettings(tripId: string | undefined) {
  safePreload(preloadTripSettingsPage)
  if (!tripId) return
  runWhenAuthenticated(() => {
    const tripPromise = prefetchTripCoreQueries(tripId)
    void tripPromise
      .then(() => {
        if (!getSupabase()) return
        const trip = queryClient.getQueryData<Trip | null>(tripKeys.detail(tripId))
        if (trip?.status === "active" && trip?.role === "owner") {
          return queryClient.prefetchQuery({
            queryKey: ["invites", tripId],
            queryFn: () => listInvites(tripId),
          })
        }
      })
      .catch(() => {})
  })
}

export function prefetchTripTab(tripId: string | undefined, tab: TripTab) {
  switch (tab) {
    case "":
      prefetchTripOverview(tripId)
      break
    case "expenses":
      prefetchTripExpenses(tripId)
      break
    case "balances":
      prefetchTripBalances(tripId)
      break
    case "activity":
      prefetchTripActivity(tripId)
      break
    case "settings":
      prefetchTripSettings(tripId)
      break
  }
}
