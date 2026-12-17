import { describe, it, expect } from "vitest"
import {
  APP_NAME,
  ADMIN_ACCESS_NOTICE,
  DEMO_MODE_NOTICES,
  FALLBACK_ERROR_MESSAGE,
  PAYMENT_METHODS,
  SERVICE_UNAVAILABLE_MESSAGE,
  TRIPS_LOAD_ERROR_MESSAGE,
  formatAuditAction,
  formatAuditField,
  formatAuditFieldList,
  formatDemoModeNotice,
  getDefaultPaymentMethod,
  getPaymentReferencePlaceholder,
} from "@/lib/copy"

describe("src/lib/copy.ts", () => {
  it("exports canonical brand name and plain-language shared notices", () => {
    expect(APP_NAME).toBe("Hissaab")
    expect(FALLBACK_ERROR_MESSAGE).toBeTruthy()
    expect(TRIPS_LOAD_ERROR_MESSAGE).toBeTruthy()
    expect(SERVICE_UNAVAILABLE_MESSAGE).toBeTruthy()
    expect(ADMIN_ACCESS_NOTICE).not.toMatch(/supabase|is_platform_admin/i)
    expect(DEMO_MODE_NOTICES.trips).not.toMatch(/supabase/i)
    expect(DEMO_MODE_NOTICES.tripSettings).not.toMatch(/supabase/i)
    expect(DEMO_MODE_NOTICES.activity).not.toMatch(/supabase/i)
    expect(formatDemoModeNotice("changes are not saved.")).toBe(
      "Demo mode — changes are not saved.",
    )
  })

  describe("currency-aware payment defaults", () => {
    it("returns UPI and UPI reference placeholder only for INR", () => {
      expect(PAYMENT_METHODS).toContain("UPI")
      expect(PAYMENT_METHODS).toContain("Bank Transfer")

      expect(getDefaultPaymentMethod("INR")).toBe("UPI")
      expect(getDefaultPaymentMethod(" inr ")).toBe("UPI")
      expect(getPaymentReferencePlaceholder("INR")).toMatch(/UPI/i)
    })

    it.each(["EUR", "USD", "GBP", "JPY", "AED", "SGD"])(
      "defaults to Bank Transfer with a non-UPI reference hint for %s",
      (currency) => {
        expect(getDefaultPaymentMethod(currency)).toBe("Bank Transfer")
        const placeholder = getPaymentReferencePlaceholder(currency)
        expect(placeholder).not.toMatch(/UPI/i)
        expect(placeholder.length).toBeGreaterThan(0)
      },
    )

    it("falls back to Bank Transfer when currency is missing or unknown", () => {
      expect(getDefaultPaymentMethod(undefined)).toBe("Bank Transfer")
      expect(getDefaultPaymentMethod(null)).toBe("Bank Transfer")
      expect(getDefaultPaymentMethod("")).toBe("Bank Transfer")
      expect(getPaymentReferencePlaceholder(undefined)).not.toMatch(/UPI/i)
    })
  })

  describe("audit action label formatter", () => {
    it("maps all known audit actions to plain English labels", () => {
      expect(formatAuditAction("create")).toBe("Created")
      expect(formatAuditAction("update")).toBe("Updated")
      expect(formatAuditAction("soft_delete")).toBe("Removed")
      expect(formatAuditAction("restore")).toBe("Restored")
      expect(formatAuditAction("settle")).toBe("Settled")
      expect(formatAuditAction("join")).toBe("Joined")
      expect(formatAuditAction("role_change")).toBe("Role changed")
      expect(formatAuditAction("remove")).toBe("Removed")
      expect(formatAuditAction("archive")).toBe("Archived")
    })

    it("handles mixed-case and unmapped action keys safely", () => {
      expect(formatAuditAction("SOFT_DELETE")).toBe("Removed")
      expect(formatAuditAction("custom_action_key")).toBe("Custom action key")
      expect(formatAuditAction("tripReopened")).toBe("Trip reopened")
      expect(formatAuditAction("")).toBe("Updated")
    })
  })

  describe("audit field key formatter", () => {
    it("maps snake_case and camelCase database field keys to human-readable labels", () => {
      expect(formatAuditField("amount_minor")).toBe("Amount")
      expect(formatAuditField("amountMinor")).toBe("Amount")
      expect(formatAuditField("expense_date")).toBe("Date")
      expect(formatAuditField("expenseDate")).toBe("Date")
      expect(formatAuditField("receipt_path")).toBe("Receipt")
      expect(formatAuditField("receiptPath")).toBe("Receipt")
      expect(formatAuditField("deleted_at")).toBe("Status")
      expect(formatAuditField("user_id")).toBe("Member")
      expect(formatAuditField("description")).toBe("Description")
      expect(formatAuditField("paymentMethod")).toBe("Payment method")
      expect(formatAuditField("payment_method")).toBe("Payment method")
    })

    it("humanizes unmapped camelCase and snake_case keys safely", () => {
      expect(formatAuditField("custom_field_name")).toBe("Custom field name")
      expect(formatAuditField("exchangeRateApplied")).toBe(
        "Exchange rate applied",
      )
      expect(formatAuditField("")).toBe("")
    })

    it("formats and deduplicates field lists", () => {
      expect(
        formatAuditFieldList([
          "amount_minor",
          "amountMinor",
          "expenseDate",
          "receiptPath",
        ]),
      ).toBe("Amount, Date, Receipt")
    })
  })
})
