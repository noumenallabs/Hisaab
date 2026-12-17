import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Link } from "react-router"
import {
  type DebtorReminderOptions,
  buildWhatsAppUrl,
  generateDebtorReminderText,
  shareDebtorReminder,
} from "./shareSummary"
import { formatMinor } from "@/lib/currency"
import { useToast } from "@/components/feedback/ToastProvider"
import { Bell, Check, Copy, MessageCircle, Share2, X } from "lucide-react"

export function ReminderModal({
  open,
  onClose,
  opts,
  isCreditorSelf,
}: {
  open: boolean
  onClose: () => void
  opts: DebtorReminderOptions
  isCreditorSelf?: boolean
}) {
  const { toast } = useToast()
  const [copied, setCopied] = useState(false)
  const prevFocus = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) {
      setCopied(false)
      return
    }
    prevFocus.current = document.activeElement as HTMLElement | null

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current()
      if (e.key === "Tab") {
        const dialog = document.getElementById("reminder-dialog")
        if (!dialog) return
        const nodes = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
          )
        ).filter((el) => !el.hasAttribute("disabled"))
        if (!nodes.length) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener("keydown", handleKey)
    document.body.style.overflow = "hidden"
    const appRoot = document.getElementById("root")
    if (appRoot) appRoot.setAttribute("aria-hidden", "true")

    return () => {
      window.removeEventListener("keydown", handleKey)
      document.body.style.overflow = ""
      if (appRoot) appRoot.removeAttribute("aria-hidden")
      prevFocus.current?.focus()
    }
  }, [open])

  if (!open) return null

  const reminderText = generateDebtorReminderText(opts)
  const hasNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function"

  function handleWhatsApp() {
    window.open(buildWhatsAppUrl(reminderText), "_blank", "noopener,noreferrer")
  }

  async function handleShare() {
    try {
      const res = await shareDebtorReminder(opts)
      if (res === "shared") {
        toast("Reminder shared!", "success")
      } else {
        setCopied(true)
        toast("Reminder copied to clipboard!", "success")
        setTimeout(() => setCopied(false), 2500)
      }
    } catch {
      toast("Failed to share reminder", "error")
    }
  }

  async function handleCopy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reminderText)
      } else {
        const ta = document.createElement("textarea")
        ta.value = reminderText
        ta.setAttribute("readonly", "")
        ta.style.position = "fixed"
        ta.style.opacity = "0"
        document.body.appendChild(ta)
        ta.select()
        document.execCommand("copy")
        ta.remove()
      }
      setCopied(true)
      toast("Reminder copied to clipboard!", "success")
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast("Failed to copy reminder", "error")
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 overflow-y-auto"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        id="reminder-dialog"
        className="relative w-full border-t sm:border border-hair bg-surface p-6 shadow-2xl space-y-4 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:max-w-md sm:rounded-2xl sm:my-8 animate-in slide-in-from-bottom duration-250 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95"
      >
        <div className="sm:hidden -mt-2 mb-2 flex justify-center" aria-hidden="true">
          <div className="h-1.5 w-12 rounded-full bg-hair" />
        </div>

        <div className="flex items-center justify-between border-b border-hair/50 pb-3">
          <div className="min-w-0 pr-2">
            <h2 id="reminder-modal-title" className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink">
              <Bell size={18} className="text-brand shrink-0" />
              Remind {opts.fromName}
            </h2>
            <p className="text-xs text-ink-soft">
              {formatMinor(opts.amountMinor, opts.currency)} owed to {opts.toName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft hover:bg-canvas hover:text-ink active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
            aria-label="Close reminder dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
            Message Preview
          </span>
          <pre className="whitespace-pre-wrap break-words rounded-xl border border-hair bg-canvas/70 p-3.5 font-sans text-xs leading-relaxed text-ink">
            {reminderText}
          </pre>
          {!opts.paymentLink && (
            <p className="text-[11px] text-ink-soft">
              No saved payout handle for {opts.toName} in {opts.currency}.{" "}
              {isCreditorSelf && (
                <Link
                  to="/profile"
                  onClick={onClose}
                  className="font-semibold text-brand hover:underline"
                >
                  Add payout handles in Profile
                </Link>
              )}
            </p>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleWhatsApp}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
          >
            <MessageCircle size={16} /> Send via WhatsApp
          </button>

          <div className={`grid gap-2 ${hasNativeShare ? "grid-cols-2" : "grid-cols-1"}`}>
            {hasNativeShare && (
              <button
                type="button"
                onClick={handleShare}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
              >
                <Share2 size={14} /> Share
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-hair bg-canvas/60 px-3 text-xs font-bold text-ink shadow-2xs hover:bg-canvas active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={14} className="text-emerald-500" /> Copied!
                </>
              ) : (
                <>
                  <Copy size={14} /> Copy message
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
