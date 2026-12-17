import { decimalsFor, fromMinor } from "./currency"

export type PayoutHandles = {
  upi_vpa?: string | null
  venmo_handle?: string | null
  paypal_handle?: string | null
}

export type PaymentActionKind = "upi" | "venmo" | "paypal"

export type PaymentAction = {
  kind: PaymentActionKind
  label: string
  paymentMethod: "UPI" | "Venmo" | "PayPal"
  handle: string
  url: string
  external: boolean
  supportsQr: boolean
}

export const UPI_VPA_REGEX = /^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,35}$/
export const VENMO_HANDLE_REGEX = /^[A-Za-z0-9_-]{1,30}$/
export const PAYPAL_HANDLE_REGEX = /^[A-Za-z0-9._-]{1,40}$/

export const UPI_VPA_MAX_LEN = 100
export const VENMO_HANDLE_MAX_LEN = 30
export const PAYPAL_HANDLE_MAX_LEN = 40

export function normalizeUpiVpa(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim()
  return trimmed.length > 0 ? trimmed : null
}

export function normalizeVenmoHandle(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim().replace(/^@+/, "")
  return trimmed.length > 0 ? trimmed : null
}

export function normalizePaypalHandle(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "")
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?paypal\.me\//i, "")
    .replace(/^[@/]+/, "")
    .replace(/\/+$/, "")
  return trimmed.length > 0 ? trimmed : null
}

export function isValidUpiVpa(raw: string | null | undefined): boolean {
  const normalized = normalizeUpiVpa(raw)
  if (!normalized) return true
  return normalized.length >= 5 && normalized.length <= UPI_VPA_MAX_LEN && UPI_VPA_REGEX.test(normalized)
}

export function isValidVenmoHandle(raw: string | null | undefined): boolean {
  const normalized = normalizeVenmoHandle(raw)
  if (!normalized) return true
  return normalized.length <= VENMO_HANDLE_MAX_LEN && VENMO_HANDLE_REGEX.test(normalized)
}

export function isValidPaypalHandle(raw: string | null | undefined): boolean {
  const normalized = normalizePaypalHandle(raw)
  if (!normalized) return true
  return (
    normalized.length <= PAYPAL_HANDLE_MAX_LEN &&
    PAYPAL_HANDLE_REGEX.test(normalized) &&
    !normalized.includes("..")
  )
}

function sanitizeTextParam(value: string | undefined, maxLen: number): string {
  return (value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen)
}

function formatAmountForUrl(amountMinor: number, currency: string): string | null {
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) return null
  const dec = decimalsFor(currency)
  const major = fromMinor(amountMinor, dec)
  return major.toFixed(dec)
}

export function buildUpiDeepLink(opts: {
  vpa: string | null | undefined
  payeeName?: string
  amountMinor: number
  currency: string
  note?: string
}): string | null {
  const currency = (opts.currency || "").toUpperCase()
  if (currency !== "INR") return null

  const vpa = normalizeUpiVpa(opts.vpa)
  if (!vpa || !isValidUpiVpa(vpa)) return null

  const amount = formatAmountForUrl(opts.amountMinor, currency)
  if (!amount) return null

  const payeeName = sanitizeTextParam(opts.payeeName, 60) || "Traveler"
  const note = sanitizeTextParam(opts.note, 80) || "Hissaab trip settlement"

  const params = [
    `pa=${encodeURIComponent(vpa)}`,
    `pn=${encodeURIComponent(payeeName)}`,
    `am=${encodeURIComponent(amount)}`,
    `cu=${encodeURIComponent(currency)}`,
    `tn=${encodeURIComponent(note)}`,
  ]
  return `upi://pay?${params.join("&")}`
}

export function buildVenmoDeepLink(opts: {
  handle: string | null | undefined
  amountMinor: number
  currency: string
  note?: string
}): string | null {
  const currency = (opts.currency || "").toUpperCase()
  if (!currency || currency === "INR") return null

  const handle = normalizeVenmoHandle(opts.handle)
  if (!handle || !isValidVenmoHandle(handle)) return null

  const amount = formatAmountForUrl(opts.amountMinor, currency)
  if (!amount) return null

  const note = sanitizeTextParam(opts.note, 80) || "Hissaab trip settlement"

  const params = [
    "txn=pay",
    `recipients=${encodeURIComponent(handle)}`,
    `amount=${encodeURIComponent(amount)}`,
    `note=${encodeURIComponent(note)}`,
  ]
  return `https://venmo.com/?${params.join("&")}`
}

export function buildPaypalDeepLink(opts: {
  handle: string | null | undefined
  amountMinor: number
  currency: string
}): string | null {
  const currency = (opts.currency || "").toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) return null

  const handle = normalizePaypalHandle(opts.handle)
  if (!handle || !isValidPaypalHandle(handle)) return null

  const amount = formatAmountForUrl(opts.amountMinor, currency)
  if (!amount) return null

  return `https://paypal.me/${encodeURIComponent(handle)}/${encodeURIComponent(`${amount}${currency}`)}`
}

export function getPaymentActionsForTransfer(opts: {
  currency: string
  amountMinor: number
  payeeName?: string
  handles?: PayoutHandles | null
  note?: string
}): PaymentAction[] {
  const { handles } = opts
  if (!handles) return []

  const currency = (opts.currency || "INR").toUpperCase()
  const actions: PaymentAction[] = []

  const upiUrl = buildUpiDeepLink({
    vpa: handles.upi_vpa,
    payeeName: opts.payeeName,
    amountMinor: opts.amountMinor,
    currency,
    note: opts.note,
  })
  if (upiUrl) {
    actions.push({
      kind: "upi",
      label: "Pay now with UPI",
      paymentMethod: "UPI",
      handle: normalizeUpiVpa(handles.upi_vpa)!,
      url: upiUrl,
      external: false,
      supportsQr: true,
    })
  }

  const venmoUrl = buildVenmoDeepLink({
    handle: handles.venmo_handle,
    amountMinor: opts.amountMinor,
    currency,
    note: opts.note,
  })
  if (venmoUrl) {
    actions.push({
      kind: "venmo",
      label: "Pay now with Venmo",
      paymentMethod: "Venmo",
      handle: `@${normalizeVenmoHandle(handles.venmo_handle)!}`,
      url: venmoUrl,
      external: true,
      supportsQr: false,
    })
  }

  const paypalUrl = buildPaypalDeepLink({
    handle: handles.paypal_handle,
    amountMinor: opts.amountMinor,
    currency,
  })
  if (paypalUrl) {
    actions.push({
      kind: "paypal",
      label: "Pay now with PayPal.me",
      paymentMethod: "PayPal",
      handle: `paypal.me/${normalizePaypalHandle(handles.paypal_handle)!}`,
      url: paypalUrl,
      external: true,
      supportsQr: false,
    })
  }

  // Order: for INR -> UPI then PayPal; for USD -> Venmo then PayPal; for other currencies -> PayPal then Venmo.
  if (currency !== "INR" && currency !== "USD") {
    actions.sort((a, b) => {
      const order: Record<PaymentActionKind, number> = { paypal: 0, venmo: 1, upi: 2 }
      return order[a.kind] - order[b.kind]
    })
  }

  return actions
}

export function getPrimaryPaymentLink(opts: {
  currency: string
  amountMinor: number
  payeeName?: string
  handles?: PayoutHandles | null
  note?: string
}): PaymentAction | null {
  return getPaymentActionsForTransfer(opts)[0] ?? null
}

export function hasAnySavedPayoutHandle(handles?: PayoutHandles | null): boolean {
  if (!handles) return false
  return Boolean(
    normalizeUpiVpa(handles.upi_vpa) ||
      normalizeVenmoHandle(handles.venmo_handle) ||
      normalizePaypalHandle(handles.paypal_handle)
  )
}
