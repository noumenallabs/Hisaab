import { useState } from "react"
import { CurrencyAmount } from "@/components/finance/CurrencyAmount"
import { SectionHeader } from "@/components/ui/SectionHeader"
import {
  computeCategoryBreakdown,
  computeGroupCategorySummary,
  type ExpenseCategory,
} from "./categoryMath"
import { PieChart, ChevronDown, User, Users } from "lucide-react"

export function CategoryBreakdown({
  expenses,
  members,
  currentUserId,
  baseCurrency,
}: {
  expenses: any[]
  members: { id: string; name: string }[]
  currentUserId?: string
  baseCurrency: string
}) {
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    currentUserId && members.some((m) => m.id === currentUserId)
      ? currentUserId
      : "group"
  )
  const [isExpanded, setIsExpanded] = useState(true)

  const isGroup = selectedMemberId === "group"
  const memberBreakdown = computeCategoryBreakdown(expenses, selectedMemberId)
  const groupSummary = computeGroupCategorySummary(expenses)

  // Active items
  const nonZeroMemberItems = memberBreakdown.filter(
    (c) => c.paidMinor > 0 || c.shareMinor > 0
  )
  const nonZeroGroupItems = groupSummary.categories.filter((c) => c.totalMinor > 0)

  const selectedMemberName =
    members.find((m) => m.id === selectedMemberId)?.name ?? "Your"

  return (
    <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs">
      <SectionHeader
        id="category-breakdown-heading"
        icon={
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <PieChart size={18} />
          </div>
        }
        title="Category Breakdown"
        subtitle={
          isGroup
            ? "Total spending distribution across the trip"
            : `${selectedMemberName}'s share and out-of-pocket spending`
        }
        action={
          <div className="flex items-center gap-2">
            {/* Member Picker */}
            <select
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              className="min-h-9 rounded-xl border border-hair bg-surface px-3 py-1 text-xs font-semibold text-ink outline-none focus:border-brand cursor-pointer"
              aria-label="Filter category breakdown by member"
            >
              <option value="group">👥 Entire Group</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  👤 {m.name} {m.id === currentUserId ? "(You)" : ""}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-hair bg-surface text-ink-soft hover:bg-canvas active:scale-[0.98] transition-transform cursor-pointer"
              aria-label={isExpanded ? "Collapse breakdown" : "Expand breakdown"}
              aria-expanded={isExpanded}
              aria-controls="category-breakdown-content"
            >
              <ChevronDown
                size={16}
                className={`transition-transform duration-200 ease-spring ${
                  isExpanded ? "rotate-180" : "rotate-0"
                }`}
                aria-hidden="true"
              />
            </button>
          </div>
        }
      />

      {/* Category Expanded Details: CSS Grid Spring Expansion */}
      <div
        id="category-breakdown-content"
        role="region"
        aria-labelledby="category-breakdown-heading"
        data-expanded={isExpanded}
        className="grid grid-rows-[0fr] data-[expanded=true]:grid-rows-[1fr] transition-[grid-template-rows] duration-250 ease-spring overflow-hidden"
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pt-5 space-y-4">
            {/* Multi-color Group Distribution Bar */}
            {isGroup && groupSummary.totalTripMinor > 0 && (
              <div className="space-y-1.5">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-canvas border border-hair/50">
                  {nonZeroGroupItems.map((c) => (
                    <div
                      key={c.category}
                      className={`${c.color} transition-all`}
                      style={{ width: `${c.percentage}%` }}
                      title={`${c.label}: ${c.percentage.toFixed(1)}%`}
                    />
                  ))}
                </div>
                <div className="flex justify-between text-[11px] text-ink-faint">
                  <span>
                    Trip Total:{" "}
                    <CurrencyAmount
                      minor={groupSummary.totalTripMinor}
                      currency={baseCurrency}
                      className="font-bold"
                    />
                  </span>
                  <span>{nonZeroGroupItems.length} active categories</span>
                </div>
              </div>
            )}

            {/* Empty State */}
            {(isGroup ? nonZeroGroupItems : nonZeroMemberItems).length === 0 ? (
              <div className="rounded-xl border border-dashed border-hair bg-canvas/40 p-6 text-center text-xs text-ink-soft">
                No categorized expenses found for this selection.
              </div>
            ) : isGroup ? (
              /* Group Category Cards */
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {nonZeroGroupItems.map((c) => (
                  <div
                    key={c.category}
                    className="rounded-xl border border-hair bg-canvas/30 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink">
                        {c.emoji} {c.label}
                      </span>
                      <span className="font-bold text-brand font-mono tnum">
                        {c.percentage.toFixed(0)}%
                      </span>
                    </div>
                    <p className="mt-2">
                      <CurrencyAmount
                        minor={c.totalMinor}
                        currency={baseCurrency}
                        className="text-base font-bold"
                      />
                    </p>
                    <p className="mt-1 text-[11px] text-ink-faint">
                      {c.expenseCount} {c.expenseCount === 1 ? "expense" : "expenses"}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              /* Member Personal Category Cards */
              <div className="grid gap-2.5 sm:grid-cols-2">
                {nonZeroMemberItems.map((c) => {
                  const isCredit = c.netMinor > 0
                  const isDebit = c.netMinor < 0

                  return (
                    <div
                      key={c.category}
                      className="rounded-xl border border-hair bg-canvas/30 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink">
                          {c.emoji} {c.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                            isCredit
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : isDebit
                              ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                              : "bg-canvas text-ink-soft"
                          }`}
                        >
                          {isCredit || isDebit ? (
                            <CurrencyAmount
                              minor={c.netMinor}
                              currency={baseCurrency}
                              sign="always"
                              tone="inherit"
                            />
                          ) : (
                            "Settled"
                          )}
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-ink-soft bg-surface p-2 rounded-lg border border-hair/50">
                        <div>
                          <span className="block text-[10px] text-ink-faint uppercase font-bold">Paid</span>
                          <CurrencyAmount
                            minor={c.paidMinor}
                            currency={baseCurrency}
                            className="font-bold"
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] text-ink-faint uppercase font-bold">Your Share</span>
                          <CurrencyAmount
                            minor={c.shareMinor}
                            currency={baseCurrency}
                            className="font-bold"
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
