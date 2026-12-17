/**
 * Lightweight zero-dependency IndexedDB storage for Hissaab offline support.
 *
 * Stores:
 * - `query_cache`: per-user persisted TanStack Query entries (trips, members, expenses, balances, settlements, activity)
 * - `expense_queue`: per-user, per-trip ordered offline expense mutation snapshots
 *
 * Falls back cleanly to an in-memory map if IndexedDB is unavailable (e.g., restricted private mode or bare jsdom).
 */

const DB_NAME = "hissaab-offline"
const DB_VERSION = 1

export const QUERY_CACHE_STORE = "query_cache"
export const EXPENSE_QUEUE_STORE = "expense_queue"

export type StoreName = typeof QUERY_CACHE_STORE | typeof EXPENSE_QUEUE_STORE

const memoryFallback: Record<StoreName, Map<string, unknown>> = {
  [QUERY_CACHE_STORE]: new Map(),
  [EXPENSE_QUEUE_STORE]: new Map(),
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function hasIndexedDB(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null
  } catch {
    return false
  }
}

function openDB(): Promise<IDBDatabase | null> {
  if (!hasIndexedDB()) return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(QUERY_CACHE_STORE)) {
          const qs = db.createObjectStore(QUERY_CACHE_STORE, { keyPath: "cacheKey" })
          qs.createIndex("by_user", "userId", { unique: false })
        }
        if (!db.objectStoreNames.contains(EXPENSE_QUEUE_STORE)) {
          const es = db.createObjectStore(EXPENSE_QUEUE_STORE, { keyPath: "id" })
          es.createIndex("by_user", "userId", { unique: false })
          es.createIndex("by_user_trip", ["userId", "tripId"], { unique: false })
        }
      }
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => {
        dbPromise = null
        resolve(null)
      }
      req.onblocked = () => {
        dbPromise = null
        resolve(null)
      }
    } catch {
      dbPromise = null
      resolve(null)
    }
  })
  return dbPromise
}

function getKeyField(store: StoreName): string {
  return store === QUERY_CACHE_STORE ? "cacheKey" : "id"
}

export async function idbPut<T extends Record<string, unknown>>(store: StoreName, value: T): Promise<void> {
  const db = await openDB()
  if (!db) {
    const key = String(value[getKeyField(store)])
    memoryFallback[store].set(key, structuredClone(value))
    return
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite")
    tx.objectStore(store).put(value)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"))
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"))
  }).catch(() => {
    const key = String(value[getKeyField(store)])
    memoryFallback[store].set(key, structuredClone(value))
  })
}

export async function idbDelete(store: StoreName, key: string): Promise<void> {
  const db = await openDB()
  if (!db) {
    memoryFallback[store].delete(key)
    return
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite")
    tx.objectStore(store).delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"))
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB delete aborted"))
  }).catch(() => {
    memoryFallback[store].delete(key)
  })
}

export async function idbGetAllByUser<T extends { userId: string }>(store: StoreName, userId: string): Promise<T[]> {
  const db = await openDB()
  if (!db) {
    return Array.from(memoryFallback[store].values())
      .filter((v): v is T => !!v && (v as T).userId === userId)
      .map((v) => structuredClone(v))
  }
  return new Promise<T[]>((resolve) => {
    try {
      const tx = db.transaction(store, "readonly")
      const idx = tx.objectStore(store).index("by_user")
      const req = idx.getAll(IDBKeyRange.only(userId))
      req.onsuccess = () => resolve((req.result as T[]) ?? [])
      req.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

export async function idbDeleteByUser(store: StoreName, userId: string | null): Promise<void> {
  const db = await openDB()
  if (!db) {
    if (!userId) {
      memoryFallback[store].clear()
      return
    }
    for (const [key, val] of memoryFallback[store].entries()) {
      if ((val as { userId?: string })?.userId === userId) {
        memoryFallback[store].delete(key)
      }
    }
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(store, "readwrite")
      const os = tx.objectStore(store)
      if (!userId) {
        os.clear()
      } else {
        const idx = os.index("by_user")
        const req = idx.openCursor(IDBKeyRange.only(userId))
        req.onsuccess = () => {
          const cursor = req.result
          if (cursor) {
            cursor.delete()
            cursor.continue()
          }
        }
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

export function __resetOfflineStorageForTests(): void {
  memoryFallback[QUERY_CACHE_STORE].clear()
  memoryFallback[EXPENSE_QUEUE_STORE].clear()
}
