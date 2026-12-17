import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { queryClient as defaultQueryClient } from "@/lib/queryClient"

export const INVALIDATION_DEBOUNCE_MS = 180

type PendingBucket = {
  keys: Map<string, QueryKey>
  timer: ReturnType<typeof setTimeout> | null
}

const bucketsByClient = new WeakMap<QueryClient, Map<string, PendingBucket>>()
const liveSyncByClient = new WeakMap<QueryClient, Map<string, boolean>>()

function getClientBuckets(client: QueryClient): Map<string, PendingBucket> {
  let map = bucketsByClient.get(client)
  if (!map) {
    map = new Map<string, PendingBucket>()
    bucketsByClient.set(client, map)
  }
  return map
}

function getClientLiveSync(client: QueryClient): Map<string, boolean> {
  let map = liveSyncByClient.get(client)
  if (!map) {
    map = new Map<string, boolean>()
    liveSyncByClient.set(client, map)
  }
  return map
}

export function setTripLiveSync(
  tripId: string,
  active: boolean,
  client: QueryClient = defaultQueryClient,
): void {
  if (!tripId) return
  const map = getClientLiveSync(client)
  if (active) {
    map.set(tripId, true)
  } else {
    map.delete(tripId)
  }
}

export function isTripLiveSyncActive(
  tripId: string,
  client: QueryClient = defaultQueryClient,
): boolean {
  if (!tripId) return false
  return getClientLiveSync(client).get(tripId) === true
}

export function scheduleTripInvalidations(
  tripId: string,
  queryKeys: readonly QueryKey[],
  client: QueryClient = defaultQueryClient,
  delayMs: number = INVALIDATION_DEBOUNCE_MS,
): void {
  if (!tripId || queryKeys.length === 0) return

  const buckets = getClientBuckets(client)
  let bucket = buckets.get(tripId)
  if (!bucket) {
    bucket = { keys: new Map<string, QueryKey>(), timer: null }
    buckets.set(tripId, bucket)
  }

  for (const key of queryKeys) {
    bucket.keys.set(hashKey(key), key)
  }

  if (bucket.timer !== null) {
    clearTimeout(bucket.timer)
  }

  bucket.timer = setTimeout(() => {
    const current = buckets.get(tripId)
    if (!current) return
    buckets.delete(tripId)
    for (const queryKey of current.keys.values()) {
      void client.invalidateQueries({ queryKey })
    }
  }, delayMs)
}

export function cancelTripInvalidations(
  tripId: string,
  client: QueryClient = defaultQueryClient,
): void {
  if (!tripId) return
  const buckets = getClientBuckets(client)
  const bucket = buckets.get(tripId)
  if (!bucket) return
  if (bucket.timer !== null) {
    clearTimeout(bucket.timer)
  }
  buckets.delete(tripId)
}
