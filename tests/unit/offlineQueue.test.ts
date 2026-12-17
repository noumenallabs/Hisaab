import { describe, it, expect, beforeEach, vi } from "vitest"
import {
  clearPersistedUserData,
  hydrateQueryCacheForUser,
  isPersistableQueryKey,
  queryClient,
  startQueryCachePersistence,
} from "@/lib/queryClient"
import {
  __resetExpenseQueueForTests,
  enqueueExpense,
  listQueuedExpenses,
  retryQueuedExpense,
  setActiveQueueUser,
  syncExpenseQueue,
} from "@/lib/offlineExpenseQueue"
import { __resetOfflineStorageForTests } from "@/lib/offlineStorage"
import type { SaveExpenseInput } from "@/features/expenses/schemas"

function makeExpense(overrides: Partial<SaveExpenseInput> = {}): SaveExpenseInput {
  return {
    description: "Airport coffee",
    amountMinor: 450,
    currency: "INR",
    category: "food",
    expenseDate: "2026-08-28",
    notes: "",
    receiptPath: null,
    payers: [{ userId: "u1", amountPaidMinor: 450 }],
    splits: [
      { userId: "u1", amountOwedMinor: 225 },
      { userId: "u2", amountOwedMinor: 225 },
    ],
    requestId: crypto.randomUUID(),
    tripId: "11111111-1111-1111-1111-111111111111",
    newExpenseId: crypto.randomUUID(),
    ...overrides,
  }
}

describe("Persisted TanStack Query cache", () => {
  beforeEach(() => {
    queryClient.clear()
    __resetOfflineStorageForTests()
    __resetExpenseQueueForTests()
  })

  it("persists allowlisted trip, member, expense, and balance queries scoped by userId", async () => {
    let activeUser: string | null = "user-a"
    const unsub = startQueryCachePersistence(() => activeUser)

    queryClient.setQueryData(["trips", "detail", "t1"], { id: "t1", name: "Goa" })
    queryClient.setQueryData(["trip_members", "t1"], [{ user_id: "user-a", name: "Alice" }])
    queryClient.setQueryData(["expenses", "t1", "active"], [{ id: "e1", description: "Taxi" }])
    queryClient.setQueryData(["balances", "t1"], { members: [], debts: [] })
    queryClient.setQueryData(["isAdmin", "user-a"], true) // must NOT persist

    // Allow microtask writes to settle
    await new Promise((r) => setTimeout(r, 10))
    unsub()

    // Simulate reload: clear in-memory cache
    queryClient.clear()
    expect(queryClient.getQueryData(["trips", "detail", "t1"])).toBeUndefined()

    // Different user must NOT see user-a's cached trip data
    await hydrateQueryCacheForUser("user-b")
    expect(queryClient.getQueryData(["trips", "detail", "t1"])).toBeUndefined()

    // Original user restores cached trip, members, expenses, and balances
    await hydrateQueryCacheForUser("user-a")
    expect(queryClient.getQueryData(["trips", "detail", "t1"])).toEqual({ id: "t1", name: "Goa" })
    expect(queryClient.getQueryData(["trip_members", "t1"])).toEqual([{ user_id: "user-a", name: "Alice" }])
    expect(queryClient.getQueryData(["expenses", "t1", "active"])).toEqual([{ id: "e1", description: "Taxi" }])
    expect(queryClient.getQueryData(["balances", "t1"])).toEqual({ members: [], debts: [] })
    expect(queryClient.getQueryData(["isAdmin", "user-a"])).toBeUndefined()
  })

  it("clears persisted cache and queued expenses on sign-out", async () => {
    const unsub = startQueryCachePersistence(() => "user-a")
    queryClient.setQueryData(["trips", "detail", "t1"], { id: "t1", name: "Goa" })
    await enqueueExpense("user-a", makeExpense({ description: "Queued item" }))
    await new Promise((r) => setTimeout(r, 10))
    unsub()

    await clearPersistedUserData("user-a")
    queryClient.clear()

    await hydrateQueryCacheForUser("user-a")
    expect(queryClient.getQueryData(["trips", "detail", "t1"])).toBeUndefined()
    expect(await listQueuedExpenses("user-a")).toHaveLength(0)
  })

  it("identifies persistable query keys correctly", () => {
    expect(isPersistableQueryKey(["trips", "list"])).toBe(true)
    expect(isPersistableQueryKey(["trip_members", "t1"])).toBe(true)
    expect(isPersistableQueryKey(["expenses", "t1", "active"])).toBe(true)
    expect(isPersistableQueryKey(["balances", "t1"])).toBe(true)
    expect(isPersistableQueryKey(["settlements", "t1"])).toBe(true)
    expect(isPersistableQueryKey(["activity", "t1"])).toBe(true)
    expect(isPersistableQueryKey(["isAdmin", "u1"])).toBe(false)
    expect(isPersistableQueryKey(["profile"])).toBe(false)
  })
})

describe("Durable offline expense queue", () => {
  beforeEach(() => {
    queryClient.clear()
    __resetOfflineStorageForTests()
    __resetExpenseQueueForTests()
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
      writable: true,
    })
  })

  it("queues 5+ expenses in FIFO order and syncs them sequentially with idempotent requestId/newExpenseId", async () => {
    await setActiveQueueUser("user-a")
    const inputs = Array.from({ length: 5 }, (_, i) =>
      makeExpense({ description: `Expense ${i + 1}`, amountMinor: (i + 1) * 100 }),
    )

    for (const input of inputs) {
      await enqueueExpense("user-a", input)
    }

    const queued = await listQueuedExpenses("user-a", inputs[0].tripId)
    expect(queued).toHaveLength(5)
    expect(queued.map((q) => q.payload.description)).toEqual([
      "Expense 1",
      "Expense 2",
      "Expense 3",
      "Expense 4",
      "Expense 5",
    ])

    const seen: SaveExpenseInput[] = []
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries")
    const result = await syncExpenseQueue("user-a", async (payload) => {
      seen.push(payload)
      return { id: payload.newExpenseId }
    })

    expect(result).toEqual({ synced: 5, failed: 0, deferred: 0 })
    expect(seen.map((s) => s.requestId)).toEqual(inputs.map((i) => i.requestId))
    expect(seen.map((s) => s.newExpenseId)).toEqual(inputs.map((i) => i.newExpenseId))
    expect(await listQueuedExpenses("user-a")).toHaveLength(0)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["expenses", inputs[0].tripId] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["balances", inputs[0].tripId] })
  })

  it("isolates definitive rejections (CONFLICT / TRIP_ARCHIVED) without blocking remaining queued expenses", async () => {
    await setActiveQueueUser("user-a")
    const first = makeExpense({ description: "Valid 1" })
    const conflicted = makeExpense({
      description: "Stale edit",
      expenseId: crypto.randomUUID(),
      newExpenseId: undefined,
    })
    const third = makeExpense({ description: "Valid 2" })

    await enqueueExpense("user-a", first)
    await enqueueExpense("user-a", conflicted)
    await enqueueExpense("user-a", third)

    const syncedDescriptions: string[] = []
    const res = await syncExpenseQueue("user-a", async (payload) => {
      if (payload.requestId === conflicted.requestId) {
        throw new Error("CONFLICT stale_expense")
      }
      syncedDescriptions.push(payload.description)
      return { ok: true }
    })

    expect(res).toEqual({ synced: 2, failed: 1, deferred: 0 })
    expect(syncedDescriptions).toEqual(["Valid 1", "Valid 2"])

    const remaining = await listQueuedExpenses("user-a")
    expect(remaining).toHaveLength(1)
    expect(remaining[0].id).toBe(conflicted.requestId)
    expect(remaining[0].status).toBe("failed")
    expect(remaining[0].errorCode).toBe("CONFLICT")
    expect(remaining[0].errorMessage).toMatch(/Someone else updated this/i)
  })

  it("keeps transient network errors pending and reuses the exact same requestId on retry", async () => {
    await setActiveQueueUser("user-a")
    const exp = makeExpense({ description: "Train ticket" })
    await enqueueExpense("user-a", exp)

    const seenRequestIds: string[] = []
    const firstAttempt = await syncExpenseQueue("user-a", async (payload) => {
      seenRequestIds.push(payload.requestId)
      throw new TypeError("Failed to fetch")
    })

    expect(firstAttempt).toEqual({ synced: 0, failed: 0, deferred: 1 })
    const afterFailure = await listQueuedExpenses("user-a")
    expect(afterFailure).toHaveLength(1)
    expect(afterFailure[0].status).toBe("pending")
    expect(afterFailure[0].attempts).toBe(1)

    const secondAttempt = await syncExpenseQueue("user-a", async (payload) => {
      seenRequestIds.push(payload.requestId)
      return { ok: true }
    })

    expect(secondAttempt).toEqual({ synced: 1, failed: 0, deferred: 0 })
    expect(seenRequestIds).toEqual([exp.requestId, exp.requestId])
    expect(await listQueuedExpenses("user-a")).toHaveLength(0)
  })

  it("allows retrying a previously failed item via retryQueuedExpense", async () => {
    await setActiveQueueUser("user-a")
    const exp = makeExpense({ description: "Archived trip attempt" })
    await enqueueExpense("user-a", exp)

    await syncExpenseQueue("user-a", async () => {
      throw new Error("TRIP_ARCHIVED")
    })

    let remaining = await listQueuedExpenses("user-a")
    expect(remaining[0].status).toBe("failed")

    // Go offline so retryQueuedExpense marks it pending without firing real network saveExpense
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true, writable: true })
    await retryQueuedExpense(exp.requestId)

    remaining = await listQueuedExpenses("user-a")
    expect(remaining[0].status).toBe("pending")
    expect(remaining[0].errorMessage).toBeNull()
  })
})
