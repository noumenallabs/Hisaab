import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useInRouterContext } from "react-router"
import { getSupabase } from "@/lib/supabase"
import { formatMinor, parseCurrencyInput, fromMinor, decimalsFor } from "@/lib/currency"
import { getPaymentActionsForTransfer, type PayoutHandles } from "@/lib/payoutLinks"
import { QrCode } from "@/components/feedback/QrCode"
import { ArrowRight, ExternalLink, QrCode as QrCodeIcon } from "lucide-react"

type PendingPayment = { requestId: string; settledAt: string }
const pendingPayments = new Map<string, PendingPayment>()
const completedPayments = new Set<string>()

function readPending(key: string): PendingPayment | undefined {
  if (completedPayments.has(key)) return undefined
  const memory = pendingPayments.get(key)
  if (memory) return memory
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key) ?? "null")
    if (typeof parsed?.requestId === "string" && typeof parsed?.settledAt === "string") return parsed
  } catch { /* Storage may be unavailable. */ }
  return undefined
}

function savePending(key: string, pending: PendingPayment) {
  completedPayments.delete(key)
  pendingPayments.set(key, pending)
  try { sessionStorage.setItem(key, JSON.stringify(pending)) } catch { /* Keep the in-memory request. */ }
}

function clearPending(key: string) {
  pendingPayments.delete(key)
  completedPayments.add(key)
  try { sessionStorage.removeItem(key) } catch { /* A confirmed payment stays confirmed. */ }
}

export function SettlementDialog({
  open,
  onClose,
  tripId,
  fromId,
  toId,
  fromName,
  toName,
  outstandingMinor,
  currency = "INR",
  defaultNote,
  onSuccess,
  balanceAvailable = true,
  actorId,
  creditorHandles,
  tripName,
}: {
  open: boolean
  onClose: () => void
  tripId: string
  fromId: string
  toId: string
  fromName?: string
  toName?: string
  outstandingMinor: number
  currency?: string
  defaultNote?: string
  onSuccess?: () => void
  balanceAvailable?: boolean
  actorId?: string
  creditorHandles?: PayoutHandles | null
  tripName?: string
}) {
  const baseCurrency = currency
  const dec = decimalsFor(baseCurrency)
  const [err, setErr] = useState<string | null>(null)
  const [amountStr, setAmountStr] = useState(String(fromMinor(outstandingMinor, dec)))
  const [method, setMethod] = useState("UPI")
  const [reference, setReference] = useState("")
  const [note, setNote] = useState(defaultNote ?? "")
  const [submitting, setSubmitting] = useState(false)
  const amountInputRef = useRef<HTMLInputElement>(null)
  const prevFocus = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const submittingRef = useRef(submitting)
  submittingRef.current = submitting
  const inRouter = useInRouterContext()
  const parsedAmountMinor = parseCurrencyInput(amountStr, baseCurrency)
  const amountMinor = parsedAmountMinor ?? 0
  const validPaymentMinor =
    parsedAmountMinor !== null && parsedAmountMinor > 0 && parsedAmountMinor <= outstandingMinor
      ? parsedAmountMinor
      : null

  const paymentActions = useMemo(() => {
    if (!validPaymentMinor || !creditorHandles) return []
    const defaultTxnNote = note.trim() || (tripName ? `${tripName} settlement` : "Hissaab settlement")
    return getPaymentActionsForTransfer({
      currency: baseCurrency,
      amountMinor: validPaymentMinor,
      payeeName: toName,
      handles: creditorHandles,
      note: defaultTxnNote,
    })
  }, [validPaymentMinor, creditorHandles, baseCurrency, toName, note, tripName])

  const upiAction = paymentActions.find((a) => a.kind === "upi") ?? null

  useEffect(() => {
    if (open) {
      setAmountStr(String(fromMinor(outstandingMinor, dec)))
      setErr(null)
      setNote(defaultNote ?? "")
      prevFocus.current = document.activeElement as HTMLElement | null
      setTimeout(() => amountInputRef.current?.focus(), 0)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submittingRef.current) onCloseRef.current()
      if (e.key === "Tab") {
        const dialog = document.getElementById("settle-dialog")
        if (!dialog) return
        const nodes = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
          )
        ).filter((el) => !el.hasAttribute("disabled"))
        if (!nodes.length) return
        const first = nodes[0],
          last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener("keydown", h)
    document.body.style.overflow = "hidden"
    const appRoot = document.getElementById("root")
    if (appRoot) appRoot.setAttribute("aria-hidden", "true")

    return () => {
      window.removeEventListener("keydown", h)
      document.body.style.overflow = ""
      if (appRoot) appRoot.removeAttribute("aria-hidden")
      prevFocus.current?.focus()
    }
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!balanceAvailable || !actorId) return setErr("Current balance is unavailable. Refresh before recording a payment.")
    const minor = parseCurrencyInput(amountStr, baseCurrency)
    if (minor === null || minor <= 0) return setErr(`Enter a valid amount in ${baseCurrency} (e.g. ${dec === 0 ? "1250" : "1250.50"}).`)
    if (minor > outstandingMinor) return setErr(`Amount ${formatMinor(minor, baseCurrency)} exceeds outstanding ${formatMinor(outstandingMinor, baseCurrency)}. Balances may have updated — refresh.`)
    try {
      setSubmitting(true)
      setErr(null)
      const supabase = getSupabase()
      if (!supabase) throw new Error("Connect to record a payment.")
      const requestKey = `hissaab:payment:${JSON.stringify([actorId, tripId, fromId, toId, minor, method, reference.trim(), note.trim()])}`
      const pending = readPending(requestKey) ?? { requestId: crypto.randomUUID(), settledAt: new Date().toISOString() }
      savePending(requestKey, pending)

      const { error } = await supabase.rpc("record_settlement", {
        p_payload: {
          tripId,
          fromUserId: fromId,
          toUserId: toId,
          amountMinor: minor,
          paymentMethod: method.trim() || "UPI",
          reference: reference.trim() || null,
          note: note.trim() || null,
          settledAt: pending.settledAt,
          requestId: pending.requestId,
        }
      })
      if (error) throw error
      clearPending(requestKey)
      onSuccess?.()
      onClose()
    } catch (e: any) {
      // preserve reference/note on BALANCE_CHANGED — don't clear, just surface error
      const { toUserMessage } = await import("@/lib/errors")
      setErr(toUserMessage(e.message ?? e))
    } finally { setSubmitting(false) }
  }
  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settle-title"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
        onClick={() => {
          if (!submitting) onClose()
        }}
        aria-hidden="true"
      />
      <form
        id="settle-dialog"
        onSubmit={submit}
        className="relative w-full border-t sm:border border-hair bg-surface p-6 shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:max-w-md sm:rounded-2xl sm:my-8 animate-in slide-in-from-bottom duration-250 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95"
      >
        {/* Mobile Grab Bar */}
        <div className="sm:hidden -mt-2 mb-4 flex justify-center" aria-hidden="true">
          <div className="h-1.5 w-12 rounded-full bg-hair" />
        </div>

        <h2 id="settle-title" className="text-lg font-bold text-ink">
          Record payment
        </h2>
        <div className="mt-1.5 rounded-xl border border-hair bg-surface-inset/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-ink-soft min-w-0 flex-1">
            <span className="font-bold text-ink truncate">{fromName ?? fromId.slice(0, 8)}</span>
            <ArrowRight size={13} className="text-brand shrink-0" />
            <span className="font-bold text-ink truncate">{toName ?? toId.slice(0, 8)}</span>
          </div>
          <span className="font-mono font-bold text-ink tnum shrink-0">
            Outstanding {formatMinor(outstandingMinor, baseCurrency)}
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <label htmlFor="settle-amount" className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
            Amount ({baseCurrency})
          </label>
          <button
            type="button"
            onClick={() => {
              setAmountStr(String(fromMinor(outstandingMinor, dec)))
              if (err) setErr(null)
            }}
            className="min-h-11 inline-flex items-center text-xs font-bold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-lg px-1 cursor-pointer"
          >
            Full amount: {formatMinor(outstandingMinor, baseCurrency)}
          </button>
        </div>
        <input
          ref={amountInputRef}
          id="settle-amount"
          value={amountStr}
          onChange={(e) => {
            setAmountStr(e.target.value)
            if (err) setErr(null)
          }}
          placeholder={dec === 0 ? "e.g. 1250" : "e.g. 1250.50"}
          className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-3 font-mono text-base font-bold tabular-nums tnum outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          aria-describedby="settle-hint"
          aria-invalid={!!err}
        />
        <p id="settle-hint" className="mt-1 text-xs text-ink-faint">
          Outstanding {formatMinor(outstandingMinor, baseCurrency)} · Recording {formatMinor(amountMinor, baseCurrency)}
        </p>

        {paymentActions.length > 0 ? (
          <div className="mt-3.5 rounded-xl border border-brand/25 bg-brand/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-brand">
                Pay directly
              </span>
              <span className="text-[11px] text-ink-soft">
                Then click Record payment below
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {paymentActions.map((action) => (
                <a
                  key={action.kind}
                  href={action.url}
                  target={action.external ? "_blank" : undefined}
                  rel={action.external ? "noopener noreferrer" : undefined}
                  onClick={() => setMethod(action.paymentMethod)}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                >
                  <span>{action.label}</span>
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              ))}
            </div>

            {upiAction && (
              <div className="flex flex-col sm:flex-row items-center gap-3 rounded-xl border border-hair bg-surface p-3">
                <QrCode
                  value={upiAction.url}
                  size={132}
                  label={`UPI QR code to pay ${toName ?? "creditor"} ${formatMinor(validPaymentMinor!, baseCurrency)}`}
                  className="shrink-0"
                />
                <div className="text-center sm:text-left space-y-1 min-w-0">
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-ink">
                    <QrCodeIcon size={13} className="text-brand shrink-0" />
                    Scan with any UPI app
                  </p>
                  <p className="text-[11px] font-mono text-ink-soft break-all">
                    {upiAction.handle}
                  </p>
                  <p className="text-[11px] text-ink-faint">
                    Pre-filled for {formatMinor(validPaymentMinor!, baseCurrency)}. Updates automatically if you edit the amount.
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs text-ink-soft">
            Send the payment outside the app, then record it here. Partial payments are supported.{" "}
            {inRouter ? (
              <Link
                to="/profile"
                onClick={onClose}
                className="font-semibold text-brand hover:underline"
              >
                Add payout handles in Profile
              </Link>
            ) : (
              <a
                href="/profile"
                className="font-semibold text-brand hover:underline"
              >
                Add payout handles in Profile
              </a>
            )}
            .
          </p>
        )}

        <label htmlFor="settle-method" className="mt-3.5 block text-xs font-bold uppercase tracking-wider text-ink-soft">
          Payment Method
        </label>
        <select
          id="settle-method"
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-3 text-sm font-medium outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
        >
          {["UPI", "Venmo", "PayPal", "Cash", "Bank Transfer", "Card", "Other"].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <label htmlFor="settle-ref" className="mt-3 block text-xs font-semibold text-ink-soft">
          REFERENCE
        </label>
        <input
          id="settle-ref"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="e.g. UPI / Transaction ID"
          className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-3 text-sm text-ink outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
        />
        <label htmlFor="settle-note" className="mt-3 block text-xs font-semibold text-ink-soft">
          NOTE
        </label>
        <textarea
          id="settle-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Optional note..."
          className="mt-1 w-full rounded-xl border border-hair bg-surface px-3 py-3 text-sm text-ink outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
        />
        {!balanceAvailable && <p role="status" className="mt-2 text-sm text-ink-soft">Refreshing the balance. Your payment details are preserved; recording is unavailable until it is current.</p>}
        {err && (
          <p role="alert" className="mt-2 rounded-xl bg-owe-soft px-3 py-2 text-sm font-medium text-owe">
            {err}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl border border-hair px-5 text-sm font-semibold text-ink hover:bg-canvas active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={submitting || !balanceAvailable}
            className="min-h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white disabled:opacity-50 shadow-sm hover:bg-blue-700 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
          >
            Record payment
          </button>
        </div>
      </form>
    </div>,
    document.body
  )
}
