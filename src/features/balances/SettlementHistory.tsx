import { useState } from "react"
import { CurrencyAmount } from "@/components/finance/CurrencyAmount"
import { SectionHeader } from "@/components/ui/SectionHeader"
import { History, ChevronDown, ChevronUp, CheckCircle2, ArrowRight } from "lucide-react"

export function SettlementHistory({
  settlements,
  memberMap,
  baseCurrency,
}: {
  settlements: any[]
  memberMap: Map<string, string>
  baseCurrency: string
}) {
  const [isExpanded, setIsExpanded] = useState(true)
  const activeSettlements = (settlements ?? []).filter((s) => !s.deleted_at)


  return (
    <div id="payment-history" className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs">
      <SectionHeader
        icon={
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <History size={18} />
          </div>
        }
        title="Payment history"
        badge={
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            {activeSettlements.length} confirmed
          </span>
        }
        subtitle="Record of direct settlements paid between group members"
        action={
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-hair bg-surface text-ink-soft hover:bg-canvas"
            aria-label={isExpanded ? "Collapse history" : "Expand history"}
            aria-expanded={isExpanded}
          >
            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        }
      />

      {isExpanded && !activeSettlements.length && <p className="mt-4 text-sm text-ink-soft">No payments recorded yet.</p>}
      {isExpanded && activeSettlements.length > 0 && (
        <ul className="mt-4 space-y-2.5" aria-label="Settlement list">
          {activeSettlements.map((s) => {
            const fromName = memberMap.get(s.from_user_id) ?? "Member"
            const toName = memberMap.get(s.to_user_id) ?? "Member"

            return (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hair bg-canvas/30 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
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

                <div className="pl-6 sm:pl-0">
                  <CurrencyAmount
                    minor={s.amount_minor}
                    currency={baseCurrency}
                    tone="inherit"
                    className="text-sm font-bold text-emerald-600 dark:text-emerald-400"
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
