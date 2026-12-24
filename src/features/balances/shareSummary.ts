import { formatMinor } from "@/lib/currency"

export type ShareTransferItem = {
  fromName: string
  toName: string
  amountMinor: number
}

export type TripShareOptions = {
  tripName: string
  currency: string
  totalMinor: number
  expenseCount: number
  transfers: ShareTransferItem[]
  tripUrl: string
}

export function generateTripShareText(opts: TripShareOptions): string {
  const { tripName, currency, totalMinor, expenseCount, transfers, tripUrl } = opts
  const formattedTotal = formatMinor(totalMinor, currency)

  let text = `✈️ *${tripName}* — Settlement Summary\n`
  text += `📊 Total Spent: ${formattedTotal} (${expenseCount} ${expenseCount === 1 ? "expense" : "expenses"})\n\n`

  if (transfers.length === 0) {
    text += `🎉 All balances are settled up! No transfers needed.\n\n`
  } else {
    text += `💰 *Settlement Plan (Minimum Transfers):*\n`
    for (const t of transfers) {
      const amt = formatMinor(t.amountMinor, currency)
      text += `👉 *${t.fromName}* pays *${t.toName}*: ${amt}\n`
    }
    text += `\n`
  }

  text += `🔗 View full ledger on Hissaab: ${tripUrl}`
  return text
}

export type DebtorReminderOptions = {
  fromName: string
  toName: string
  amountMinor: number
  currency: string
  tripName: string
  tripUrl: string
  paymentLink?: string | null
  paymentLabel?: string | null
  upiVpa?: string | null
}

export function generateDebtorReminderText(opts: DebtorReminderOptions): string {
  const { fromName, toName, amountMinor, currency, tripName, tripUrl, paymentLink, upiVpa } = opts
  const formattedAmount = formatMinor(amountMinor, currency)
  const lines = [
    `Hi ${fromName}, friendly reminder from *${tripName}*: you owe *${toName}* *${formattedAmount}*.`,
  ]
  if (paymentLink) {
    lines.push(`💳 Pay now: ${paymentLink}`)
  }
  if (upiVpa && currency.toUpperCase() === "INR") {
    lines.push(`UPI ID: ${upiVpa}`)
  }
  lines.push(`🔗 Trip balances: ${tripUrl}`)
  return lines.join("\n")
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

async function copyTextFallback(text: string): Promise<"copied"> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return "copied"
  }
  const ta = document.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.style.position = "fixed"
  ta.style.opacity = "0"
  document.body.appendChild(ta)
  ta.select()
  document.execCommand("copy")
  ta.remove()
  return "copied"
}

export async function shareDebtorReminder(opts: DebtorReminderOptions): Promise<"shared" | "copied"> {
  const text = generateDebtorReminderText(opts)
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({
        title: `${opts.tripName} — Payment reminder`,
        text,
      })
      return "shared"
    } catch (err: any) {
      if (err?.name === "AbortError") return "shared"
    }
  }
  return copyTextFallback(text)
}

export async function shareTripSummary(opts: TripShareOptions): Promise<"shared" | "copied"> {
  const text = generateTripShareText(opts)
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({
        title: `${opts.tripName} — Settlement Summary`,
        text: text,
      })
      return "shared"
    } catch (err: any) {
      // User cancelled share sheet or share failed -> fallback to clipboard
      if (err.name === "AbortError") return "shared"
    }
  }

  // Fallback: clipboard
  return copyTextFallback(text)
}
