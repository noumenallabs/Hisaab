import type { SaveExpenseInput } from "./schemas"

export function isDefinitiveExpenseRejection(error: unknown): boolean {
  const message = String((error as { message?: string })?.message ?? error)
  return /OFFLINE:|CONFLICT|VALIDATION_FAILED|PERMISSION_DENIED|AUTH_REQUIRED|TRIP_NOT_ACTIVE|TRIP_ARCHIVED|NOT_FOUND/i.test(message)
}

// Keep a copy of the exact request before sending it; an interrupted response may
// mean the database committed even though the browser received no acknowledgement.
export function snapshotExpense(input: SaveExpenseInput): SaveExpenseInput {
  return JSON.parse(JSON.stringify(input)) as SaveExpenseInput
}
