import { describe, it, expect } from "vitest"
import { mapErrorCode, toUserMessage } from "@/lib/errors"

describe("error mapping", () => {
  it("maps BALANCE_CHANGED", () => {
    expect(mapErrorCode("BALANCE_CHANGED: debtor not owed")).toBe("BALANCE_CHANGED")
    expect(toUserMessage("BALANCE_CHANGED foo")).toMatch(/Balances changed/)
  })
  it("redacts UUID", () => {
    const msg = toUserMessage("error 123e4567-e89b-12d3-a456-426614174000")
    expect(msg).not.toMatch(/123e4567/)
  })
  it("redacts PostgREST, Supabase, RLS, and stack traces from Error instances and objects", () => {
    const fallback = "Safe fallback"
    expect(toUserMessage(new Error("PGRST116: JSON object requested"), fallback)).toBe(fallback)
    expect(toUserMessage({ code: "PGRST301", message: "JWT expired" }, fallback)).toBe(fallback)
    expect(toUserMessage(new Error("new row violates row-level security policy"), fallback)).toBe(fallback)
    expect(toUserMessage(new Error("Supabase error — check RLS"), fallback)).toBe(fallback)
    expect(toUserMessage(new Error("Boom\n    at App.tsx:10:5"), fallback)).toBe(fallback)
    expect(toUserMessage(new TypeError("TypeError: Cannot read properties of undefined"), fallback)).toBe(fallback)
  })
  it("extracts domain error codes from Error instances and PostgREST objects", () => {
    expect(toUserMessage(new Error("PERMISSION_DENIED: not owner"))).toBe("You don't have permission for that action.")
    expect(toUserMessage({ message: "TRIP_ARCHIVED" })).toBe("This trip is archived and can't be changed.")
  })
})
