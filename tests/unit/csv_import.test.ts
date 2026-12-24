import { describe, it, expect } from "vitest"
import { generateExpensesCsv } from "@/features/expenses/csvExport"
import {
  buildImportPreview,
  detectCsvFormat,
  extractCsvParticipantNames,
  matchCsvNamesToMembers,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  normalizeCategory,
  parseAmountMinor,
  parseBatchRpcError,
  parseCsv,
  parseDateValue,
  reconstructSplitwisePayersAndSplits,
  validateCsvFileSize,
  type ImportTripMember,
} from "@/features/expenses/csvImport"
import { importExpensesBatchSchema } from "@/features/expenses/schemas"

const MEMBERS: ImportTripMember[] = [
  { user_id: "11111111-1111-4111-8111-111111111111", name: "Alice", email: "alice@example.com" },
  { user_id: "22222222-2222-4222-8222-222222222222", name: "Bob", email: "bob@example.com" },
  { user_id: "33333333-3333-4333-8333-333333333333", name: "Charlie", email: "charlie@example.com" },
]

describe("RFC 4180 CSV parser", () => {
  it("strips UTF-8 BOM, handles quoted values, escaped quotes, embedded commas, and CRLF", () => {
    const raw =
      '\uFEFFDate,Description,Notes\r\n' +
      '2026-08-20,"Dinner, ""La Piazza""","Shared ""pasta"", wine"\r\n' +
      '2026-08-21,"Line 1\nLine 2","Simple"\r\n\r\n'

    const rows = parseCsv(raw)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toEqual(["Date", "Description", "Notes"])
    expect(rows[1]).toEqual(["2026-08-20", 'Dinner, "La Piazza"', 'Shared "pasta", wine'])
    expect(rows[2]).toEqual(["2026-08-21", "Line 1\nLine 2", "Simple"])
  })

  it("validates the 2 MB file size limit", () => {
    expect(validateCsvFileSize(1024)).toBeNull()
    expect(validateCsvFileSize(MAX_IMPORT_FILE_BYTES)).toBeNull()
    expect(validateCsvFileSize(MAX_IMPORT_FILE_BYTES + 1)).toMatch(/2 MB/i)
  })
})

describe("Format detection & Hissaab round-trip", () => {
  it("detects Splitwise CSV exports with participant columns", () => {
    const detected = detectCsvFormat(["Date", "Description", "Category", "Cost", "Currency", "Alice", "Bob", "Charlie"])
    expect(detected.format).toBe("splitwise")
    expect(detected.participantColumns).toEqual([
      { index: 5, name: "Alice" },
      { index: 6, name: "Bob" },
      { index: 7, name: "Charlie" },
    ])
  })

  it("detects and round-trips Hissaab CSV exports from csvExport.ts", () => {
    const memberMap = new Map(MEMBERS.map((m) => [m.user_id, m.name]))
    const csv = generateExpensesCsv(
      [
        {
          id: "exp-1",
          expense_date: "2026-08-22",
          description: "Beach Dinner",
          category: "food",
          amount_minor: 10000,
          currency: "INR",
          notes: "Seafood",
          expense_payers: [{ user_id: MEMBERS[0].user_id, amount_paid_minor: 10000 }],
          expense_splits: [
            { user_id: MEMBERS[0].user_id, amount_owed_minor: 3334 },
            { user_id: MEMBERS[1].user_id, amount_owed_minor: 3333 },
            { user_id: MEMBERS[2].user_id, amount_owed_minor: 3333 },
          ],
        },
      ],
      memberMap,
      "INR",
    )

    const parsed = parseCsv(csv)
    const detected = detectCsvFormat(parsed[0])
    expect(detected.format).toBe("hissaab")

    const dataRows = parsed.slice(1)
    const names = extractCsvParticipantNames(dataRows, detected.format, detected.mapping, detected.participantColumns)
    const memberMapping = matchCsvNamesToMembers(names, MEMBERS)
    const preview = buildImportPreview({
      dataRows,
      format: detected.format,
      mapping: detected.mapping,
      participantColumns: detected.participantColumns,
      memberMapping,
      members: MEMBERS,
      baseCurrency: "INR",
    })

    expect(preview.summary.valid).toBe(1)
    expect(preview.rows[0].expense).toMatchObject({
      description: "Beach Dinner",
      amountMinor: 10000,
      currency: "INR",
      category: "food",
      expenseDate: "2026-08-22",
      notes: "Seafood",
    })
    // allocateEqual distributes 10000 across 3 members as [3334, 3333, 3333]
    expect(preview.rows[0].expense?.splits.map((s) => s.amountOwedMinor)).toEqual([3334, 3333, 3333])
  })

  it("falls back to generic format with guessed mappings for custom spreadsheets", () => {
    const detected = detectCsvFormat(["Day", "Item", "Total", "Payer"])
    expect(detected.format).toBe("generic")
    expect(detected.mapping.date).toBe(0)
    expect(detected.mapping.description).toBe(1)
    expect(detected.mapping.amount).toBe(2)
    expect(detected.mapping.paidBy).toBe(3)
  })
})

describe("Splitwise signed-column reconstruction", () => {
  it("reconstructs single payer included in split", () => {
    const res = reconstructSplitwisePayersAndSplits(12000, [
      { userId: MEMBERS[0].user_id, netMinor: 8000 },
      { userId: MEMBERS[1].user_id, netMinor: -4000 },
      { userId: MEMBERS[2].user_id, netMinor: -4000 },
    ])
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.payers).toEqual([{ userId: MEMBERS[0].user_id, amountPaidMinor: 12000 }])
    expect(res.splits).toEqual([
      { userId: MEMBERS[0].user_id, amountOwedMinor: 4000 },
      { userId: MEMBERS[1].user_id, amountOwedMinor: 4000 },
      { userId: MEMBERS[2].user_id, amountOwedMinor: 4000 },
    ])
  })

  it("reconstructs single payer NOT in split", () => {
    const res = reconstructSplitwisePayersAndSplits(12000, [
      { userId: MEMBERS[0].user_id, netMinor: 12000 },
      { userId: MEMBERS[1].user_id, netMinor: -6000 },
      { userId: MEMBERS[2].user_id, netMinor: -6000 },
    ])
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.payers).toEqual([{ userId: MEMBERS[0].user_id, amountPaidMinor: 12000 }])
    expect(res.splits).toEqual([
      { userId: MEMBERS[1].user_id, amountOwedMinor: 6000 },
      { userId: MEMBERS[2].user_id, amountOwedMinor: 6000 },
    ])
  })

  it("reconstructs multi-payer rows preserving exact net balances", () => {
    const res = reconstructSplitwisePayersAndSplits(12000, [
      { userId: MEMBERS[0].user_id, netMinor: 3000 },
      { userId: MEMBERS[1].user_id, netMinor: 1000 },
      { userId: MEMBERS[2].user_id, netMinor: -4000 },
    ])
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const paidSum = res.payers.reduce((s, p) => s + p.amountPaidMinor, 0)
    const splitSum = res.splits.reduce((s, p) => s + p.amountOwedMinor, 0)
    expect(paidSum).toBe(12000)
    expect(splitSum).toBe(12000)

    const net = (uid: string) =>
      (res.payers.find((p) => p.userId === uid)?.amountPaidMinor ?? 0) -
      (res.splits.find((s) => s.userId === uid)?.amountOwedMinor ?? 0)
    expect(net(MEMBERS[0].user_id)).toBe(3000)
    expect(net(MEMBERS[1].user_id)).toBe(1000)
    expect(net(MEMBERS[2].user_id)).toBe(-4000)
  })

  it("absorbs 1-cent Splitwise rounding discrepancy cleanly", () => {
    const res = reconstructSplitwisePayersAndSplits(10000, [
      { userId: MEMBERS[0].user_id, netMinor: 6667 },
      { userId: MEMBERS[1].user_id, netMinor: -3333 },
      { userId: MEMBERS[2].user_id, netMinor: -3333 },
    ])
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.payers.reduce((s, p) => s + p.amountPaidMinor, 0)).toBe(10000)
    expect(res.splits.reduce((s, p) => s + p.amountOwedMinor, 0)).toBe(10000)
  })

  it("aggregates duplicate userIds and rejects unbalanced rows", () => {
    const dup = reconstructSplitwisePayersAndSplits(10000, [
      { userId: MEMBERS[0].user_id, netMinor: 5000 },
      { userId: MEMBERS[0].user_id, netMinor: 2000 },
      { userId: MEMBERS[1].user_id, netMinor: -7000 },
    ])
    expect(dup.ok).toBe(true)
    if (dup.ok) {
      expect(dup.payers).toHaveLength(1)
      expect(dup.payers[0].amountPaidMinor).toBe(10000)
    }

    const bad = reconstructSplitwisePayersAndSplits(10000, [
      { userId: MEMBERS[0].user_id, netMinor: 5000 },
      { userId: MEMBERS[1].user_id, netMinor: -1000 },
    ])
    expect(bad.ok).toBe(false)
  })
})

describe("Category normalization, dates, amounts & preview validation", () => {
  it("normalizes known categories and defaults unknown values to other", () => {
    expect(normalizeCategory("Dining out")).toBe("food")
    expect(normalizeCategory("Groceries")).toBe("food")
    expect(normalizeCategory("Taxi")).toBe("transport")
    expect(normalizeCategory("Hotel")).toBe("accommodation")
    expect(normalizeCategory("Entertainment")).toBe("tickets")
    expect(normalizeCategory("Clothing")).toBe("shopping")
    expect(normalizeCategory("General")).toBe("other")
    expect(normalizeCategory("Mystery Category")).toBe("other")
    expect(normalizeCategory("")).toBe("other")
  })

  it("parses dates and currency minor units accurately", () => {
    expect(parseDateValue("2026-08-22")).toBe("2026-08-22")
    expect(parseDateValue("08/22/2026")).toBe("2026-08-22")
    expect(parseDateValue("2026-02-31")).toBeNull()
    expect(parseDateValue("invalid")).toBeNull()

    expect(parseAmountMinor("₹1,250.50", "INR")).toBe(125050)
    expect(parseAmountMinor("-40.00", "USD")).toBe(-4000)
    expect(parseAmountMinor("¥1500", "JPY")).toBe(1500)
    expect(parseAmountMinor("1500.50", "JPY")).toBeNull()
  })

  it("flags skipped Splitwise payment/total rows, currency mismatches, and validation errors", () => {
    const csv = [
      "Date,Description,Category,Cost,Currency,Alice,Bob,UnknownUser",
      "2026-08-20,Dinner,Dining out,120.00,INR,60.00,-60.00,0.00",
      "2026-08-21,Alice paid Bob,Payment,60.00,INR,-60.00,60.00,0.00",
      "2026-08-22,Airport USD Taxi,Taxi,30.00,USD,15.00,-15.00,0.00",
      "bad-date,Broken Row,Other,0.00,INR,0.00,0.00,10.00",
      ",Total balance,,0.00,INR,0.00,0.00,0.00",
    ].join("\n")

    const parsed = parseCsv(csv)
    const detected = detectCsvFormat(parsed[0])
    const dataRows = parsed.slice(1)
    const memberMapping = matchCsvNamesToMembers(["Alice", "Bob", "UnknownUser"], MEMBERS)

    const preview = buildImportPreview({
      dataRows,
      format: detected.format,
      mapping: detected.mapping,
      participantColumns: detected.participantColumns,
      memberMapping,
      members: MEMBERS,
      baseCurrency: "INR",
    })

    expect(preview.rows.map((r) => r.status)).toEqual([
      "valid",
      "skipped",
      "currency_mismatch",
      "error",
      "skipped",
    ])
    expect(preview.summary).toEqual({
      valid: 1,
      skipped: 2,
      currencyMismatch: 1,
      error: 1,
    })
  })

  it("caps preview rows at MAX_IMPORT_ROWS (500)", () => {
    const manyRows = Array.from({ length: MAX_IMPORT_ROWS + 25 }, (_, i) => [
      "2026-08-20",
      `Expense ${i + 1}`,
      "Food",
      "10.00",
      "INR",
      "Alice",
      "Alice; Bob",
      "No",
      "",
    ])
    const detected = detectCsvFormat([
      "Date",
      "Description",
      "Category",
      "Amount",
      "Currency",
      "Paid By",
      "Split Between",
      "Receipt Attached",
      "Notes",
    ])
    const preview = buildImportPreview({
      dataRows: manyRows,
      format: detected.format,
      mapping: detected.mapping,
      participantColumns: [],
      memberMapping: matchCsvNamesToMembers(["Alice", "Bob"], MEMBERS),
      members: MEMBERS,
      baseCurrency: "INR",
    })

    expect(preview.truncatedToLimit).toBe(true)
    expect(preview.totalDataRows).toBe(MAX_IMPORT_ROWS + 25)
    expect(preview.rows).toHaveLength(MAX_IMPORT_ROWS)
  })
})

describe("Zod batch validation & RPC error safety", () => {
  it("validates batch payload with importExpensesBatchSchema", () => {
    const valid = importExpensesBatchSchema.safeParse({
      tripId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      requestId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      expenses: [
        {
          description: "Hotel",
          amountMinor: 10000,
          currency: "INR",
          category: "accommodation",
          expenseDate: "2026-08-22",
          payers: [{ userId: MEMBERS[0].user_id, amountPaidMinor: 10000 }],
          splits: [
            { userId: MEMBERS[0].user_id, amountOwedMinor: 5000 },
            { userId: MEMBERS[1].user_id, amountOwedMinor: 5000 },
          ],
        },
      ],
    })
    expect(valid.success).toBe(true)

    const mismatchedSum = importExpensesBatchSchema.safeParse({
      tripId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      requestId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      expenses: [
        {
          description: "Bad split",
          amountMinor: 10000,
          currency: "INR",
          category: "food",
          expenseDate: "2026-08-22",
          payers: [{ userId: MEMBERS[0].user_id, amountPaidMinor: 10000 }],
          splits: [{ userId: MEMBERS[0].user_id, amountOwedMinor: 9000 }],
        },
      ],
    })
    expect(mismatchedSum.success).toBe(false)
  })

  it("extracts structured row index from VALIDATION_FAILED and hides PostgREST internals", () => {
    const rowErr = parseBatchRpcError({ message: "VALIDATION_FAILED row=3 currency_mismatch" })
    expect(rowErr.rowIndex).toBe(3)
    expect(rowErr.message).toContain("Row 3")
    expect(rowErr.message).toContain("No expenses were imported")

    const pgrstErr = parseBatchRpcError({ message: "PGRST204 internal detail 11111111-1111-4111-8111-111111111111" })
    expect(pgrstErr.rowIndex).toBeUndefined()
    expect(pgrstErr.message).not.toContain("PGRST")
    expect(pgrstErr.message).not.toContain("11111111")
  })
})
