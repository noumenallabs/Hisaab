/** Canonical currency helpers — spec §3.3, §5.9, §6.1
 * Single source of truth for minor ↔ major conversion, FX conversion, and locale-aware formatting.
 * DB truth: public.currency_metadata (0, 2, and 3 decimal minor units).
 * Never ask user for minor; UI displays major only.
 */

export interface CurrencyInfo {
  code: string
  name: string
  symbol: string
  decimals: 0 | 2 | 3
  flag: string
}

export const CURRENCY_CATALOG: readonly CurrencyInfo[] = [
  // Core currencies (originally supported)
  { code: "INR", name: "Indian Rupee", symbol: "₹", decimals: 2, flag: "🇮🇳" },
  { code: "USD", name: "US Dollar", symbol: "$", decimals: 2, flag: "🇺🇸" },
  { code: "EUR", name: "Euro", symbol: "€", decimals: 2, flag: "🇪🇺" },
  { code: "GBP", name: "British Pound", symbol: "£", decimals: 2, flag: "🇬🇧" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", decimals: 0, flag: "🇯🇵" },
  { code: "AED", name: "UAE Dirham", symbol: "AED", decimals: 2, flag: "🇦🇪" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", decimals: 2, flag: "🇸🇬" },
  // Major international travel currencies (2 decimals)
  { code: "AUD", name: "Australian Dollar", symbol: "A$", decimals: 2, flag: "🇦🇺" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$", decimals: 2, flag: "🇨🇦" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", decimals: 2, flag: "🇨🇭" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥", decimals: 2, flag: "🇨🇳" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", decimals: 2, flag: "🇭🇰" },
  { code: "THB", name: "Thai Baht", symbol: "฿", decimals: 2, flag: "🇹🇭" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM", decimals: 2, flag: "🇲🇾" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$", decimals: 2, flag: "🇳🇿" },
  { code: "SEK", name: "Swedish Krona", symbol: "kr", decimals: 2, flag: "🇸🇪" },
  { code: "NOK", name: "Norwegian Krone", symbol: "kr", decimals: 2, flag: "🇳🇴" },
  { code: "DKK", name: "Danish Krone", symbol: "kr", decimals: 2, flag: "🇩🇰" },
  { code: "MXN", name: "Mexican Peso", symbol: "MX$", decimals: 2, flag: "🇲🇽" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$", decimals: 2, flag: "🇧🇷" },
  { code: "ZAR", name: "South African Rand", symbol: "R", decimals: 2, flag: "🇿🇦" },
  { code: "TRY", name: "Turkish Lira", symbol: "₺", decimals: 2, flag: "🇹🇷" },
  { code: "PHP", name: "Philippine Peso", symbol: "₱", decimals: 2, flag: "🇵🇭" },
  { code: "TWD", name: "New Taiwan Dollar", symbol: "NT$", decimals: 2, flag: "🇹🇼" },
  { code: "PLN", name: "Polish Zloty", symbol: "zł", decimals: 2, flag: "🇵🇱" },
  { code: "CZK", name: "Czech Koruna", symbol: "Kč", decimals: 2, flag: "🇨🇿" },
  { code: "HUF", name: "Hungarian Forint", symbol: "Ft", decimals: 2, flag: "🇭🇺" },
  { code: "ILS", name: "Israeli New Shekel", symbol: "₪", decimals: 2, flag: "🇮🇱" },
  { code: "SAR", name: "Saudi Riyal", symbol: "SAR", decimals: 2, flag: "🇸🇦" },
  { code: "QAR", name: "Qatari Riyal", symbol: "QAR", decimals: 2, flag: "🇶🇦" },
  { code: "LKR", name: "Sri Lankan Rupee", symbol: "Rs", decimals: 2, flag: "🇱🇰" },
  { code: "NPR", name: "Nepalese Rupee", symbol: "Rs", decimals: 2, flag: "🇳🇵" },
  { code: "EGP", name: "Egyptian Pound", symbol: "E£", decimals: 2, flag: "🇪🇬" },
  // Zero-decimal travel currencies
  { code: "KRW", name: "South Korean Won", symbol: "₩", decimals: 0, flag: "🇰🇷" },
  { code: "VND", name: "Vietnamese Dong", symbol: "₫", decimals: 0, flag: "🇻🇳" },
  { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp", decimals: 0, flag: "🇮🇩" },
  // Three-decimal currencies
  { code: "KWD", name: "Kuwaiti Dinar", symbol: "KD", decimals: 3, flag: "🇰🇼" },
  { code: "BHD", name: "Bahraini Dinar", symbol: "BD", decimals: 3, flag: "🇧🇭" },
  { code: "OMR", name: "Omani Rial", symbol: "OMR", decimals: 3, flag: "🇴🇲" },
  { code: "JOD", name: "Jordanian Dinar", symbol: "JD", decimals: 3, flag: "🇯🇴" },
] as const

const CURRENCY_BY_CODE = new Map<string, CurrencyInfo>(
  CURRENCY_CATALOG.map((c) => [c.code, c]),
)

export const CURRENCY_DECIMALS: Record<string, number> = Object.fromEntries(
  CURRENCY_CATALOG.map((c) => [c.code, c.decimals]),
)

export function getCurrencyInfo(code: string): CurrencyInfo | undefined {
  return CURRENCY_BY_CODE.get(code?.toUpperCase() ?? "")
}

export function isSupportedCurrency(code: string): boolean {
  return CURRENCY_BY_CODE.has(code?.toUpperCase() ?? "")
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

/**
 * Convert an integer minor amount in `originalCurrency` to integer minor units
 * in `baseCurrency` using major-unit exchange rate (1 originalCurrency = fxRate baseCurrency).
 */
export function convertMinorAmount(
  originalMinor: number,
  originalCurrency: string,
  baseCurrency: string,
  fxRate: number,
): number {
  if (!Number.isFinite(originalMinor) || !Number.isFinite(fxRate) || fxRate <= 0) {
    return 0
  }
  const origCode = originalCurrency.toUpperCase()
  const baseCode = baseCurrency.toUpperCase()
  if (origCode === baseCode) {
    return Math.round(originalMinor)
  }
  const origDec = decimalsFor(origCode)
  const baseDec = decimalsFor(baseCode)
  const originalMajor = originalMinor / Math.pow(10, origDec)
  const baseMajor = originalMajor * fxRate
  return Math.round(baseMajor * Math.pow(10, baseDec))
}

export function formatFxRate(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return ""
  if (rate >= 100) return Number(rate.toFixed(4)).toString()
  if (rate >= 1) return Number(rate.toFixed(4)).toString()
  return Number(rate.toFixed(6)).toString()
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

export function formatMinor(
  minor: number,
  code: string,
  locale?: string
): string {
  const safeMinor = Number.isFinite(minor) ? minor : 0
  const currency = (code || "INR").toUpperCase()
  const decimals = decimalsFor(currency)
  const major = fromMinor(safeMinor, decimals)
  try {
    return new Intl.NumberFormat(locale ?? undefined, {
      style: "currency",
      currency,
      currencyDisplay: "symbol",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(major)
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
