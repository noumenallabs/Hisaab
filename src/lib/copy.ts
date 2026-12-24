/** Centralized user-facing copy, brand constants, payment defaults, and audit label formatters. */

export const APP_NAME = "Hissaab" as const

export const DEMO_MODE_LABEL = "Demo mode" as const

export const DEMO_MODE_NOTICES = {
  trips:
    "Read-only sample: explore the example trip. Creating trips and recording expenses require a live connection.",
  tripSettings:
    "Demo mode — membership and trip settings are read-only in this preview.",
  activity:
    "Demo mode — live activity updates are unavailable in this preview.",
  overview: "Read-only sample",
} as const

export function formatDemoModeNotice(detail: string): string {
  return `${DEMO_MODE_LABEL} — ${detail}`
}

export const ADMIN_ACCESS_NOTICE =
  "This area is reserved for platform administrators."

export const FALLBACK_ERROR_MESSAGE = "Something went wrong. Please try again."

export const TRIPS_LOAD_ERROR_MESSAGE =
  "We couldn't load your trips right now. Please try again."

export const SERVICE_UNAVAILABLE_MESSAGE =
  "This action is currently unavailable. Please try again later."

export const PAYMENT_METHODS = [
  "UPI",
  "Cash",
  "Bank Transfer",
  "Card",
  "Other",
] as const

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

function normalizeCurrency(currency?: string | null): string {
  return (currency ?? "").trim().toUpperCase()
}

export function getDefaultPaymentMethod(
  currency?: string | null,
): PaymentMethod {
  return normalizeCurrency(currency) === "INR" ? "UPI" : "Bank Transfer"
}

export function getPaymentReferencePlaceholder(
  currency?: string | null,
): string {
  return normalizeCurrency(currency) === "INR"
    ? "e.g. UPI / Transaction ID"
    : "e.g. Transfer reference / Transaction ID"
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  create: "Created",
  update: "Updated",
  soft_delete: "Removed",
  restore: "Restored",
  settle: "Settled",
  join: "Joined",
  role_change: "Role changed",
  remove: "Removed",
  archive: "Archived",
  delete: "Deleted",
}

const AUDIT_FIELD_LABELS: Record<string, string> = {
  amount_minor: "Amount",
  amountMinor: "Amount",
  amount: "Amount",
  expense_date: "Date",
  expenseDate: "Date",
  receipt_path: "Receipt",
  receiptPath: "Receipt",
  deleted_at: "Status",
  deletedAt: "Status",
  user_id: "Member",
  userId: "Member",
  description: "Description",
  currency: "Currency",
  category: "Category",
  notes: "Notes",
  note: "Note",
  payers: "Payers",
  splits: "Splits",
  name: "Name",
  destination: "Destination",
  role: "Role",
  status: "Status",
  payment_method: "Payment method",
  paymentMethod: "Payment method",
  reference: "Reference",
  settled_at: "Payment date",
  settledAt: "Payment date",
  base_currency: "Base currency",
  baseCurrency: "Base currency",
  start_date: "Start date",
  startDate: "Start date",
  end_date: "End date",
  endDate: "End date",
}

function humanizeKey(raw: string): string {
  const spaced = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
  if (!spaced) return ""
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export function formatAuditAction(action: string): string {
  const normalized = (action ?? "").trim().toLowerCase()
  if (!normalized) return "Updated"
  return AUDIT_ACTION_LABELS[normalized] ?? humanizeKey(action)
}

export function formatAuditField(field: string): string {
  const trimmed = (field ?? "").trim()
  if (!trimmed) return ""
  return (
    AUDIT_FIELD_LABELS[trimmed] ??
    AUDIT_FIELD_LABELS[trimmed.toLowerCase()] ??
    humanizeKey(trimmed)
  )
}

export function formatAuditFieldList(fields: readonly string[]): string {
  const labels: string[] = []
  const seen = new Set<string>()
  for (const field of fields) {
    const label = formatAuditField(field)
    if (label && !seen.has(label)) {
      seen.add(label)
      labels.push(label)
    }
  }
  return labels.join(", ")
}
