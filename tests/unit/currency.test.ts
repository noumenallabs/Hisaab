import { describe, it, expect, vi, afterEach } from "vitest"
import { decimalsFor, parseCurrencyInput, formatMinor, toMinor, fromMinor } from "@/lib/currency"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("currency", () => {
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
  it("formatMinor preserves exact Intl.NumberFormat parity across currencies, signs, locales, and non-finite inputs", () => {
    const cases: Array<{ minor: number; code: string; locale?: string; expectedMajor: number; decimals: number }> = [
      { minor: 123456789, code: "INR", locale: "en-IN", expectedMajor: 1234567.89, decimals: 2 },
      { minor: 123456, code: "USD", locale: "en-US", expectedMajor: 1234.56, decimals: 2 },
      { minor: 1000, code: "JPY", locale: "ja-JP", expectedMajor: 1000, decimals: 0 },
      { minor: 98765, code: "EUR", locale: "de-DE", expectedMajor: 987.65, decimals: 2 },
      { minor: -4525, code: "USD", locale: "en-US", expectedMajor: -45.25, decimals: 2 },
      { minor: -500, code: "JPY", locale: "en-US", expectedMajor: -500, decimals: 0 },
      { minor: Number.NaN, code: "INR", locale: "en-IN", expectedMajor: 0, decimals: 2 },
      { minor: Number.POSITIVE_INFINITY, code: "USD", locale: "en-US", expectedMajor: 0, decimals: 2 },
      { minor: Number.NEGATIVE_INFINITY, code: "EUR", locale: "fr-FR", expectedMajor: 0, decimals: 2 },
      { minor: 2500, code: "INR", locale: undefined, expectedMajor: 25, decimals: 2 },
      { minor: 2500, code: "inr", locale: "en-IN", expectedMajor: 25, decimals: 2 },
    ]

    for (const { minor, code, locale, expectedMajor, decimals } of cases) {
      const expected = new Intl.NumberFormat(locale, {
        style: "currency",
        currency: code.toUpperCase(),
        currencyDisplay: "symbol",
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(expectedMajor)
      expect(formatMinor(minor, code, locale)).toBe(expected)
    }

    // Default runtime locale vs explicit locale remain isolated
    expect(formatMinor(123456, "EUR", "de-DE")).not.toBe(formatMinor(123456, "EUR", "en-US"))
  })
  it("formatMinor falls back safely for invalid currency codes and locales without caching errors", async () => {
    vi.resetModules()
    const { formatMinor: freshFormatMinor } = await import("@/lib/currency")
    const spy = vi.spyOn(Intl, "NumberFormat")

    expect(freshFormatMinor(12345, "INVALID", "en-US")).toBe("INVALID 123.45")
    expect(freshFormatMinor(-12345, "INVALID", "en-US")).toBe("-INVALID 123.45")
    expect(freshFormatMinor(12345, "USD", "not_a_valid_locale")).toBe("USD 123.45")

    // Invalid calls throw inside Intl.NumberFormat and are not cached
    expect(spy).toHaveBeenCalledTimes(3)
  })
  it("formatMinor caches Intl.NumberFormat instances for identical arguments", async () => {
    vi.resetModules()
    const { formatMinor: freshFormatMinor } = await import("@/lib/currency")
    const spy = vi.spyOn(Intl, "NumberFormat")

    freshFormatMinor(1000, "INR", "en-IN")
    freshFormatMinor(2500, "INR", "en-IN")
    freshFormatMinor(-500, "inr", "en-IN")
    expect(spy).toHaveBeenCalledTimes(1)

    // Default (undefined) locale is isolated from explicit locale tags
    freshFormatMinor(1000, "INR")
    freshFormatMinor(2000, "INR")
    expect(spy).toHaveBeenCalledTimes(2)

    // Different currency creates a separate cached formatter
    freshFormatMinor(1000, "USD", "en-IN")
    freshFormatMinor(2000, "USD", "en-IN")
    expect(spy).toHaveBeenCalledTimes(3)
  })
  it("formatMinor evicts the oldest cached formatter when cache exceeds 64 entries", async () => {
    vi.resetModules()
    const { formatMinor: freshFormatMinor } = await import("@/lib/currency")
    const spy = vi.spyOn(Intl, "NumberFormat")

    // Fill cache to exact capacity (64 distinct valid BCP 47 locale tags)
    for (let i = 0; i < 64; i++) {
      freshFormatMinor(1000, "USD", `en-x-k${i}`)
    }
    expect(spy).toHaveBeenCalledTimes(64)

    // Reusing the oldest entry is still a cache hit while at capacity
    freshFormatMinor(2000, "USD", "en-x-k0")
    expect(spy).toHaveBeenCalledTimes(64)

    // Inserting the 65th distinct entry evicts the oldest entry (en-x-k0)
    freshFormatMinor(1000, "USD", "en-x-k64")
    expect(spy).toHaveBeenCalledTimes(65)

    // en-x-k0 was evicted and must be reconstructed (which evicts en-x-k1)
    freshFormatMinor(1000, "USD", "en-x-k0")
    expect(spy).toHaveBeenCalledTimes(66)

    // en-x-k2 is still cached
    freshFormatMinor(1000, "USD", "en-x-k2")
    expect(spy).toHaveBeenCalledTimes(66)
  })
  it("formatMinor cached repeated calls stay significantly faster than uncached construction", () => {
    const iterations = 500
    // Warm up
    formatMinor(1000, "INR", "en-IN")

    const uncachedStart = performance.now()
    for (let i = 0; i < iterations; i++) {
      new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        currencyDisplay: "symbol",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(i / 100)
    }
    const uncachedMs = performance.now() - uncachedStart

    const cachedStart = performance.now()
    for (let i = 0; i < iterations; i++) {
      formatMinor(i, "INR", "en-IN")
    }
    const cachedMs = performance.now() - cachedStart

    expect(cachedMs).toBeLessThan(uncachedMs / 3)
  })
  it("toMinor/fromMinor round-trip", () => {
    expect(toMinor(10.005, 2)).toBe(1001)
    expect(fromMinor(1001, 2)).toBeCloseTo(10.01)
  })
})
