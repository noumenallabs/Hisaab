import { describe, it, expect } from "vitest"
import { decimalsFor, parseCurrencyInput, formatMinor, toMinor, fromMinor, CURRENCY_CATALOG, convertMinorAmount } from "@/lib/currency"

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
  it("toMinor/fromMinor round-trip", () => {
    expect(toMinor(10.005, 2)).toBe(1001)
    expect(fromMinor(1001, 2)).toBeCloseTo(10.01)
  })
  it("supports at least 30 international currencies across 0, 2, and 3 decimals", () => {
    expect(CURRENCY_CATALOG.length).toBeGreaterThanOrEqual(30)
    expect(decimalsFor("JPY")).toBe(0)
    expect(decimalsFor("KRW")).toBe(0)
    expect(decimalsFor("VND")).toBe(0)
    expect(decimalsFor("KWD")).toBe(3)
    expect(decimalsFor("BHD")).toBe(3)
    expect(decimalsFor("OMR")).toBe(3)
    expect(decimalsFor("JOD")).toBe(3)
    expect(parseCurrencyInput("10.500", "KWD")).toBe(10500)
    expect(parseCurrencyInput("10.5005", "KWD")).toBeNull()
    expect(formatMinor(10500, "KWD", "en-US")).toMatch(/10\.500/)
  })
  it("converts minor units accurately across differing decimal scales", () => {
    // 45.00 EUR -> INR at 90.50 = 4072.50 INR (407250 minor)
    expect(convertMinorAmount(4500, "EUR", "INR", 90.5)).toBe(407250)
    // 1000 JPY (0 dec) -> USD (2 dec) at 0.0067 = 6.70 USD (670 minor)
    expect(convertMinorAmount(1000, "JPY", "USD", 0.0067)).toBe(670)
    // 10.500 KWD (3 dec) -> INR (2 dec) at 272.50 = 2861.25 INR (286125 minor)
    expect(convertMinorAmount(10500, "KWD", "INR", 272.5)).toBe(286125)
    // 50.00 USD (2 dec) -> JPY (0 dec) at 150 = 7500 JPY (7500 minor)
    expect(convertMinorAmount(5000, "USD", "JPY", 150)).toBe(7500)
    // Same currency returns exact original minor
    expect(convertMinorAmount(1234, "INR", "INR", 1)).toBe(1234)
  })
})
