import { Link, useParams } from "react-router"
import { useTrip } from "./hooks"
import { useTripMembers } from "./useMembers"
import { useExpenses } from "@/features/expenses/hooks"
import { useBalances } from "@/features/balances/hooks"
import { getSupabase } from "@/lib/supabase"
import { formatMinor } from "@/lib/currency"
import { Skeleton } from "@/components/feedback/Skeleton"
import { computeGroupCategorySummary } from "@/features/balances/categoryMath"
import { computeDayTimeline } from "@/features/balances/dayMath"
import { Donut, DailyBars } from "@/charts"
import {
  Plus,
  ArrowRight,
  TrendingUp,
  UserPlus,
  HandCoins,
  CheckCircle2,
  PieChart,
  ChevronRight,
} from "lucide-react"
import { UserAvatar } from "@/components/feedback/UserAvatar"
import { useAuth } from "@/lib/auth"
import { useState } from "react"
import { InviteTravelerModal } from "./InviteTravelerModal"

export function TripOverviewPage() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const { data: trip, isLoading } = useTrip(tripId!)
  const { data: membersData, isError: membersError } = useTripMembers(tripId ?? "")
  const { data: expensesData, isError: expensesError, isLoading: expensesLoading, refetch: refetchExpenses } = useExpenses(tripId!)
  const { data: balancesData, isLoading: balancesLoading, isError: balancesError, refetch: refetchBalances } = useBalances(tripId!)
  const supabase = getSupabase()

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false)
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null)

  if (isLoading) return <Skeleton className="h-48 rounded-2xl" />
  if (!trip)
    return (
      <div className="p-6 text-center text-sm text-ink-soft" role="alert">
        Trip not found or you lack access.
      </div>
    )

  const t = trip as any
  const baseCurrency = t.base_currency ?? "INR"

  const memberList = (membersData as any[]) ?? []
  const memberCount = memberList.length
  const memberMap = new Map<string, string>(
    memberList.map((m: any) => [
      String(m.user_id ?? m.id),
      String(m.name ?? m.email ?? (m.user_id ?? m.id)?.slice(0, 8)),
    ])
  )

  const expenseList = (expensesData as any[]) ?? []
  const activeExpenses = expenseList.filter((e: any) => !e.deleted_at && !e.deleted)
  const expenseCount = activeExpenses.length
  const totalMinor = activeExpenses.reduce(
    (s: number, e: any) => s + (e.amount_minor ?? e.amount ?? 0),
    0
  )
  const avgMinor = memberCount > 0 ? Math.round(totalMinor / memberCount) : 0
  const recentExpenses = activeExpenses.slice(0, 5)

  const balanceRows: Record<
    string,
    { paid: number; owed: number; sent: number; received: number; net: number }
  > = {}

  if (balancesData && (balancesData as any[]).length > 0) {
    const list = balancesData as any[]
    for (const r of list) {
      balanceRows[r.user_id] = {
        paid: r.paid_minor ?? 0,
        owed: r.owed_minor ?? 0,
        sent: r.sent_minor ?? 0,
        received: r.received_minor ?? 0,
        net: r.net_minor ?? 0,
      }
    }
  }

  const balancesComplete = !!balancesData && !!membersData && !membersError && !balancesError && memberList.every((m: any) => !!balanceRows[m.user_id ?? m.id])

  // Personal standing of current user
  const currentUserId = user?.id
  const currentUserRow = currentUserId ? balanceRows[currentUserId] : null
  const currentUserNetMinor = currentUserRow?.net ?? 0
  const isUserOwed = currentUserNetMinor > 0
  const isUserOwing = currentUserNetMinor < 0

  // Category and day timelines
  const groupCategorySummary = computeGroupCategorySummary(activeExpenses)
  const activeCategories = groupCategorySummary.categories.filter((c) => c.totalMinor > 0)
  const dayTimeline = computeDayTimeline(activeExpenses, t.start_date)

  const avgDailySpend =
    dayTimeline.length > 0 ? Math.round(totalMinor / dayTimeline.length) : 0
  const peakDay =
    dayTimeline.length > 0
      ? dayTimeline.reduce((prev, cur) => (cur.totalMinor > prev.totalMinor ? cur : prev), dayTimeline[0])
      : null

  const donutSegments = activeCategories.map((c) => ({
    label: c.label,
    value: c.totalMinor,
    color:
      c.category === "food"
        ? "#007aff"
        : c.category === "transport"
        ? "#f59e0b"
        : c.category === "accommodation"
        ? "#8b5cf6"
        : c.category === "tickets"
        ? "#ec4899"
        : c.category === "shopping"
        ? "#34c759"
        : "#8e8e93",
  }))

  return (
    <div className="space-y-5 sm:space-y-6">
      {!supabase && <p role="status" className="rounded-xl border border-hair bg-canvas px-3.5 py-2 text-xs sm:text-sm font-medium text-ink-soft">Read-only sample</p>}
      {expensesError && <p role="alert">Expenses could not be loaded. <button className="underline" onClick={() => refetchExpenses()}>Retry</button></p>}

      {(balancesLoading || !balancesComplete) && <div role={balancesError ? "alert" : "status"} className="rounded-xl border border-hair p-4 text-sm">{balancesLoading ? "Loading your balance…" : <>Current balance unavailable. <button className="underline" onClick={() => refetchBalances()}>Retry</button></>}</div>}
      {/* Personal Standing Hero Card */}
      {currentUserRow && balancesComplete && (
        <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-6 shadow-2xs transition-all">
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <UserAvatar
                id={currentUserId!}
                name={user?.name ?? (currentUserId ? memberMap.get(currentUserId) : undefined) ?? "You"}
                isCurrentUser
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft flex items-center gap-1.5 truncate">
                  {isUserOwed ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                      Personal Balance · You are owed
                    </>
                  ) : isUserOwing ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
                      Personal Balance · You owe
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                      Personal Balance · You're all settled
                    </>
                  )}
                </p>
                <p
                  className={`mt-0.5 font-mono text-2xl sm:text-3xl font-bold tracking-tight tnum truncate ${
                    isUserOwed
                      ? "text-emerald-600 dark:text-emerald-400"
                      : isUserOwing
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-ink"
                  }`}
                >
                  {formatMinor(Math.abs(currentUserNetMinor), baseCurrency)}
                </p>
              </div>
            </div>

            <div className="flex w-full sm:w-auto items-center justify-end gap-2 shrink-0">
              <Link
                to={`/trips/${tripId}/balances`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-canvas active:scale-[0.98] transition-all shadow-2xs"
              >
                Settle balances <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {!expensesError && !expensesLoading && <>
      {/* Top Stat Cards Hierarchy */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-12">
        {/* Total Spending */}
        <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-6 shadow-2xs lg:col-span-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft truncate">
              Total Spending
            </p>
            <span className="hidden sm:inline-block rounded-md bg-canvas border border-hair px-2 py-0.5 text-[10px] font-mono font-semibold text-ink shrink-0">
              {baseCurrency}
            </span>
          </div>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-3xl font-bold tracking-tight text-ink tnum truncate">
            {formatMinor(totalMinor, baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-ink-soft truncate">
            {`Across ${expenseCount} recorded ${expenseCount === 1 ? "transaction" : "transactions"}`}
          </p>
        </div>

        {/* Avg / Person */}
        <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs lg:col-span-3 min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft truncate">
            Avg / Person
          </p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
            {formatMinor(avgMinor, baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-faint truncate">
            For {memberCount} members
          </p>
        </div>

        {/* Expenses Count */}
        <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs lg:col-span-2 min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft truncate">
            Expenses
          </p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
            {expenseCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-faint truncate">Total entries</p>
        </div>

        {/* Trip Members */}
        <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs lg:col-span-2 min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft truncate">
            Members
          </p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
            {memberCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-faint truncate">Active in group</p>
        </div>
      </div>

      </>}
      {/* Zero-Expense State or Main Content */}
      {!expensesError && !expensesLoading && (expenseCount === 0 ? (
        <div className="rounded-2xl border border-hair bg-surface p-6 sm:p-8 shadow-2xs text-center space-y-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-2xl border border-brand/20">
            ✈️
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-ink">
              Welcome to your Travel Finance Hub!
            </h2>
            <p className="mt-1 text-xs text-ink-soft max-w-md mx-auto">
              Get your trip started in 3 simple steps. Add members, track shared costs, and settle up effortlessly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left max-w-3xl mx-auto">
            <div className="rounded-xl border border-hair bg-canvas/40 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
                  1
                </span>
                <h3 className="text-sm font-semibold text-ink">Invite your crew</h3>
              </div>
              <p className="text-xs text-ink-soft">
                Share your private trip link or invite code with travel buddies.
              </p>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline pt-1 cursor-pointer"
              >
                <UserPlus size={13} /> Invite travelers →
              </button>
            </div>

            <div className="rounded-xl border border-hair bg-canvas/40 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
                  2
                </span>
                <h3 className="text-sm font-semibold text-ink">Add your first expense</h3>
              </div>
              <p className="text-xs text-ink-soft">
                Log meals, stays, rides, or tickets with multi-currency minor math.
              </p>
              <Link
                to={`/trips/${tripId}/expenses/new`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline pt-1"
                aria-label="Add first expense"
              >
                <Plus size={13} /> Add first expense →
              </Link>
            </div>

            <div className="rounded-xl border border-hair bg-canvas/40 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
                  3
                </span>
                <h3 className="text-sm font-semibold text-ink">Track & Settle with 0 math</h3>
              </div>
              <p className="text-xs text-ink-soft">
                Hissaab simplifies debts into minimum direct UPI settlement transfers.
              </p>
              <Link
                to={`/trips/${tripId}/balances`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline pt-1"
                aria-label="Explore Balances"
              >
                <HandCoins size={13} /> Explore Balances →
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Spending Breakdown: Daily Trajectory & Category Donut */}
          <section aria-labelledby="spending-breakdown-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="spending-breakdown-heading" className="text-sm font-semibold text-ink">
                Spending breakdown
              </h2>
              <span className="text-xs font-medium text-ink-soft">Daily &amp; Category</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
              {/* Daily Trajectory Widget (7 cols on lg) */}
              <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-6 shadow-2xs lg:col-span-7 space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold tracking-tight flex items-center gap-2 text-ink">
                      <TrendingUp size={18} className="text-brand shrink-0" />
                      Spending Trajectory
                    </h3>
                    <p className="text-xs text-ink-soft">
                      Day-by-day burn rate across {dayTimeline.length} travel days
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {peakDay && (
                      <span className="rounded-md bg-canvas px-2 py-1 font-mono font-semibold text-ink-soft border border-hair">
                        Peak: Day {peakDay.dayNumber} ({formatMinor(peakDay.totalMinor, baseCurrency)})
                      </span>
                    )}
                    <span className="rounded-md bg-canvas px-2 py-1 font-mono font-semibold text-brand border border-hair">
                      Avg: {formatMinor(avgDailySpend, baseCurrency)}/day
                    </span>
                  </div>
                </div>

                {/* SVG Daily Bars */}
                <div className="pt-2">
                  <DailyBars
                    data={dayTimeline.map((d) => ({
                      label: `D${d.dayNumber}`,
                      value: d.totalMinor,
                      date: d.date,
                      isPeak: peakDay ? d.dayNumber === peakDay.dayNumber && d.totalMinor > 0 : false,
                    }))}
                    avgMinor={avgDailySpend}
                    currency={baseCurrency}
                  />
                </div>
              </div>

              {/* Interactive Category Donut (5 cols on lg) */}
              <div className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs lg:col-span-5 space-y-4 min-w-0">
                <div className="flex items-center justify-between border-b border-hair/60 pb-3">
                  <div>
                    <h3 className="text-base font-semibold tracking-tight flex items-center gap-2 text-ink">
                      <PieChart size={18} className="text-brand shrink-0" />
                      Spending by Category
                    </h3>
                    <p className="text-xs text-ink-soft">Where your group budget went</p>
                  </div>
                  <Link
                    to={`/trips/${tripId}/balances`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline shrink-0 ml-2"
                    aria-label="Detailed breakdown"
                  >
                    Details <ArrowRight size={13} />
                  </Link>
                </div>

                <div className="flex items-center justify-center py-2">
                  <Donut
                    data={donutSegments}
                    currency={baseCurrency}
                    size={140}
                    activeCategory={hoveredCategory}
                    onHoverCategory={setHoveredCategory}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {activeCategories.map((c) => {
                    const isHovered = hoveredCategory === c.label
                    return (
                      <div
                        key={c.category}
                        onMouseEnter={() => setHoveredCategory(c.label)}
                        onMouseLeave={() => setHoveredCategory(null)}
                        className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 border transition-all duration-150 cursor-pointer min-w-0 ${
                          isHovered
                            ? "border-brand/40 bg-brand/10 shadow-2xs"
                            : "border-hair bg-canvas/40 hover:bg-canvas/80"
                        }`}
                      >
                        <span className="font-semibold text-ink truncate flex items-center gap-1.5 min-w-0">
                          <span>{c.emoji}</span>
                          <span className="truncate">{c.label}</span>
                        </span>
                        <span className="font-mono font-bold text-ink-soft ml-1 tnum shrink-0">
                          {c.percentage.toFixed(0)}%
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Recent Expenses Card */}
          <section className="rounded-2xl border border-hair bg-surface p-4 sm:p-6 shadow-2xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight text-ink">Recent Expenses</h2>
              <Link
                to={`/trips/${tripId}/expenses`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                aria-label={`View all (${expenseCount})`}
              >
                View all ({expenseCount}) <ArrowRight size={14} />
              </Link>
            </div>
            {recentExpenses.length === 0 ? (
              <p className="mt-4 text-sm text-ink-soft">No expenses added yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-hair">
                {recentExpenses.map((exp: any) => (
                  <li key={exp.id} className="py-2.5 first:pt-0 last:pb-0">
                    <Link
                      to={`/trips/${tripId}/expenses/${exp.id}`}
                      className="flex items-center justify-between gap-3 hover:bg-canvas/50 -mx-2 px-2 py-1.5 rounded-xl transition-colors"
                      aria-label={exp.description}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">{exp.description}</p>
                        <p className="text-[11px] text-ink-soft truncate">
                          {exp.category} · {exp.expense_date ?? exp.date}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-3">
                        <span className="font-mono text-xs font-bold text-ink tnum">
                          {formatMinor(exp.amount_minor ?? exp.amount ?? 0, baseCurrency)}
                        </span>
                        <ChevronRight size={14} className="text-ink-faint shrink-0" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ))}

      {/* Invite Traveler Modal (used by empty-state onboarding CTA) */}
      <InviteTravelerModal
        open={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        tripId={tripId!}
        tripName={t.name ?? "Trip"}
      />
    </div>
  )
}
