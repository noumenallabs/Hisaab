import { parseCurrencyInput } from "@/lib/currency"
import { toUserMessage } from "@/lib/errors"
import type { ExpenseCategory } from "@/types/database"
import { allocateEqual } from "./money"
import { batchExpenseItemSchema, type BatchExpenseItemInput } from "./schemas"

export const MAX_IMPORT_ROWS = 500
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024 // 2 MB

export type CsvFormat = "splitwise" | "hissaab" | "generic"

export interface CsvColumnMapping {
  date: number | null
  description: number | null
  category: number | null
  amount: number | null
  currency: number | null
  paidBy: number | null
  splitBetween: number | null
  notes: number | null
}

export interface SplitwiseParticipantColumn {
  index: number
  name: string
}

export interface DetectedCsvFormat {
  format: CsvFormat
  mapping: CsvColumnMapping
  participantColumns: SplitwiseParticipantColumn[]
}

export interface ImportTripMember {
  user_id: string
  name: string
  email?: string
}

export type ImportRowStatus = "valid" | "skipped" | "currency_mismatch" | "error"

export interface ImportPreviewRow {
  rowIndex: number
  rawDate: string
  date: string
  description: string
  category: ExpenseCategory
  currency: string
  amountMinor: number | null
  payerSummary: string
  splitSummary: string
  status: ImportRowStatus
  issues: string[]
  expense: BatchExpenseItemInput | null
}

export interface ImportPreviewResult {
  rows: ImportPreviewRow[]
  totalDataRows: number
  truncatedToLimit: boolean
  summary: {
    valid: number
    skipped: number
    currencyMismatch: number
    error: number
  }
}

/**
 * RFC 4180 CSV parser supporting UTF-8 BOM, quoted values, escaped double-quotes (""),
 * embedded commas, embedded newlines inside quotes, and CRLF / LF line endings.
 */
export function parseCsv(input: string): string[][] {
  if (!input) return []
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true
      } else {
        field += ch
      }
    } else if (ch === ",") {
      row.push(field)
      field = ""
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else if (ch === "\n") {
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  // Drop completely blank rows (all cells empty/whitespace)
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""))
}

export function validateCsvFileSize(sizeBytes: number): string | null {
  if (sizeBytes > MAX_IMPORT_FILE_BYTES) {
    return "File exceeds the 2 MB import limit. Please split the file into smaller batches."
  }
  return null
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, " ")
}

function findHeaderIndex(normalizedHeaders: string[], candidates: string[]): number | null {
  for (const candidate of candidates) {
    const exact = normalizedHeaders.indexOf(candidate)
    if (exact !== -1) return exact
  }
  for (const candidate of candidates) {
    const partial = normalizedHeaders.findIndex((h) => h.includes(candidate))
    if (partial !== -1) return partial
  }
  return null
}

export function detectCsvFormat(headers: string[]): DetectedCsvFormat {
  const norm = headers.map(normalizeHeader)

  // 1. Check Splitwise CSV export format:
  // Standard Splitwise headers: Date, Description, Category, Cost, Currency, <Member 1>, <Member 2>, ...
  const swDate = norm.indexOf("date")
  const swDesc = norm.indexOf("description")
  const swCat = norm.indexOf("category")
  const swCost = norm.indexOf("cost")
  const swCur = norm.indexOf("currency")

  if (swDate !== -1 && swDesc !== -1 && swCost !== -1 && swCur !== -1) {
    const coreIndices = new Set([swDate, swDesc, swCat, swCost, swCur].filter((idx) => idx !== -1))
    const participantColumns: SplitwiseParticipantColumn[] = []
    headers.forEach((rawName, index) => {
      if (!coreIndices.has(index) && rawName.trim() !== "") {
        participantColumns.push({ index, name: rawName.trim() })
      }
    })

    if (participantColumns.length > 0) {
      return {
        format: "splitwise",
        mapping: {
          date: swDate,
          description: swDesc,
          category: swCat !== -1 ? swCat : null,
          amount: swCost,
          currency: swCur,
          paidBy: null,
          splitBetween: null,
          notes: null,
        },
        participantColumns,
      }
    }
  }

  // 2. Check Hissaab CSV export format (from src/features/expenses/csvExport.ts):
  // Date, Description, Category, Amount, Currency, Paid By, Split Between, Receipt Attached, Notes
  const hDate = norm.indexOf("date")
  const hDesc = norm.indexOf("description")
  const hAmt = norm.indexOf("amount")
  const hPaidBy = norm.indexOf("paid by")
  const hSplit = norm.indexOf("split between")

  if (hDate !== -1 && hDesc !== -1 && hAmt !== -1 && hPaidBy !== -1 && hSplit !== -1) {
    const hCat = norm.indexOf("category")
    const hCur = norm.indexOf("currency")
    const hNotes = norm.indexOf("notes")
    return {
      format: "hissaab",
      mapping: {
        date: hDate,
        description: hDesc,
        category: hCat !== -1 ? hCat : null,
        amount: hAmt,
        currency: hCur !== -1 ? hCur : null,
        paidBy: hPaidBy,
        splitBetween: hSplit,
        notes: hNotes !== -1 ? hNotes : null,
      },
      participantColumns: [],
    }
  }

  // 3. Generic spreadsheet: best-effort header guessing
  return {
    format: "generic",
    mapping: {
      date: findHeaderIndex(norm, ["date", "expense date", "day", "when"]),
      description: findHeaderIndex(norm, ["description", "title", "item", "expense", "name", "merchant"]),
      category: findHeaderIndex(norm, ["category", "type", "tag"]),
      amount: findHeaderIndex(norm, ["amount", "cost", "total", "price", "value"]),
      currency: findHeaderIndex(norm, ["currency", "curr", "ccy"]),
      paidBy: findHeaderIndex(norm, ["paid by", "payer", "paid_by", "who paid", "paid"]),
      splitBetween: findHeaderIndex(norm, ["split between", "split", "participants", "members", "shared with"]),
      notes: findHeaderIndex(norm, ["notes", "note", "memo", "comment", "comments"]),
    },
    participantColumns: [],
  }
}

const CATEGORY_MAP: Record<string, ExpenseCategory> = {
  // Direct Hissaab values
  food: "food",
  transport: "transport",
  accommodation: "accommodation",
  tickets: "tickets",
  shopping: "shopping",
  other: "other",
  // Food & drink aliases (Splitwise & common spreadsheets)
  groceries: "food",
  "dining out": "food",
  dining: "food",
  restaurant: "food",
  restaurants: "food",
  "food and drink": "food",
  "food & drink": "food",
  liquor: "food",
  drinks: "food",
  coffee: "food",
  meals: "food",
  snacks: "food",
  // Transport aliases
  transportation: "transport",
  taxi: "transport",
  cab: "transport",
  uber: "transport",
  lyft: "transport",
  "bus/train": "transport",
  bus: "transport",
  train: "transport",
  plane: "transport",
  flight: "transport",
  flights: "transport",
  car: "transport",
  "gas/fuel": "transport",
  gas: "transport",
  fuel: "transport",
  parking: "transport",
  bicycle: "transport",
  // Accommodation aliases
  hotel: "accommodation",
  hotels: "accommodation",
  lodging: "accommodation",
  airbnb: "accommodation",
  rent: "accommodation",
  housing: "accommodation",
  stay: "accommodation",
  hostel: "accommodation",
  // Tickets & entertainment aliases
  entertainment: "tickets",
  movies: "tickets",
  music: "tickets",
  games: "tickets",
  sports: "tickets",
  museum: "tickets",
  events: "tickets",
  attractions: "tickets",
  tours: "tickets",
  activities: "tickets",
  // Shopping aliases
  clothing: "shopping",
  gifts: "shopping",
  electronics: "shopping",
  "household supplies": "shopping",
  furniture: "shopping",
  souvenirs: "shopping",
}

export function normalizeCategory(raw: string | null | undefined): ExpenseCategory {
  const cleaned = String(raw ?? "").trim().toLowerCase()
  if (!cleaned) return "other"
  if (CATEGORY_MAP[cleaned]) return CATEGORY_MAP[cleaned]
  if (cleaned.includes("food") || cleaned.includes("dining") || cleaned.includes("grocer")) return "food"
  if (cleaned.includes("transport") || cleaned.includes("taxi") || cleaned.includes("flight") || cleaned.includes("train") || cleaned.includes("fuel")) return "transport"
  if (cleaned.includes("hotel") || cleaned.includes("lodg") || cleaned.includes("accommodat") || cleaned.includes("airbnb") || cleaned.includes("stay")) return "accommodation"
  if (cleaned.includes("ticket") || cleaned.includes("entertain") || cleaned.includes("movie") || cleaned.includes("event") || cleaned.includes("tour")) return "tickets"
  if (cleaned.includes("shop") || cleaned.includes("cloth") || cleaned.includes("gift")) return "shopping"
  return "other"
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

export function parseDateValue(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim()
  if (!s) return null

  // ISO YYYY-MM-DD (optionally followed by time)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(s)
  if (isoMatch) {
    const y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    const d = Number(isoMatch[3])
    if (!isValidCalendarDate(y, m, d)) return null
    return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  }

  // US MM/DD/YYYY
  const usMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  if (usMatch) {
    const m = Number(usMatch[1])
    const d = Number(usMatch[2])
    const y = Number(usMatch[3])
    if (!isValidCalendarDate(y, m, d)) return null
    return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  }

  return null
}

export function parseAmountMinor(raw: string | null | undefined, currencyCode: string): number | null {
  let s = String(raw ?? "").trim()
  if (!s) return null

  // Preserve leading sign if present before or after currency symbol
  let negative = false
  if (s.startsWith("-")) {
    negative = true
    s = s.slice(1).trim()
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim()
  }

  // Strip common currency symbols and 3-letter currency codes
  s = s.replace(/^[₹$€£¥]\s*/, "").replace(/^[A-Z]{3}\s+/i, "").replace(/\s+[A-Z]{3}$/i, "").trim()

  if (s.startsWith("-")) {
    negative = !negative
    s = s.slice(1).trim()
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim()
  }

  const parsed = parseCurrencyInput(negative ? `-${s}` : s, currencyCode)
  return parsed
}

export interface SplitwiseReconstructionResult {
  ok: true
  payers: Array<{ userId: string; amountPaidMinor: number }>
  splits: Array<{ userId: string; amountOwedMinor: number }>
}

export interface SplitwiseReconstructionError {
  ok: false
  error: string
}

/**
 * Reconstructs Hissaab `payers` and `splits` arrays from Splitwise per-person signed balance
 * columns so that:
 *   1. sum(payers.amountPaidMinor) === amountMinor (all > 0)
 *   2. sum(splits.amountOwedMinor) === amountMinor (all >= 0)
 *   3. For every participant, paid - owed === net (within 1-2 minor unit Splitwise rounding tolerance)
 */
export function reconstructSplitwisePayersAndSplits(
  amountMinor: number,
  memberBalances: Array<{ userId: string; netMinor: number }>,
): SplitwiseReconstructionResult | SplitwiseReconstructionError {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, error: "Amount must be greater than zero." }
  }

  // Aggregate signed balances by userId so duplicate mappings never create duplicate userIds
  const aggregated = new Map<string, number>()
  for (const entry of memberBalances) {
    aggregated.set(entry.userId, (aggregated.get(entry.userId) ?? 0) + entry.netMinor)
  }

  const creditors: Array<{ userId: string; netMinor: number }> = []
  const debtors: Array<{ userId: string; owedMinor: number }> = []

  for (const [userId, netMinor] of aggregated.entries()) {
    if (netMinor > 0) creditors.push({ userId, netMinor })
    else if (netMinor < 0) debtors.push({ userId, owedMinor: -netMinor })
  }

  if (creditors.length === 0) {
    return { ok: false, error: "No payer found in Splitwise balance columns." }
  }

  const sumPositive = creditors.reduce((s, c) => s + c.netMinor, 0)
  const sumNegative = debtors.reduce((s, d) => s + d.owedMinor, 0)

  const imbalance = sumPositive - sumNegative
  const tolerance = Math.max(2, creditors.length + debtors.length)
  if (Math.abs(imbalance) > tolerance) {
    return { ok: false, error: "Splitwise member balance columns do not sum to zero." }
  }

  if (sumPositive > amountMinor) {
    return { ok: false, error: "Splitwise positive balances exceed total expense cost." }
  }

  // Self-paid portion: amount paid by creditors for their own share
  const selfPaidTotal = amountMinor - sumPositive
  const selfPaidShares = allocateEqual(selfPaidTotal, creditors.length)

  const payers = creditors.map((c, idx) => ({
    userId: c.userId,
    amountPaidMinor: c.netMinor + selfPaidShares[idx],
  }))

  const splitMap = new Map<string, number>()
  creditors.forEach((c, idx) => {
    if (selfPaidShares[idx] > 0) {
      splitMap.set(c.userId, (splitMap.get(c.userId) ?? 0) + selfPaidShares[idx])
    }
  })
  debtors.forEach((d) => {
    splitMap.set(d.userId, (splitMap.get(d.userId) ?? 0) + d.owedMinor)
  })

  // Absorb tiny Splitwise display rounding delta (<= tolerance) so sum(splits) === amountMinor
  if (imbalance !== 0) {
    const targetUserId =
      debtors.length > 0
        ? debtors.reduce((best, cur) => (cur.owedMinor > best.owedMinor ? cur : best)).userId
        : creditors[0].userId
    const adjusted = (splitMap.get(targetUserId) ?? 0) + imbalance
    if (adjusted < 0) {
      return { ok: false, error: "Could not reconcile Splitwise rounding difference." }
    }
    splitMap.set(targetUserId, adjusted)
  }

  const splits = Array.from(splitMap.entries())
    .filter(([, owed]) => owed >= 0)
    .map(([userId, amountOwedMinor]) => ({ userId, amountOwedMinor }))

  if (splits.length === 0) {
    return { ok: false, error: "No split participants found for this row." }
  }

  return { ok: true, payers, splits }
}

export function splitNameList(raw: string | null | undefined): string[] {
  const s = String(raw ?? "").trim()
  if (!s) return []
  return s
    .split(/[;|]/)
    .flatMap((part) => (s.includes(";") || s.includes("|") ? [part] : part.split(",")))
    .map((p) => p.trim())
    .filter(Boolean)
}

export function extractCsvParticipantNames(
  dataRows: string[][],
  format: CsvFormat,
  mapping: CsvColumnMapping,
  participantColumns: SplitwiseParticipantColumn[],
): string[] {
  if (format === "splitwise") {
    return participantColumns.map((col) => col.name)
  }

  const seen = new Map<string, string>()
  const addName = (name: string) => {
    const key = name.trim().toLowerCase()
    if (key && !seen.has(key)) seen.set(key, name.trim())
  }

  const limit = Math.min(dataRows.length, MAX_IMPORT_ROWS)
  for (let i = 0; i < limit; i++) {
    const row = dataRows[i]
    if (mapping.paidBy !== null) {
      for (const n of splitNameList(row[mapping.paidBy])) addName(n)
    }
    if (mapping.splitBetween !== null) {
      for (const n of splitNameList(row[mapping.splitBetween])) addName(n)
    }
  }

  return Array.from(seen.values())
}

export function matchCsvNamesToMembers(
  csvNames: string[],
  members: ImportTripMember[],
): Record<string, string> {
  const result: Record<string, string> = {}
  const byName = new Map<string, string>()
  const byEmail = new Map<string, string>()
  const byLocalPart = new Map<string, string | null>()

  for (const m of members) {
    const normName = m.name.trim().toLowerCase()
    if (normName && !byName.has(normName)) byName.set(normName, m.user_id)
    const normEmail = (m.email ?? "").trim().toLowerCase()
    if (normEmail) {
      byEmail.set(normEmail, m.user_id)
      const local = normEmail.split("@")[0]
      if (local) {
        byLocalPart.set(local, byLocalPart.has(local) ? null : m.user_id)
      }
    }
  }

  for (const rawName of csvNames) {
    const key = rawName.trim().toLowerCase()
    if (!key) continue
    const matched =
      byName.get(key) ??
      byEmail.get(key) ??
      (byLocalPart.get(key) || undefined)
    if (matched) {
      result[rawName] = matched
    }
  }

  return result
}

function isSplitwiseSkippedRow(rawDate: string, description: string, rawCategory: string): string | null {
  const descLower = description.trim().toLowerCase()
  const catLower = rawCategory.trim().toLowerCase()

  if (descLower === "total balance" || (rawDate.trim() === "" && descLower.startsWith("total"))) {
    return "Skipped Splitwise total summary row."
  }
  if (catLower === "payment" || descLower === "settle all balances") {
    return "Skipped Splitwise payment/settlement row."
  }
  return null
}

export interface BuildPreviewOptions {
  dataRows: string[][]
  format: CsvFormat
  mapping: CsvColumnMapping
  participantColumns: SplitwiseParticipantColumn[]
  memberMapping: Record<string, string>
  members: ImportTripMember[]
  baseCurrency: string
  defaultPayerId?: string | null
}

export function buildImportPreview(opts: BuildPreviewOptions): ImportPreviewResult {
  const {
    dataRows,
    format,
    mapping,
    participantColumns,
    memberMapping,
    members,
    baseCurrency,
    defaultPayerId,
  } = opts

  const tripCurrency = baseCurrency.trim().toUpperCase()
  const memberNameById = new Map(members.map((m) => [m.user_id, m.name]))
  const totalDataRows = dataRows.length
  const truncatedToLimit = totalDataRows > MAX_IMPORT_ROWS
  const slice = dataRows.slice(0, MAX_IMPORT_ROWS)

  const previewRows: ImportPreviewRow[] = []
  let validCount = 0
  let skippedCount = 0
  let currencyMismatchCount = 0
  let errorCount = 0

  for (let i = 0; i < slice.length; i++) {
    const row = slice[i]
    const rowIndex = i + 1
    const getCell = (colIdx: number | null) => (colIdx !== null && colIdx >= 0 ? (row[colIdx] ?? "").trim() : "")

    const rawDate = getCell(mapping.date)
    const description = getCell(mapping.description)
    const rawCategory = getCell(mapping.category)
    const rawAmount = getCell(mapping.amount)
    const rawCurrency = getCell(mapping.currency)
    const rawNotes = getCell(mapping.notes)

    const currency = rawCurrency ? rawCurrency.toUpperCase() : tripCurrency
    const category = normalizeCategory(rawCategory)

    // 1. Check Splitwise payment / total summary rows first
    if (format === "splitwise") {
      const skipReason = isSplitwiseSkippedRow(rawDate, description, rawCategory)
      if (skipReason) {
        skippedCount++
        previewRows.push({
          rowIndex,
          rawDate,
          date: parseDateValue(rawDate) ?? "",
          description: description || "Summary row",
          category,
          currency,
          amountMinor: parseAmountMinor(rawAmount, currency),
          payerSummary: "—",
          splitSummary: "—",
          status: "skipped",
          issues: [skipReason],
          expense: null,
        })
        continue
      }
    }

    const issues: string[] = []
    let hasCurrencyMismatch = false

    // 2. Date validation
    const parsedDate = parseDateValue(rawDate)
    if (!parsedDate) {
      issues.push(rawDate ? `Invalid date "${rawDate}". Expected YYYY-MM-DD.` : "Missing date.")
    }

    // 3. Description validation
    if (!description) {
      issues.push("Missing description.")
    } else if (description.length > 160) {
      issues.push("Description exceeds 160 characters.")
    }

    // 4. Currency validation
    if (currency.length !== 3) {
      issues.push(`Invalid currency "${currency}". Expected a 3-letter code like ${tripCurrency}.`)
    } else if (currency !== tripCurrency) {
      hasCurrencyMismatch = true
      issues.push(`Currency ${currency} does not match trip currency ${tripCurrency}. Deselect this row or convert it before importing.`)
    }

    // 5. Amount validation
    const amountMinor = parseAmountMinor(rawAmount, currency.length === 3 ? currency : tripCurrency)
    if (amountMinor === null || amountMinor <= 0) {
      issues.push(rawAmount ? `Amount "${rawAmount}" must be a positive number.` : "Missing amount.")
    }

    // 6. Notes validation
    if (rawNotes && rawNotes.length > 2000) {
      issues.push("Notes exceed 2000 characters.")
    }

    // 7. Payers & splits reconstruction
    let payers: Array<{ userId: string; amountPaidMinor: number }> = []
    let splits: Array<{ userId: string; amountOwedMinor: number }> = []
    let payerSummary = "—"
    let splitSummary = "—"

    if (format === "splitwise") {
      const balances: Array<{ userId: string; netMinor: number }> = []
      const unmappedNames: string[] = []
      let balanceParseError = false

      for (const col of participantColumns) {
        const rawBal = (row[col.index] ?? "").trim()
        if (!rawBal) continue
        const netMinor = parseAmountMinor(rawBal, currency.length === 3 ? currency : tripCurrency)
        if (netMinor === null) {
          balanceParseError = true
          issues.push(`Could not parse balance "${rawBal}" for ${col.name}.`)
          continue
        }
        if (netMinor === 0) continue

        const mappedUserId = memberMapping[col.name]
        if (!mappedUserId) {
          unmappedNames.push(col.name)
        } else {
          balances.push({ userId: mappedUserId, netMinor })
        }
      }

      if (unmappedNames.length > 0) {
        issues.push(`Map participant${unmappedNames.length > 1 ? "s" : ""}: ${unmappedNames.join(", ")}.`)
      } else if (!balanceParseError && amountMinor !== null && amountMinor > 0) {
        const recon = reconstructSplitwisePayersAndSplits(amountMinor, balances)
        if (!recon.ok) {
          issues.push(recon.error)
        } else {
          payers = recon.payers
          splits = recon.splits
        }
      }
    } else {
      // Hissaab CSV or Generic CSV
      const payerNames = mapping.paidBy !== null ? splitNameList(getCell(mapping.paidBy)) : []
      const splitNames = mapping.splitBetween !== null ? splitNameList(getCell(mapping.splitBetween)) : []

      const unmapped = new Set<string>()
      const resolvedPayerIds: string[] = []
      const resolvedSplitIds: string[] = []

      if (payerNames.length > 0) {
        for (const name of payerNames) {
          const uid = memberMapping[name]
          if (!uid) unmapped.add(name)
          else if (!resolvedPayerIds.includes(uid)) resolvedPayerIds.push(uid)
        }
      } else if (defaultPayerId) {
        resolvedPayerIds.push(defaultPayerId)
      } else if (members[0]?.user_id) {
        resolvedPayerIds.push(members[0].user_id)
      }

      if (splitNames.length > 0) {
        for (const name of splitNames) {
          const uid = memberMapping[name]
          if (!uid) unmapped.add(name)
          else if (!resolvedSplitIds.includes(uid)) resolvedSplitIds.push(uid)
        }
      } else {
        for (const m of members) {
          if (!resolvedSplitIds.includes(m.user_id)) resolvedSplitIds.push(m.user_id)
        }
      }

      if (unmapped.size > 0) {
        issues.push(`Map member${unmapped.size > 1 ? "s" : ""}: ${Array.from(unmapped).join(", ")}.`)
      }
      if (resolvedPayerIds.length === 0) {
        issues.push("No payer mapped for this row.")
      }
      if (resolvedSplitIds.length === 0) {
        issues.push("No split participants mapped for this row.")
      }

      if (
        unmapped.size === 0 &&
        amountMinor !== null &&
        amountMinor > 0 &&
        resolvedPayerIds.length > 0 &&
        resolvedSplitIds.length > 0
      ) {
        const payerShares = allocateEqual(amountMinor, resolvedPayerIds.length)
        const splitShares = allocateEqual(amountMinor, resolvedSplitIds.length)
        payers = resolvedPayerIds.map((userId, idx) => ({ userId, amountPaidMinor: payerShares[idx] }))
        splits = resolvedSplitIds.map((userId, idx) => ({ userId, amountOwedMinor: splitShares[idx] }))
      }
    }

    if (payers.length > 0) {
      payerSummary = payers.map((p) => memberNameById.get(p.userId) ?? "Member").join(", ")
    }
    if (splits.length > 0) {
      splitSummary = `${splits.length} ${splits.length === 1 ? "person" : "people"}`
    }

    // 8. Final Zod validation against batchExpenseItemSchema
    let expense: BatchExpenseItemInput | null = null
    if (issues.length === 0 && parsedDate && amountMinor !== null) {
      const candidate = {
        description,
        amountMinor,
        currency,
        category,
        expenseDate: parsedDate,
        notes: rawNotes || null,
        payers,
        splits,
      }
      const checked = batchExpenseItemSchema.safeParse(candidate)
      if (checked.success) {
        expense = checked.data
      } else {
        for (const err of checked.error.issues) {
          issues.push(err.message)
        }
      }
    }

    let status: ImportRowStatus
    if (issues.length === 0 && expense) {
      status = "valid"
      validCount++
    } else if (hasCurrencyMismatch && issues.length === 1) {
      status = "currency_mismatch"
      currencyMismatchCount++
    } else if (hasCurrencyMismatch) {
      status = "currency_mismatch"
      currencyMismatchCount++
    } else {
      status = "error"
      errorCount++
    }

    previewRows.push({
      rowIndex,
      rawDate,
      date: parsedDate ?? rawDate,
      description,
      category,
      currency,
      amountMinor,
      payerSummary,
      splitSummary,
      status,
      issues,
      expense,
    })
  }

  return {
    rows: previewRows,
    totalDataRows,
    truncatedToLimit,
    summary: {
      valid: validCount,
      skipped: skippedCount,
      currencyMismatch: currencyMismatchCount,
      error: errorCount,
    },
  }
}

const BATCH_REASON_MESSAGES: Record<string, string> = {
  description: "has an invalid description (must be 1–160 characters).",
  notes: "has notes exceeding 2000 characters.",
  amount: "has an invalid amount (must be greater than zero).",
  currency_unknown: "uses an unsupported currency code.",
  currency_mismatch: "uses a currency that does not match the trip currency.",
  category: "has an unsupported category.",
  expenseDate: "has an invalid date.",
  payers_empty: "is missing a payer.",
  splits_empty: "is missing split participants.",
  payers_duplicate: "contains duplicate payers.",
  splits_duplicate: "contains duplicate split participants.",
  payer_not_member: "references a payer who is not a member of this trip.",
  split_not_member: "references a split participant who is not a member of this trip.",
  payer_amount: "has an invalid payer amount.",
  split_amount: "has an invalid split amount.",
  payer_sum: "has payer amounts that do not equal the expense total.",
  split_sum: "has split amounts that do not equal the expense total.",
  batch_limit_exceeded: "Batch exceeds the maximum of 500 rows.",
  payload_too_large: "Import payload exceeds the 2 MB server limit.",
  expenses_empty: "Select at least one valid expense to import.",
}

export function parseBatchRpcError(raw: unknown): { message: string; rowIndex?: number } {
  const msg = String((raw as { message?: string } | null)?.message ?? raw ?? "")
  const rowMatch = /VALIDATION_FAILED\s+row=(\d+)\s+([a-zA-Z0-9_]+)/.exec(msg)
  if (rowMatch) {
    const rowIndex = Number(rowMatch[1])
    const reason = rowMatch[2]
    const detail = BATCH_REASON_MESSAGES[reason] ?? "failed validation."
    return {
      rowIndex,
      message: `Row ${rowIndex} ${detail} No expenses were imported.`,
    }
  }

  const batchMatch = /VALIDATION_FAILED\s+([a-zA-Z0-9_]+)/.exec(msg)
  if (batchMatch && BATCH_REASON_MESSAGES[batchMatch[1]]) {
    return { message: BATCH_REASON_MESSAGES[batchMatch[1]] }
  }

  return { message: toUserMessage(msg) }
}
