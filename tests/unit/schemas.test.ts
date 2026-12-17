import { describe, it, expect } from "vitest"
import { expenseSchema } from "@/features/expenses/schemas"
import { tripSchema } from "@/features/trips/schemas"
import { signInSchema, signUpSchema } from "@/features/auth/schemas"

describe("tripSchema", () => {
  it("valid", () => { expect(tripSchema.safeParse({ name: "Goa", destination: "Goa", startDate: "2026-08-14", endDate: "2026-08-19", baseCurrency: "inr" }).success).toBe(true) })
  it("end before start fails", () => { expect(tripSchema.safeParse({ name: "Goa", destination: "Goa", startDate: "2026-08-19", endDate: "2026-08-14", baseCurrency: "INR" }).success).toBe(false) })
  it("currency uppercased", () => {
    const r = tripSchema.safeParse({ name: "Goa", destination: "Goa", startDate: "2026-08-14", endDate: "2026-08-19", baseCurrency: "usd" })
    expect(r.success && (r.data as any).baseCurrency).toBe("USD")
  })
  it("accepts name-only and email participants", () => {
    const r = tripSchema.safeParse({
      name: "Goa",
      destination: "Goa",
      startDate: "2026-08-14",
      endDate: "2026-08-19",
      baseCurrency: "INR",
      participants: [
        { name: "Priya" },
        { name: "Dev", email: "Dev@Example.com" },
      ],
    })
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.participants).toEqual([
        { name: "Priya" },
        { name: "Dev", email: "dev@example.com" },
      ])
    }
  })
  it("rejects blank or >80-char participant names and invalid emails", () => {
    expect(
      tripSchema.safeParse({
        name: "Goa",
        destination: "Goa",
        startDate: "2026-08-14",
        endDate: "2026-08-19",
        baseCurrency: "INR",
        participants: [{ name: "   " }],
      }).success,
    ).toBe(false)
    expect(
      tripSchema.safeParse({
        name: "Goa",
        destination: "Goa",
        startDate: "2026-08-14",
        endDate: "2026-08-19",
        baseCurrency: "INR",
        participants: [{ name: "a".repeat(81) }],
      }).success,
    ).toBe(false)
    expect(
      tripSchema.safeParse({
        name: "Goa",
        destination: "Goa",
        startDate: "2026-08-14",
        endDate: "2026-08-19",
        baseCurrency: "INR",
        participants: [{ name: "Priya", email: "not-an-email" }],
      }).success,
    ).toBe(false)
  })
})

describe("expenseSchema", () => {
  const base = {
    description: "Dinner", amountMinor: 1000, currency: "INR", category: "food" as const,
    expenseDate: "2026-08-14", payers: [{ userId: "u1", amountPaidMinor: 1000 }],
    splits: [{ userId: "u1", amountOwedMinor: 500 }, { userId: "u2", amountOwedMinor: 500 }],
    requestId: "00000000-0000-0000-0000-000000000000", tripId: "00000000-0000-0000-0000-000000000001"
  }
  it("valid", () => { expect(expenseSchema.safeParse(base).success).toBe(true) })
  it("payer sum mismatch fails", () => { expect(expenseSchema.safeParse({ ...base, payers: [{ userId: "u1", amountPaidMinor: 500 }] }).success).toBe(false) })
  it("split sum mismatch fails", () => { expect(expenseSchema.safeParse({ ...base, splits: [{ userId: "u1", amountOwedMinor: 100 }] }).success).toBe(false) })
})

describe("auth schemas", () => {
  it("signIn valid", () => { expect(signInSchema.safeParse({ email: "a@b.com", password: "12345678" }).success).toBe(true) })
  it("signUp password mismatch fails", () => { expect(signUpSchema.safeParse({ name: "Arun", email: "a@b.com", password: "12345678", confirm: "wrong" }).success).toBe(false) })
})
