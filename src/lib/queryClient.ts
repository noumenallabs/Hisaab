import { QueryClient, type QueryKey } from "@tanstack/react-query"
import {
  EXPENSE_QUEUE_STORE,
  QUERY_CACHE_STORE,
  idbDeleteByUser,
  idbGetAllByUser,
  idbPut,
} from "./offlineStorage"

const PERSISTABLE_ROOT_KEYS = new Set([
  "trips",
  "trip_members",
  "expenses",
  "balances",
  "settlements",
  "activity",
])

const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

type PersistedQueryRecord = {
  cacheKey: string
  userId: string
  tripId: string | null
  queryKey: QueryKey
  data: unknown
  dataUpdatedAt: number
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 24 * 60 * 60 * 1000,
      networkMode: "offlineFirst",
      retry: (failureCount) => {
        if (typeof navigator !== "undefined" && !navigator.onLine) return false
        return failureCount < 2
      },
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
})

export function isPersistableQueryKey(queryKey: QueryKey): boolean {
  const root = queryKey[0]
  return typeof root === "string" && PERSISTABLE_ROOT_KEYS.has(root)
}

function extractTripId(queryKey: QueryKey): string | null {
  const root = queryKey[0]
  if (root === "trips" && queryKey[1] === "detail" && typeof queryKey[2] === "string") {
    return queryKey[2]
  }
  if (typeof queryKey[1] === "string" && root !== "trips") {
    return queryKey[1]
  }
  return null
}

function makeCacheKey(userId: string, queryKey: QueryKey): string {
  return `${userId}::${JSON.stringify(queryKey)}`
}

export async function hydrateQueryCacheForUser(userId: string): Promise<void> {
  if (!userId) return
  const records = await idbGetAllByUser<PersistedQueryRecord>(QUERY_CACHE_STORE, userId)
  const now = Date.now()
  for (const record of records) {
    if (!record || !Array.isArray(record.queryKey) || !isPersistableQueryKey(record.queryKey)) {
      continue
    }
    if (now - record.dataUpdatedAt > CACHE_MAX_AGE_MS) {
      continue
    }
    queryClient.setQueryData(record.queryKey, record.data, {
      updatedAt: record.dataUpdatedAt,
    })
  }
}

export function startQueryCachePersistence(getUserId: () => string | null): () => void {
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated") return
    const query = event.query
    if (query.state.status !== "success" || query.state.data === undefined) return
    if (!isPersistableQueryKey(query.queryKey)) return
    const userId = getUserId()
    if (!userId) return

    const record: PersistedQueryRecord = {
      cacheKey: makeCacheKey(userId, query.queryKey),
      userId,
      tripId: extractTripId(query.queryKey),
      queryKey: query.queryKey,
      data: query.state.data,
      dataUpdatedAt: query.state.dataUpdatedAt || Date.now(),
    }
    void idbPut(QUERY_CACHE_STORE, record)
  })
}

export async function clearPersistedUserData(userId: string | null): Promise<void> {
  await Promise.all([
    idbDeleteByUser(QUERY_CACHE_STORE, userId),
    idbDeleteByUser(EXPENSE_QUEUE_STORE, userId),
  ])
}

