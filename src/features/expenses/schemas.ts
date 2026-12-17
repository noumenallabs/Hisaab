import { z } from "zod"
import { convertMinorAmount, isSupportedCurrency } from "@/lib/currency"

export const expenseSchema = z
  .object({
    description: z.string().trim().min(1).max(160),
    amountMinor: z.number().int().safe().positive(),
    currency: z.string().length(3),
    originalCurrency: z
      .string()
      .length(3)
      .transform((s) => s.toUpperCase())
      .refine((s) => isSupportedCurrency(s), { message: "Unsupported currency" })
      .optional(),
    originalAmountMinor: z.number().int().safe().positive().optional(),
    fxRate: z.number().finite().positive().optional(),
    fxRateSource: z.enum(["auto", "manual"]).optional(),
    category: z.enum([
      "food",
      "transport",
      "accommodation",
      "tickets",
      "shopping",
      "other",
    ]),
    expenseDate: z.string().min(1),
    notes: z.string().max(2000).nullable().optional(),
    receiptPath: z.string().nullable().optional().refine((v) => !v || (!v.includes("..") && v.split("/").length >= 3), { message: "Receipt must be <trip_id>/<expense_id>/file.ext without .." }),
    payers: z
      .array(
        z.object({
          userId: z.string().min(1),
          amountPaidMinor: z.number().int().safe().positive(),
        }),
      )
      .min(1),
    splits: z
      .array(
        z.object({
          userId: z.string().min(1),
          amountOwedMinor: z.number().int().safe().min(0),
        }),
      )
      .min(1),
    requestId: z.string().uuid(),
    tripId: z.string().uuid().or(z.string().min(1)),
    expenseId: z.string().uuid().optional(),
    newExpenseId: z.string().uuid().optional(),
    expectedUpdatedAt: z.string().nullable().optional(),
  })
  .refine(
    (d) =>
      d.payers.reduce((s, p) => s + p.amountPaidMinor, 0) === d.amountMinor,
    { path: ["payers"], message: "Payer sum must equal total" },
  )
  .refine(
    (d) =>
      d.splits.reduce((s, p) => s + p.amountOwedMinor, 0) === d.amountMinor,
    { path: ["splits"], message: "Split sum must equal total" },
  )
  .refine(
    (d) => {
      const baseCur = d.currency.toUpperCase()
      const origCur = (d.originalCurrency ?? baseCur).toUpperCase()
      const origAmt = d.originalAmountMinor ?? d.amountMinor
      const rate = d.fxRate ?? 1
      if (origCur === baseCur) {
        return rate === 1 && origAmt === d.amountMinor
      }
      if (!d.originalAmountMinor || !d.fxRate) return false
      const expected = convertMinorAmount(origAmt, origCur, baseCur, rate)
      return Math.abs(d.amountMinor - expected) <= 1
    },
    { path: ["fxRate"], message: "Converted amount does not match exchange rate" },
  )

export type SaveExpenseInput = z.infer<typeof expenseSchema>
