import { getSupabase } from "@/lib/supabase"
import { isSupportedCurrency } from "@/lib/currency"

export interface FxRateResult {
  rate: number
  rateDate: string
  source: string
  cached: boolean
}

export class FxLookupError extends Error {
  fallbackRate: number | null
  constructor(message: string, fallbackRate: number | null = null) {
    super(message)
    this.name = "FxLookupError"
    this.fallbackRate = fallbackRate
  }
}

const FX_CACHE_PREFIX = "tripsplit:fx-cache:"
const LAST_RATE_PREFIX = "tripsplit:last-fx-rate:"
const LAST_CURRENCY_PREFIX = "tripsplit:last-currency:"

// In-memory hot cache for sub-millisecond repeated lookups within a session
const memoryCache = new Map<string, FxRateResult>()

function pairDateKey(from: string, to: string, date: string): string {
  return `${from.toUpperCase()}:${to.toUpperCase()}:${date}`
}

function pairKey(from: string, to: string): string {
  return `${from.toUpperCase()}:${to.toUpperCase()}`
}

export function clearFxMemoryCache(): void {
  memoryCache.clear()
}

export function getLastUsedFxRate(from: string, to: string): number | null {
  try {
    const raw = localStorage.getItem(LAST_RATE_PREFIX + pairKey(from, to))
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

export function saveLastUsedFxRate(from: string, to: string, rate: number): void {
  if (!Number.isFinite(rate) || rate <= 0) return
  if (from.toUpperCase() === to.toUpperCase()) return
  try {
    localStorage.setItem(LAST_RATE_PREFIX + pairKey(from, to), String(rate))
  } catch {}
}

export function getLastExpenseCurrency(tripId: string): string | null {
  if (!tripId) return null
  try {
    const raw = localStorage.getItem(LAST_CURRENCY_PREFIX + tripId)
    if (!raw) return null
    const upper = raw.toUpperCase()
    return isSupportedCurrency(upper) ? upper : null
  } catch {
    return null
  }
}

export function saveLastExpenseCurrency(tripId: string, currency: string): void {
  if (!tripId) return
  const upper = currency.toUpperCase()
  if (!isSupportedCurrency(upper)) return
  try {
    localStorage.setItem(LAST_CURRENCY_PREFIX + tripId, upper)
  } catch {}
}

function readLocalCache(key: string): FxRateResult | null {
  const mem = memoryCache.get(key)
  if (mem) return mem
  try {
    const raw = localStorage.getItem(FX_CACHE_PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FxRateResult
    if (parsed && Number.isFinite(parsed.rate) && parsed.rate > 0) {
      memoryCache.set(key, parsed)
      return parsed
    }
  } catch {}
  return null
}

function writeLocalCache(key: string, result: FxRateResult): void {
  memoryCache.set(key, result)
  try {
    localStorage.setItem(FX_CACHE_PREFIX + key, JSON.stringify(result))
  } catch {}
}

export function parseFxRateInput(input: string): number | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num <= 0) return null
  return num
}

/**
 * Fetches an exchange rate (1 `from` = rate `to`) for `date` (YYYY-MM-DD).
 * Lookup order:
 *   1. Identity (rate = 1) when from === to
 *   2. In-memory & localStorage daily cache (< 1ms)
 *   3. Supabase `get_fx_rate` RPC (backed by `public.fx_rates`)
 *   4. Supabase `refresh-fx-rates` Edge Function (on-demand cache fill)
 * Throws `FxLookupError` carrying any last-used fallback rate if unavailable.
 */
export async function fetchFxRate(
  fromCurrency: string,
  toCurrency: string,
  expenseDate: string,
): Promise<FxRateResult> {
  const from = fromCurrency.toUpperCase()
  const to = toCurrency.toUpperCase()
  const date = (expenseDate || new Date().toISOString().slice(0, 10)).slice(0, 10)

  if (from === to) {
    return { rate: 1, rateDate: date, source: "identity", cached: true }
  }

  const key = pairDateKey(from, to, date)
  const cached = readLocalCache(key)
  if (cached) {
    return { ...cached, cached: true }
  }

  const fallback = getLastUsedFxRate(from, to)
  const supabase = getSupabase()
  if (!supabase) {
    throw new FxLookupError(
      "Automatic exchange rates are unavailable offline or in demo mode.",
      fallback,
    )
  }

  // 1. Check cached DB rates via RPC
  try {
    const { data, error } = await (supabase as any).rpc("get_fx_rate", {
      p_from_currency: from,
      p_to_currency: to,
      p_rate_date: date,
    })
    if (!error) {
      const row = Array.isArray(data) ? data[0] : data
      const rateNum = row ? Number(row.rate) : NaN
      if (Number.isFinite(rateNum) && rateNum > 0) {
        const result: FxRateResult = {
          rate: rateNum,
          rateDate: String(row.rate_date ?? date),
          source: String(row.source ?? "auto"),
          cached: true,
        }
        writeLocalCache(key, result)
        saveLastUsedFxRate(from, to, rateNum)
        return result
      }
    }
  } catch {
    // Fall through to Edge Function refresh attempt
  }

  // 2. Attempt on-demand Edge Function refresh if DB cache missed
  try {
    if (supabase.functions && typeof supabase.functions.invoke === "function") {
      const { data, error } = await supabase.functions.invoke("refresh-fx-rates", {
        body: { from, to, date },
      })
      const rateNum = data ? Number((data as any).rate) : NaN
      if (!error && Number.isFinite(rateNum) && rateNum > 0) {
        const result: FxRateResult = {
          rate: rateNum,
          rateDate: String((data as any).rateDate ?? date),
          source: String((data as any).source ?? "auto"),
          cached: Boolean((data as any).cached),
        }
        writeLocalCache(key, result)
        saveLastUsedFxRate(from, to, rateNum)
        return result
      }
    }
  } catch {
    // Fall through to non-blocking fallback error
  }

  throw new FxLookupError(
    "Automatic exchange rates are currently unavailable.",
    fallback,
  )
}
