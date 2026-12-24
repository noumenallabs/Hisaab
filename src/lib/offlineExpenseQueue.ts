import { useEffect, useMemo, useSyncExternalStore } from "react"
import { saveExpense } from "@/features/expenses/api"
import { isDefinitiveExpenseRejection, snapshotExpense } from "@/features/expenses/recovery"
import type { SaveExpenseInput } from "@/features/expenses/schemas"
import { useAuth } from "./auth"
import { mapErrorCode, toUserMessage } from "./errors"
import { useOnline } from "./network"
import {
  EXPENSE_QUEUE_STORE,
  idbDelete,
  idbDeleteByUser,
  idbGetAllByUser,
  idbPut,
} from "./offlineStorage"
import { queryClient } from "./queryClient"
import { useToast } from "@/components/feedback/ToastProvider"

export type QueuedExpenseStatus = "pending" | "syncing" | "failed"

export type QueuedExpenseItem = {
  id: string
  userId: string
  tripId: string
  createdAt: number
  sequence: number
  payload: SaveExpenseInput
  status: QueuedExpenseStatus
  errorCode: string | null
  errorMessage: string | null
  attempts: number
}

export type SyncSummary = {
  synced: number
  failed: number
  deferred: number
}

type QueueStoreSnapshot = {
  userId: string | null
  items: QueuedExpenseItem[]
  isSyncing: boolean
}

const listeners = new Set<() => void>()
let activeUserId: string | null = null
let cachedItems: QueuedExpenseItem[] = []
let syncingUsers = new Set<string>()
let sequenceCounter = 0
let snapshot: QueueStoreSnapshot = {
  userId: null,
  items: [],
  isSyncing: false,
}

function emit() {
  snapshot = {
    userId: activeUserId,
    items: cachedItems,
    isSyncing: activeUserId ? syncingUsers.has(activeUserId) : false,
  }
  for (const listener of listeners) {
    listener()
  }
}

function sortQueue(items: QueuedExpenseItem[]): QueuedExpenseItem[] {
  return [...items].sort((a, b) => a.createdAt - b.createdAt || a.sequence - b.sequence)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot(): QueueStoreSnapshot {
  return snapshot
}

export async function setActiveQueueUser(userId: string | null): Promise<void> {
  activeUserId = userId
  if (!userId) {
    cachedItems = []
    emit()
    return
  }
  const items = await idbGetAllByUser<QueuedExpenseItem>(EXPENSE_QUEUE_STORE, userId)
  // Guard against race if user switched while awaiting IDB
  if (activeUserId !== userId) return
  // Reset any stale "syncing" state left over from a tab crash/reload back to "pending"
  const normalized: QueuedExpenseItem[] = []
  for (const item of sortQueue(items)) {
    if (item.status === "syncing") {
      const resetItem: QueuedExpenseItem = { ...item, status: "pending" }
      await idbPut(EXPENSE_QUEUE_STORE, resetItem)
      normalized.push(resetItem)
    } else {
      normalized.push(item)
    }
  }
  cachedItems = normalized
  emit()
}

export async function enqueueExpense(
  userId: string,
  input: SaveExpenseInput,
): Promise<QueuedExpenseItem> {
  const payload = snapshotExpense(input)
  const item: QueuedExpenseItem = {
    id: payload.requestId,
    userId,
    tripId: payload.tripId,
    createdAt: Date.now(),
    sequence: ++sequenceCounter,
    payload,
    status: "pending",
    errorCode: null,
    errorMessage: null,
    attempts: 0,
  }
  await idbPut(EXPENSE_QUEUE_STORE, item)
  if (activeUserId === userId) {
    cachedItems = sortQueue([...cachedItems.filter((x) => x.id !== item.id), item])
    emit()
  }
  return item
}

export async function listQueuedExpenses(
  userId: string,
  tripId?: string,
): Promise<QueuedExpenseItem[]> {
  const items = await idbGetAllByUser<QueuedExpenseItem>(EXPENSE_QUEUE_STORE, userId)
  const sorted = sortQueue(items)
  return tripId ? sorted.filter((item) => item.tripId === tripId) : sorted
}

export async function removeQueuedExpense(id: string): Promise<void> {
  await idbDelete(EXPENSE_QUEUE_STORE, id)
  cachedItems = cachedItems.filter((item) => item.id !== id)
  emit()
}

export async function retryQueuedExpense(id: string): Promise<void> {
  const existing = cachedItems.find((item) => item.id === id)
  if (!existing) return
  const updated: QueuedExpenseItem = {
    ...existing,
    status: "pending",
    errorCode: null,
    errorMessage: null,
  }
  await idbPut(EXPENSE_QUEUE_STORE, updated)
  cachedItems = sortQueue(cachedItems.map((item) => (item.id === id ? updated : item)))
  emit()
  if (typeof navigator === "undefined" || navigator.onLine) {
    void syncExpenseQueue(existing.userId)
  }
}

export async function clearQueuedExpensesForUser(userId: string | null): Promise<void> {
  await idbDeleteByUser(EXPENSE_QUEUE_STORE, userId)
  if (!userId || activeUserId === userId) {
    cachedItems = []
    emit()
  }
}

export async function syncExpenseQueue(
  userId: string,
  saveFn: (input: SaveExpenseInput) => Promise<unknown> = saveExpense,
): Promise<SyncSummary> {
  if (!userId) return { synced: 0, failed: 0, deferred: 0 }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0, deferred: 0 }
  }
  if (syncingUsers.has(userId)) {
    return { synced: 0, failed: 0, deferred: 0 }
  }

  syncingUsers.add(userId)
  emit()

  let synced = 0
  let failed = 0
  let deferred = 0
  const syncedTripIds = new Set<string>()

  try {
    const allItems = await listQueuedExpenses(userId)
    const pendingItems = allItems.filter((item) => item.status === "pending")

    for (const item of pendingItems) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        deferred += 1
        break
      }

      const syncingItem: QueuedExpenseItem = { ...item, status: "syncing" }
      await idbPut(EXPENSE_QUEUE_STORE, syncingItem)
      if (activeUserId === userId) {
        cachedItems = sortQueue(cachedItems.map((x) => (x.id === item.id ? syncingItem : x)))
        emit()
      }

      try {
        await saveFn(item.payload)
        await idbDelete(EXPENSE_QUEUE_STORE, item.id)
        if (activeUserId === userId) {
          cachedItems = cachedItems.filter((x) => x.id !== item.id)
          emit()
        }
        synced += 1
        syncedTripIds.add(item.tripId)
      } catch (error) {
        const rawMessage = String((error as { message?: string })?.message ?? error)
        if (isDefinitiveExpenseRejection(error)) {
          const failedItem: QueuedExpenseItem = {
            ...item,
            status: "failed",
            errorCode: mapErrorCode(rawMessage),
            errorMessage: toUserMessage(rawMessage, "Could not sync this expense. Review and try again."),
            attempts: item.attempts + 1,
          }
          await idbPut(EXPENSE_QUEUE_STORE, failedItem)
          if (activeUserId === userId) {
            cachedItems = sortQueue(cachedItems.map((x) => (x.id === item.id ? failedItem : x)))
            emit()
          }
          failed += 1
          // Continue syncing remaining valid queued expenses!
        } else {
          const pendingAgain: QueuedExpenseItem = {
            ...item,
            status: "pending",
            attempts: item.attempts + 1,
          }
          await idbPut(EXPENSE_QUEUE_STORE, pendingAgain)
          if (activeUserId === userId) {
            cachedItems = sortQueue(cachedItems.map((x) => (x.id === item.id ? pendingAgain : x)))
            emit()
          }
          deferred += 1
          // Stop batch on transient network failure and wait for next reconnect.
          break
        }
      }
    }

    for (const tripId of syncedTripIds) {
      void queryClient.invalidateQueries({ queryKey: ["expenses", tripId] })
      void queryClient.invalidateQueries({ queryKey: ["balances", tripId] })
      void queryClient.invalidateQueries({ queryKey: ["activity", tripId] })
      void queryClient.invalidateQueries({ queryKey: ["trips", "detail", tripId] })
    }
  } finally {
    syncingUsers.delete(userId)
    emit()
  }

  return { synced, failed, deferred }
}

export function useOfflineExpenseQueue(tripId?: string) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return useMemo(() => {
    const items = tripId
      ? state.items.filter((item) => item.tripId === tripId)
      : state.items
    const pendingCount = items.filter(
      (item) => item.status === "pending" || item.status === "syncing",
    ).length
    const syncingCount = items.filter((item) => item.status === "syncing").length
    const failedCount = items.filter((item) => item.status === "failed").length

    return {
      items,
      pendingCount,
      syncingCount,
      failedCount,
      totalCount: items.length,
      isSyncing: state.isSyncing,
      retryItem: retryQueuedExpense,
      dismissItem: removeQueuedExpense,
      syncNow: () => (state.userId ? syncExpenseQueue(state.userId) : Promise.resolve({ synced: 0, failed: 0, deferred: 0 })),
    }
  }, [state, tripId])
}

export function OfflineQueueSyncManager() {
  const { user, isDemo } = useAuth()
  const online = useOnline()
  const { toast } = useToast()

  useEffect(() => {
    const userId = !isDemo && user?.id ? user.id : null
    void setActiveQueueUser(userId).then(() => {
      if (userId && online) {
        void syncExpenseQueue(userId).then((res) => {
          if (res.synced > 0 && res.failed === 0) {
            toast(
              `Synced ${res.synced} queued ${res.synced === 1 ? "expense" : "expenses"}`,
              "success",
            )
          } else if (res.failed > 0) {
            toast(
              `${res.failed} queued ${res.failed === 1 ? "expense needs" : "expenses need"} attention`,
              "error",
            )
          }
        })
      }
    })
  }, [user?.id, isDemo, online, toast])

  return null
}

export function __resetExpenseQueueForTests(): void {
  activeUserId = null
  cachedItems = []
  syncingUsers.clear()
  sequenceCounter = 0
  emit()
}
