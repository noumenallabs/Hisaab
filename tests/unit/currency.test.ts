import { describe, it, expect, vi, afterEach } from "vitest"
import { decimalsFor, parseCurrencyInput, formatMinor, toMinor, fromMinor } from "@/lib/currency"

describe("currency", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("decimalsFor JPY 0 others 2", () => {
    expect(decimalsFor("JPY")).toBe(0)
    expect(decimalsFor("jpy")).toBe(0)
    expect(decimalsFor("INR")).toBe(2)
    expect(decimalsFor("USD")).toBe(2)
    expect(decimalsFor("AED")).toBe(2)
    expect(decimalsFor("UNKNOWN")).toBe(2)
  })
  it("parseCurrencyInput major to minor", () => {
    expect(parseCurrencyInput("10.00", "INR")).toBe(1000)
    expect(parseCurrencyInput("10", "JPY")).toBe(10)
    expect(parseCurrencyInput("10.5", "JPY")).toBeNull() // JPY 0 decimals rejects fraction
    expect(parseCurrencyInput("1,250.50", "INR")).toBe(125050)
  })
  it("validates grouping and keeps minor units safe", () => {
    expect(parseCurrencyInput("12,34,567.89", "INR")).toBe(123456789)
    expect(parseCurrencyInput("1,23,45.67", "INR")).toBeNull()
    expect(parseCurrencyInput("1,234,567.89", "USD")).toBe(123456789)
    expect(parseCurrencyInput("1,23,456.78", "USD")).toBeNull()
    expect(parseCurrencyInput("90071992547409.92", "USD")).toBeNull()
    expect(parseCurrencyInput("0.29", "USD")).toBe(29)
    expect(parseCurrencyInput(".5", "USD")).toBe(50)
    expect(parseCurrencyInput(".", "USD")).toBeNull()
  })
  it("formatMinor major display", () => {
    // 1000 minor INR = 10.00 major
    const s = formatMinor(1000, "INR", "en-IN")
    expect(s).toMatch(/10\.00/)
    expect(s).toMatch(/₹|INR/)
    const jpy = formatMinor(1000, "JPY", "en-JP")
    expect(jpy).toMatch(/1,000/)
    expect(jpy).not.toMatch(/1,000\.00/)
  })
  it("formatMinor matches Intl.NumberFormat output across currencies, locales, signs, and edge inputs", () => {
    const expected = (major: number, currency: string, decimals: number, locale?: string) =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        currencyDisplay: "symbol",
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(major)

    expect(formatMinor(12345678, "INR", "en-IN")).toBe(expected(123456.78, "INR", 2, "en-IN"))
    expect(formatMinor(1500, "JPY", "ja-JP")).toBe(expected(1500, "JPY", 0, "ja-JP"))
    expect(formatMinor(25050, "USD", "en-US")).toBe(expected(250.5, "USD", 2, "en-US"))
    expect(formatMinor(-4250, "USD", "en-US")).toBe(expected(-42.5, "USD", 2, "en-US"))
    expect(formatMinor(-12345, "INR", "en-IN")).toBe(expected(-123.45, "INR", 2, "en-IN"))
    expect(formatMinor(NaN, "INR", "en-IN")).toBe(expected(0, "INR", 2, "en-IN"))
    expect(formatMinor(Infinity, "USD", "en-US")).toBe(expected(0, "USD", 2, "en-US"))
    expect(formatMinor(-Infinity, "JPY", "en-US")).toBe(expected(0, "JPY", 0, "en-US"))
    expect(formatMinor(1000, "", "en-IN")).toBe(expected(10, "INR", 2, "en-IN"))
    expect(formatMinor(1000, "inr", "en-IN")).toBe(expected(10, "INR", 2, "en-IN"))
    expect(formatMinor(1000, "USD")).toBe(expected(10, "USD", 2, undefined))

    // Invalid currency falls back to toLocaleString
    expect(formatMinor(12345, "INVALID_CUR")).toBe("INVALID_CUR 123.45")
    expect(formatMinor(-12345, "INVALID_CUR")).toBe("-INVALID_CUR 123.45")
    // Empty locale string throws in Intl.NumberFormat and falls back cleanly
    expect(formatMinor(12345, "INR", "")).toBe("INR 123.45")
  })
  it("reuses a single Intl.NumberFormat instance for repeated calls with the same currency and locale", async () => {
    vi.resetModules()
    const { formatMinor: freshFormatMinor } = await import("@/lib/currency")
    const spy = vi.spyOn(Intl, "NumberFormat")

    const first = freshFormatMinor(1000, "INR", "en-IN")
    const second = freshFormatMinor(250050, "INR", "en-IN")
    const third = freshFormatMinor(999999, "inr", "en-IN")
    const fourth = freshFormatMinor(500, "", "en-IN")

    expect(spy).toHaveBeenCalledTimes(1)
    expect(first).toMatch(/10\.00/)
    expect(second).toMatch(/2,500\.50/)
    expect(third).toMatch(/9,999\.99/)
    expect(fourth).toMatch(/5\.00/)

    // Distinct locale or currency constructs a new formatter once each
    freshFormatMinor(1000, "INR")
    freshFormatMinor(2000, "INR")
    expect(spy).toHaveBeenCalledTimes(2)

    freshFormatMinor(1000, "JPY", "en-JP")
    freshFormatMinor(2000, "JPY", "en-JP")
    expect(spy).toHaveBeenCalledTimes(3)

    // Explicit empty locale stays distinct from undefined default locale and is not cached
    expect(freshFormatMinor(1000, "INR", "")).toBe("INR 10.00")
    expect(freshFormatMinor(1000, "INR", "")).toBe("INR 10.00")
    expect(spy).toHaveBeenCalledTimes(5)

    // Invalid currency codes are not cached and continue to fall back
    expect(freshFormatMinor(1000, "NOT_A_CURRENCY")).toBe("NOT_A_CURRENCY 10.00")
    expect(freshFormatMinor(2000, "NOT_A_CURRENCY")).toBe("NOT_A_CURRENCY 20.00")
    expect(spy).toHaveBeenCalledTimes(7)
  })
  it("evicts the oldest cached formatter when exceeding the cache cap", async () => {
    vi.resetModules()
    const { formatMinor: freshFormatMinor } = await import("@/lib/currency")
    const spy = vi.spyOn(Intl, "NumberFormat")

    // Populate 64 distinct valid BCP 47 locale entries
    for (let i = 0; i < 64; i++) {
      freshFormatMinor(1000, "USD", `en-x-t${i}`)
    }
    expect(spy).toHaveBeenCalledTimes(64)

    // Cache hit for oldest entry before eviction
    freshFormatMinor(2000, "USD", "en-x-t0")
    expect(spy).toHaveBeenCalledTimes(64)

    // 65th distinct entry evicts en-x-t0
    freshFormatMinor(1000, "USD", "en-x-t64")
    expect(spy).toHaveBeenCalledTimes(65)

    // en-x-t1 is still cached
    freshFormatMinor(2000, "USD", "en-x-t1")
    expect(spy).toHaveBeenCalledTimes(65)

    // en-x-t0 was evicted and must be reconstructed
    freshFormatMinor(2000, "USD", "en-x-t0")
    expect(spy).toHaveBeenCalledTimes(66)
  })
  it("toMinor/fromMinor round-trip", () => {
    expect(toMinor(10.005, 2)).toBe(1001)
    expect(fromMinor(1001, 2)).toBeCloseTo(10.01)
  })
})
