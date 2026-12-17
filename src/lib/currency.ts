/** Canonical currency helpers — spec §3.3, §5.9, §6.1
 * Single source of truth for minor ↔ major conversion and locale-aware formatting.
 * DB truth: currency_metadata (JPY 0, INR/USD/EUR/GBP/AED/SGD 2)
 * Never ask user for minor; UI displays major only.
 */

export const CURRENCY_DECIMALS: Record<string, number> = {
  JPY: 0,
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  SGD: 2,
}

export function decimalsFor(code: string): number {
  const upper = code?.toUpperCase() ?? ""
  return CURRENCY_DECIMALS[upper] ?? 2
}

export function toMinor(amount: number, decimals: number): number {
  return Math.round(amount * Math.pow(10, decimals))
}

export function fromMinor(minor: number, decimals: number): number {
  const safe = Number.isFinite(minor) ? minor : 0
  return safe / Math.pow(10, decimals)
}

export function parseCurrencyInput(
  input: string,
  code: string
): number | null {
  const decimals = decimalsFor(code)
  const s = input.trim()
  // Accept either ungrouped digits or correctly grouped western/Indian digits.
  const match = /^(-?)([0-9,]*)(?:\.([0-9]*))?$/.exec(s)
  if (!match) return null
  const [, sign, integer, fraction = ""] = match
  if (!integer && !fraction) return null
  if (fraction.length > decimals || (decimals === 0 && s.includes("."))) return null
  if (integer.includes(",")) {
    const grouping = code.toUpperCase() === "INR"
      ? /^\d{1,2}(?:,\d{2})*,\d{3}$/
      : /^\d{1,3}(?:,\d{3})+$/
    if (!grouping.test(integer)) return null
  }
  const digits = integer.replace(/,/g, "") + fraction.padEnd(decimals, "0")
  const minor = Number(digits)
  if (!Number.isSafeInteger(minor)) return null
  return sign ? -minor : minor
}

const FORMATTER_CACHE_MAX_SIZE = 64
const formatterCache = new Map<string, Intl.NumberFormat>()

export function formatMinor(
  minor: number,
  code: string,
  locale?: string
): string {
  const safeMinor = Number.isFinite(minor) ? minor : 0
  const currency = (code || "INR").toUpperCase()
  const decimals = decimalsFor(currency)
  const major = fromMinor(safeMinor, decimals)
  const cacheKey = `${locale == null ? "" : `l:${locale}`}|${currency}|${decimals}`
  try {
    let formatter = formatterCache.get(cacheKey)
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale ?? undefined, {
        style: "currency",
        currency,
        currencyDisplay: "symbol",
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
      if (formatterCache.size >= FORMATTER_CACHE_MAX_SIZE) {
        const oldestKey = formatterCache.keys().next().value
        if (oldestKey !== undefined) {
          formatterCache.delete(oldestKey)
        }
      }
      formatterCache.set(cacheKey, formatter)
    }
    return formatter.format(major)
  } catch {
    // Fallback for unknown currency codes or Intl not supporting currency
    const sign = major < 0 ? "-" : ""
    const abs = Math.abs(major)
    return `${sign}${currency} ${abs.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`
  }
}

// Re-export legacy names for codemod safety — new code should import from @/lib/currency
export const CURRENCY = "INR" as const
