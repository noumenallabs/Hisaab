import type { QueryClient, QueryKey } from "@tanstack/react-query"

export const DEFAULT_COALESCE_WINDOW_MS = 150
export const DEFAULT_LOCAL_SUPPRESSION_WINDOW_MS = 500

export interface TripInvalidationOptions {
  coalesceWindowMs?: number
  localSuppressionWindowMs?: number
  now?: () => number
}

interface PendingInvalidation {
  queryKey: QueryKey
  timer: ReturnType<typeof setTimeout>
}

interface ClientState {
  lastLocalInvalidatedAt: Map<string, number>
  pending: Map<string, PendingInvalidation>
}

function serializeQueryKey(queryKey: QueryKey): string {
  return JSON.stringify(queryKey)
}

export function createTripInvalidationCoordinator(
  options: TripInvalidationOptions = {},
) {
  const coalesceWindowMs = options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS
  const localSuppressionWindowMs =
    options.localSuppressionWindowMs ?? DEFAULT_LOCAL_SUPPRESSION_WINDOW_MS
  const now = options.now ?? (() => Date.now())

  const clients = new Map<QueryClient, ClientState>()

  function getClientState(qc: QueryClient): ClientState {
    let state = clients.get(qc)
    if (!state) {
      state = {
        lastLocalInvalidatedAt: new Map(),
        pending: new Map(),
      }
      clients.set(qc, state)
    }
    return state
  }

  function isSuppressed(state: ClientState, serializedKey: string): boolean {
    const lastLocal = state.lastLocalInvalidatedAt.get(serializedKey)
    if (lastLocal === undefined) return false
    if (now() - lastLocal < localSuppressionWindowMs) return true
    state.lastLocalInvalidatedAt.delete(serializedKey)
    return false
  }

  function invalidateLocal(qc: QueryClient, queryKeys: readonly QueryKey[]) {
    const state = getClientState(qc)
    const timestamp = now()
    const seen = new Set<string>()

    for (const queryKey of queryKeys) {
      const serialized = serializeQueryKey(queryKey)
      if (seen.has(serialized)) continue
      seen.add(serialized)

      const existing = state.pending.get(serialized)
      if (existing) {
        clearTimeout(existing.timer)
        state.pending.delete(serialized)
      }

      state.lastLocalInvalidatedAt.set(serialized, timestamp)
      void qc.invalidateQueries({ queryKey })
    }
  }

  function invalidateFromRealtime(
    qc: QueryClient,
    queryKeys: readonly QueryKey[],
  ) {
    const state = getClientState(qc)
    const seen = new Set<string>()

    for (const queryKey of queryKeys) {
      const serialized = serializeQueryKey(queryKey)
      if (seen.has(serialized)) continue
      seen.add(serialized)

      if (isSuppressed(state, serialized)) continue

      const existing = state.pending.get(serialized)
      if (existing) {
        clearTimeout(existing.timer)
      }

      const timer = setTimeout(() => {
        state.pending.delete(serialized)
        if (isSuppressed(state, serialized)) return
        void qc.invalidateQueries({ queryKey })
      }, coalesceWindowMs)

      state.pending.set(serialized, { queryKey, timer })
    }
  }

  function cancelPending(qc?: QueryClient) {
    if (qc) {
      const state = clients.get(qc)
      if (!state) return
      for (const entry of state.pending.values()) {
        clearTimeout(entry.timer)
      }
      state.pending.clear()
      return
    }

    for (const state of clients.values()) {
      for (const entry of state.pending.values()) {
        clearTimeout(entry.timer)
      }
      state.pending.clear()
    }
  }

  function reset() {
    cancelPending()
    clients.clear()
  }

  return {
    invalidateLocal,
    invalidateFromRealtime,
    cancelPending,
    reset,
  }
}

export const tripInvalidation = createTripInvalidationCoordinator()
