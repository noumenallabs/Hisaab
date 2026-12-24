import { describe, it, expect, vi, afterEach } from "vitest"
import {
  normalizeUpiVpa,
  normalizeVenmoHandle,
  normalizePaypalHandle,
  isValidUpiVpa,
  isValidVenmoHandle,
  isValidPaypalHandle,
  buildUpiDeepLink,
  buildVenmoDeepLink,
  buildPaypalDeepLink,
  getPaymentActionsForTransfer,
  getPrimaryPaymentLink,
} from "@/lib/payoutLinks"
import {
  generateDebtorReminderText,
  buildWhatsAppUrl,
  shareDebtorReminder,
} from "@/features/balances/shareSummary"

describe("payout handle normalization and validation", () => {
  it("normalizes and validates UPI VPA handles", () => {
    expect(normalizeUpiVpa("  arun.menon@okaxis  ")).toBe("arun.menon@okaxis")
    expect(normalizeUpiVpa("   ")).toBeNull()
    expect(isValidUpiVpa("arun.menon@okaxis")).toBe(true)
    expect(isValidUpiVpa("user_123@ybl")).toBe(true)
    expect(isValidUpiVpa("")).toBe(true) // optional
    expect(isValidUpiVpa("invalid-no-at")).toBe(false)
    expect(isValidUpiVpa("a@b")).toBe(false)
    expect(isValidUpiVpa("user@upi&am=1")).toBe(false)
    expect(isValidUpiVpa("user @okaxis")).toBe(false)
  })

  it("normalizes and validates Venmo usernames", () => {
    expect(normalizeVenmoHandle(" @alex-morgan ")).toBe("alex-morgan")
    expect(normalizeVenmoHandle("")).toBeNull()
    expect(isValidVenmoHandle("@alex_morgan-99")).toBe(true)
    expect(isValidVenmoHandle("alex?txn=charge")).toBe(false)
    expect(isValidVenmoHandle("a".repeat(31))).toBe(false)
  })

  it("normalizes and validates PayPal.me handles", () => {
    expect(normalizePaypalHandle("https://paypal.me/alexmorgan/")).toBe("alexmorgan")
    expect(normalizePaypalHandle("www.paypal.me/alex.morgan")).toBe("alex.morgan")
    expect(normalizePaypalHandle("@alexmorgan")).toBe("alexmorgan")
    expect(isValidPaypalHandle("alex.morgan")).toBe(true)
    expect(isValidPaypalHandle("../evil")).toBe(false)
    expect(isValidPaypalHandle("alex/extra")).toBe(false)
    expect(isValidPaypalHandle("a".repeat(41))).toBe(false)
  })
})

describe("currency-aware payment deep links", () => {
  it("builds a properly URI-encoded upi://pay link for INR", () => {
    const url = buildUpiDeepLink({
      vpa: "arun.menon@okaxis",
      payeeName: "Arun Menon & Co",
      amountMinor: 125050,
      currency: "INR",
      note: "Goa Trip 2026 #1",
    })
    expect(url).toBe(
      "upi://pay?pa=arun.menon%40okaxis&pn=Arun%20Menon%20%26%20Co&am=1250.50&cu=INR&tn=Goa%20Trip%202026%20%231"
    )
  })

  it("returns null for UPI links on non-INR currencies or invalid amounts", () => {
    expect(buildUpiDeepLink({ vpa: "arun@okaxis", amountMinor: 5000, currency: "USD" })).toBeNull()
    expect(buildUpiDeepLink({ vpa: "arun@okaxis", amountMinor: 0, currency: "INR" })).toBeNull()
    expect(buildUpiDeepLink({ vpa: "bad-vpa", amountMinor: 5000, currency: "INR" })).toBeNull()
  })

  it("builds pre-filled Venmo and PayPal.me links for USD and other currencies", () => {
    const venmo = buildVenmoDeepLink({
      handle: "@alex-morgan",
      amountMinor: 4250,
      currency: "USD",
      note: "Dinner & drinks",
    })
    expect(venmo).toBe("https://venmo.com/?txn=pay&recipients=alex-morgan&amount=42.50&note=Dinner%20%26%20drinks")

    const paypalEur = buildPaypalDeepLink({
      handle: "https://paypal.me/alexmorgan/",
      amountMinor: 7500,
      currency: "EUR",
    })
    expect(paypalEur).toBe("https://paypal.me/alexmorgan/75.00EUR")

    const paypalJpy = buildPaypalDeepLink({
      handle: "kenji",
      amountMinor: 12000,
      currency: "JPY",
    })
    expect(paypalJpy).toBe("https://paypal.me/kenji/12000JPY")
  })

  it("orders payment actions by currency", () => {
    const handles = {
      upi_vpa: "arun@okaxis",
      venmo_handle: "arun-v",
      paypal_handle: "arunp",
    }

    const inrActions = getPaymentActionsForTransfer({
      currency: "INR",
      amountMinor: 50000,
      payeeName: "Arun",
      handles,
    })
    expect(inrActions.map((a) => a.kind)).toEqual(["upi", "paypal"])

    const usdActions = getPaymentActionsForTransfer({
      currency: "USD",
      amountMinor: 5000,
      payeeName: "Arun",
      handles,
    })
    expect(usdActions.map((a) => a.kind)).toEqual(["venmo", "paypal"])

    const eurPrimary = getPrimaryPaymentLink({
      currency: "EUR",
      amountMinor: 5000,
      payeeName: "Arun",
      handles,
    })
    expect(eurPrimary?.kind).toBe("paypal")
  })
})

describe("per-debtor reminder text and sharing", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("formats a concise per-debtor reminder with saved payment link", () => {
    const text = generateDebtorReminderText({
      fromName: "Rahul",
      toName: "Viru",
      amountMinor: 345000,
      currency: "INR",
      tripName: "Goa Weekend",
      tripUrl: "https://hissaab.app/trips/goa/balances",
      paymentLink: "upi://pay?pa=viru%40okaxis&pn=Viru&am=3450.00&cu=INR&tn=Goa%20Weekend",
      upiVpa: "viru@okaxis",
    })

    expect(text).toContain("Rahul")
    expect(text).toContain("Viru")
    expect(text).toContain("Goa Weekend")
    expect(text).toContain("₹3,450.00")
    expect(text).toContain("upi://pay?pa=viru%40okaxis")
    expect(text).toContain("UPI ID: viru@okaxis")
    expect(text).toContain("https://hissaab.app/trips/goa/balances")
    expect(buildWhatsAppUrl(text)).toMatch(/^https:\/\/wa\.me\/\?text=/)
  })

  it("formats a reminder cleanly when creditor has no saved payment link", () => {
    const text = generateDebtorReminderText({
      fromName: "Sam",
      toName: "Alex",
      amountMinor: 2500,
      currency: "USD",
      tripName: "NYC Trip",
      tripUrl: "https://hissaab.app/trips/nyc/balances",
      paymentLink: null,
    })

    expect(text).toContain("Sam")
    expect(text).toContain("Alex")
    expect(text).toContain("$25.00")
    expect(text).not.toContain("Pay now:")
    expect(text).toContain("https://hissaab.app/trips/nyc/balances")
  })

  it("shares via Web Share API when available and falls back to clipboard otherwise", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "share", { value: shareMock, configurable: true })

    const res1 = await shareDebtorReminder({
      fromName: "Sam",
      toName: "Alex",
      amountMinor: 2500,
      currency: "USD",
      tripName: "NYC Trip",
      tripUrl: "https://hissaab.app/trips/nyc/balances",
    })
    expect(res1).toBe("shared")
    expect(shareMock).toHaveBeenCalledTimes(1)

    Object.defineProperty(navigator, "share", { value: undefined, configurable: true })
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    const res2 = await shareDebtorReminder({
      fromName: "Sam",
      toName: "Alex",
      amountMinor: 2500,
      currency: "USD",
      tripName: "NYC Trip",
      tripUrl: "https://hissaab.app/trips/nyc/balances",
    })
    expect(res2).toBe("copied")
    expect(writeTextMock).toHaveBeenCalledTimes(1)
  })
})
