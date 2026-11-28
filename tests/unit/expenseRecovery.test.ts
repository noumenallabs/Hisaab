import { describe, expect, it } from "vitest"
import { isDefinitiveExpenseRejection, snapshotExpense } from "@/features/expenses/recovery"
import type { SaveExpenseInput } from "@/features/expenses/schemas"

describe("expense save recovery", () => {
  it("retains the original request if the response is lost and the editor changes the amount", () => {
    const draft = { amountMinor: 1000, requestId: "original", payers: [{ userId: "a", amountPaidMinor: 1000 }], splits: [{ userId: "a", amountOwedMinor: 1000 }] } as SaveExpenseInput
    const submitted = snapshotExpense(draft)
    draft.amountMinor = 2000
    draft.payers[0].amountPaidMinor = 2000
    expect(submitted.amountMinor).toBe(1000)
    expect(submitted.payers[0].amountPaidMinor).toBe(1000)
    expect(submitted.requestId).toBe("original")
    expect(isDefinitiveExpenseRejection(new TypeError("Failed to fetch"))).toBe(false)
    expect(isDefinitiveExpenseRejection({ message: "CONFLICT stale_expense" })).toBe(true)
  })
})
