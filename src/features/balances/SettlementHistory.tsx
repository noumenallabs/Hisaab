import { useState } from "react"
import { formatMinor } from "@/lib/currency"
import { toUserMessage } from "@/lib/errors"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { History, ChevronDown, ChevronUp, CheckCircle2, ArrowRight, RotateCcw } from "lucide-react"

export function SettlementHistory({
  settlements,
  memberMap,
  baseCurrency,
  currentUserId,
  isOwner = false,
  isTripActive = false,
  canMutate = true,
  onVoid,
}: {
  settlements: any[]
  memberMap: Map<string, string>
  baseCurrency: string
  currentUserId?: string
  isOwner?: boolean
  isTripActive?: boolean
  canMutate?: boolean
  onVoid?: (settlement: any) => Promise<void>
}) {
  const [isExpanded, setIsExpanded] = useState(true)
  const [voidTarget, setVoidTarget] = useState<any | null>(null)
  const [pendingVoid, setPendingVoid] = useState(false)
  const [voidError, setVoidError] = useState<string | null>(null)
  const activeSettlements = (settlements ?? []).filter((s) => !s.deleted_at)

  function canVoidSettlement(s: any) {
    if (!onVoid || !isTripActive) return false
    if (isOwner) return true
    if (!currentUserId) return false
    return s.recorded_by === currentUserId || s.from_user_id === currentUserId
  }

  async function confirmVoid() {
    if (!voidTarget || !onVoid || pendingVoid) return
    setPendingVoid(true)
    setVoidError(null)
    try {
      await onVoid(voidTarget)
      setVoidTarget(null)
    } catch (e: any) {
      setVoidError(toUserMessage(e?.message ?? e))
    } finally {
      setPendingVoid(false)
    }
  }

  const targetFromName = voidTarget ? memberMap.get(voidTarget.from_user_id) ?? "Member" : ""
  const targetToName = voidTarget ? memberMap.get(voidTarget.to_user_id) ?? "Member" : ""

  return (
    <div id="payment-history" className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <History size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                Payment history
              </h2>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {activeSettlements.length} confirmed
              </span>
            </div>
            <p className="text-xs text-ink-soft">
              Record of direct settlements paid between group members
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-hair bg-surface text-ink-soft hover:bg-canvas"
          aria-label={isExpanded ? "Collapse history" : "Expand history"}
          aria-expanded={isExpanded}
        >
          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {isExpanded && !activeSettlements.length && <p className="mt-4 text-sm text-ink-soft">No payments recorded yet.</p>}
      {isExpanded && activeSettlements.length > 0 && (
        <ul className="mt-4 space-y-2.5" aria-label="Settlement list">
          {activeSettlements.map((s) => {
            const fromName = memberMap.get(s.from_user_id) ?? "Member"
            const toName = memberMap.get(s.to_user_id) ?? "Member"
            const showVoid = canVoidSettlement(s)

            return (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hair bg-canvas/30 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                    <span className="font-bold text-ink">
                      {fromName}
                    </span>
                    <ArrowRight size={13} className="text-ink-faint" />
                    <span className="font-bold text-ink">
                      {toName}
                    </span>
                    <span className="rounded-md border border-hair bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-soft uppercase">
                      {s.payment_method || "Payment"}
                    </span>
                  </div>

                  <p className="text-[11px] text-ink-faint pl-6">
                    {new Date(s.settled_at || s.created_at).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {s.reference && ` · Ref: ${s.reference}`}
                  </p>
                  {s.note && (
                    <p className="text-[11px] text-ink-soft italic pl-6">
                      "{s.note}"
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 pl-6 sm:pl-0">
                  <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {formatMinor(s.amount_minor, baseCurrency)}
                  </div>
                  {showVoid && (
                    <button
                      type="button"
                      disabled={!canMutate || pendingVoid}
                      onClick={() => {
                        setVoidError(null)
                        setVoidTarget(s)
                      }}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-owe/30 bg-owe/10 px-2.5 py-1 text-xs font-bold text-owe hover:bg-owe/20 disabled:opacity-50 active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-owe"
                      aria-label={`Void payment of ${formatMinor(s.amount_minor, baseCurrency)} from ${fromName} to ${toName}`}
                    >
                      <RotateCcw size={13} />
                      <span>Void</span>
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog
        open={!!voidTarget}
        pending={pendingVoid}
        error={voidError}
        onClose={() => {
          if (!pendingVoid) {
            setVoidTarget(null)
            setVoidError(null)
          }
        }}
        onConfirm={confirmVoid}
        title="Void payment?"
        description={
          voidTarget
            ? `This will void the ${formatMinor(voidTarget.amount_minor, baseCurrency)} payment from ${targetFromName} to ${targetToName} and recalculate trip balances. This action is recorded in the activity log.`
            : ""
        }
        danger
        confirmLabel={pendingVoid ? "Voiding…" : "Void payment"}
      />
    </div>
  )
}
