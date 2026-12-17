import { describe, it, expect, vi, beforeEach } from "vitest"
import {
  fetchFxRate,
  FxLookupError,
  clearFxMemoryCache,
  getLastUsedFxRate,
  saveLastUsedFxRate,
  getLastExpenseCurrency,
  saveLastExpenseCurrency,
  parseFxRateInput,
} from "@/lib/fx"

const rpcMock = vi.fn()
const invokeMock = vi.fn()
let supabaseMock: any = {
  rpc: rpcMock,
  functions: { invoke: invokeMock },
}

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => supabaseMock,
}))

describe("fx rate lookup and caching", () => {
  beforeEach(() => {
    localStorage.clear()
    clearFxMemoryCache()
    rpcMock.mockReset()
    invokeMock.mockReset()
    supabaseMock = {
      rpc: rpcMock,
      functions: { invoke: invokeMock },
    }
  })

  it("returns identity rate 1 for matching currencies without calling RPC", async () => {
    const res = await fetchFxRate("INR", "INR", "2026-08-22")
    expect(res).toEqual({ rate: 1, rateDate: "2026-08-22", source: "identity", cached: true })
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it("fetches from get_fx_rate RPC and serves subsequent lookups from cache", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ rate: 90.5, rate_date: "2026-08-22", source: "er-api", is_exact_date: true }],
      error: null,
    })

    const first = await fetchFxRate("EUR", "INR", "2026-08-22")
    expect(first.rate).toBe(90.5)
    expect(first.cached).toBe(true)
    expect(rpcMock).toHaveBeenCalledTimes(1)

    // Second call hits cache in < 200ms with zero additional RPC calls
    const t0 = performance.now()
    const second = await fetchFxRate("EUR", "INR", "2026-08-22")
    const elapsed = performance.now() - t0
    expect(second.rate).toBe(90.5)
    expect(elapsed).toBeLessThan(200)
    expect(rpcMock).toHaveBeenCalledTimes(1)
    expect(getLastUsedFxRate("EUR", "INR")).toBe(90.5)
  })

  it("falls back to refresh-fx-rates Edge Function when DB cache misses", async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null })
    invokeMock.mockResolvedValueOnce({
      data: { rate: 84.25, rateDate: "2026-08-22", source: "er-api", cached: false },
      error: null,
    })

    const res = await fetchFxRate("USD", "INR", "2026-08-22")
    expect(res.rate).toBe(84.25)
    expect(invokeMock).toHaveBeenCalledWith("refresh-fx-rates", {
      body: { from: "USD", to: "INR", date: "2026-08-22" },
    })
  })

  it("throws FxLookupError carrying last-used fallback rate when provider fails", async () => {
    saveLastUsedFxRate("EUR", "INR", 89.75)
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "network error" } })
    invokeMock.mockRejectedValueOnce(new Error("provider down"))

    await expect(fetchFxRate("EUR", "INR", "2026-08-22")).rejects.toSatisfy((err: unknown) => {
      return err instanceof FxLookupError && err.fallbackRate === 89.75
    })
  })

  it("remembers last used expense currency per trip and validates codes", () => {
    expect(getLastExpenseCurrency("trip-1")).toBeNull()
    saveLastExpenseCurrency("trip-1", "eur")
    expect(getLastExpenseCurrency("trip-1")).toBe("EUR")
    expect(getLastExpenseCurrency("trip-2")).toBeNull()
    saveLastExpenseCurrency("trip-1", "XXX")
    expect(getLastExpenseCurrency("trip-1")).toBe("EUR")
  })

  it("parses valid positive FX rate inputs only", () => {
    expect(parseFxRateInput("90.50")).toBe(90.5)
    expect(parseFxRateInput("0.0067")).toBe(0.0067)
    expect(parseFxRateInput("0")).toBeNull()
    expect(parseFxRateInput("-5")).toBeNull()
    expect(parseFxRateInput("abc")).toBeNull()
    expect(parseFxRateInput("")).toBeNull()
  })
})
