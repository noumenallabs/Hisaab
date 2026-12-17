import { Link, useOutletContext, useParams } from "react-router"
import { useTrip } from "./hooks"
import { useTripMembers } from "./useMembers"
import { useExpenses } from "@/features/expenses/hooks"
import { useBalances } from "@/features/balances/hooks"
import { formatMinor } from "@/lib/currency"
import { Skeleton } from "@/components/feedback/Skeleton"
import { computeGroupCategorySummary } from "@/features/balances/categoryMath"
import { computeDayTimeline } from "@/features/balances/dayMath"
import { simplifyDebts } from "@/features/balances/balanceMath"
import { Donut, DailyBars } from "@/charts"
import {
  Plus,
  ArrowRight,
  UserPlus,
  HandCoins,
  CheckCircle2,
  ChevronRight,
  Scale,
} from "lucide-react"
import { UserAvatar } from "@/components/feedback/UserAvatar"
import { useAuth } from "@/lib/auth"
import { useState } from "react"
import type { TripLayoutOutletContext } from "@/layouts/TripLayout"

export function TripOverviewPage() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const outletContext = useOutletContext<TripLayoutOutletContext | null>()
  const { data: trip, isLoading } = useTrip(tripId!)
  const { data: membersData, isError: membersError } = useTripMembers(tripId ?? "")
  const {
    data: expensesData,
    isError: expensesError,
    isLoading: expensesLoading,
    refetch: refetchExpenses,
  } = useExpenses(tripId!)
  const {
    data: balancesData,
    isLoading: balancesLoading,
    isError: balancesError,
    refetch: refetchBalances,
  } = useBalances(tripId!)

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
    ]),
  )

  const expenseList = (expensesData as any[]) ?? []
  const activeExpenses = expenseList.filter((e: any) => !e.deleted_at && !e.deleted)
  const expenseCount = activeExpenses.length
  const totalMinor = activeExpenses.reduce(
    (s: number, e: any) => s + (e.amount_minor ?? e.amount ?? 0),
    0,
  )
  const avgMinor = memberCount > 0 ? Math.round(totalMinor / memberCount) : 0
  const recentExpenses = activeExpenses.slice(0, 5)

  const balanceRows: Record<
    string,
    { paid: number; owed: number; sent: number; received: number; net: number }
  > = {}
  const netBalances: Record<string, number> = {}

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
      netBalances[r.user_id] = r.net_minor ?? 0
    }
  }

  const balancesComplete =
    !!balancesData &&
    !!membersData &&
    !membersError &&
    !balancesError &&
    memberList.every((m: any) => !!balanceRows[m.user_id ?? m.id])
  const simplifiedTransfers = balancesComplete ? simplifyDebts(netBalances) : []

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
        ? "#10b981"
        : c.category === "transport"
          ? "#f59e0b"
          : c.category === "accommodation"
            ? "#2563eb"
            : c.category === "tickets"
              ? "#ec4899"
              : c.category === "shopping"
                ? "#8b5cf6"
                : "#8e8e93",
  }))

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {expensesError && (
        <p role="alert" className="rounded-xl border border-hair bg-surface p-3 text-sm text-ink">
          Expenses could not be loaded.{" "}
          <button
            type="button"
            className="underline font-semibold cursor-pointer"
            onClick={() => refetchExpenses()}
          >
            Retry
          </button>
        </p>
      )}

      {(balancesLoading || !balancesComplete) && (
        <div
          role={balancesError ? "alert" : "status"}
          className="rounded-xl border border-hair bg-surface p-3.5 text-sm text-ink-soft"
        >
          {balancesLoading ? (
            "Loading your balance…"
          ) : (
            <>
              Current balance unavailable.{" "}
              <button
                type="button"
                className="underline font-semibold text-ink cursor-pointer"
                onClick={() => refetchBalances()}
              >
                Retry
              </button>
            </>
          )}
        </div>
      )}

      {/* Personal Balance Hero Card */}
      {currentUserRow && balancesComplete && (
        <section
          aria-labelledby="personal-balance-heading"
          className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs transition-all"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <UserAvatar
                id={currentUserId!}
                name={user?.name ?? (currentUserId ? memberMap.get(currentUserId) : undefined) ?? "You"}
                isCurrentUser
                size="lg"
              />
              <div className="min-w-0">
                <h2
                  id="personal-balance-heading"
                  className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft flex items-center gap-1.5"
                >
                  {isUserOwed ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">Personal Balance · You are owed</span>
                    </>
                  ) : isUserOwing ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">Personal Balance · You owe</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">Personal Balance · You&apos;re all settled</span>
                    </>
                  )}
                </h2>
                <p
                  className={`mt-0.5 font-mono text-2xl sm:text-3xl font-bold tracking-tight tnum truncate ${
                    isUserOwed
                      ? "text-emerald-700 dark:text-emerald-400"
                      : isUserOwing
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-ink"
                  }`}
                >
                  {formatMinor(Math.abs(currentUserNetMinor), baseCurrency)}
                </p>
              </div>
            </div>

            <Link
              to={`/trips/${tripId}/balances`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand active:scale-[0.98] transition-all shadow-2xs"
            >
              Balances matrix <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      )}

      {/* Compact 2x2 KPI Strip on Mobile, 4-Column on Desktop */}
      {!expensesError && !expensesLoading && (
        <section aria-label="Trip key metrics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <article className="rounded-2xl border border-hair bg-surface p-3.5 sm:p-4 shadow-2xs min-w-0">
            <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Total Spending
            </h3>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
              {formatMinor(totalMinor, baseCurrency)}
            </p>
          </article>

          <article className="rounded-2xl border border-hair bg-surface p-3.5 sm:p-4 shadow-2xs min-w-0">
            <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Avg / Person
            </h3>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
              {formatMinor(avgMinor, baseCurrency)}
            </p>
          </article>

          <article className="rounded-2xl border border-hair bg-surface p-3.5 sm:p-4 shadow-2xs min-w-0">
            <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Expenses
            </h3>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
              {expenseCount}
            </p>
          </article>

          <article className="rounded-2xl border border-hair bg-surface p-3.5 sm:p-4 shadow-2xs min-w-0">
            <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Members
            </h3>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tnum truncate">
              {memberCount}
            </p>
          </article>
        </section>
      )}

      {/* Zero-Expense Onboarding or Visible Spending Breakdown + Summaries */}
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
                onClick={() => outletContext?.openInviteModal()}
                className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-lg cursor-pointer"
              >
                <UserPlus size={13} aria-hidden="true" /> Invite travelers →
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
                className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-lg"
                aria-label="Add first expense"
              >
                <Plus size={13} aria-hidden="true" /> Add first expense →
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
                className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-lg"
                aria-label="Explore Balances"
              >
                <HandCoins size={13} aria-hidden="true" /> Explore Balances →
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Visible Spending Breakdown Card (No <details> wrapper) */}
          <section
            aria-labelledby="spending-breakdown-heading"
            className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="spending-breakdown-heading" className="text-sm sm:text-base font-bold tracking-tight text-ink">
                Spending Breakdown
              </h2>
              <Link
                to={`/trips/${tripId}/balances`}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand shrink-0"
                aria-label="Detailed breakdown"
              >
                Details <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-center">
              {/* Spending by Category: Donut + Legend */}
              <div className="md:col-span-6 space-y-2 min-w-0">
                <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft">
                  Spending by Category
                </h3>
                <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
                  <Donut
                    data={donutSegments}
                    currency={baseCurrency}
                    size={96}
                    stroke={12}
                    activeCategory={hoveredCategory}
                    onHoverCategory={setHoveredCategory}
                  />
                  <div className="flex-1 min-w-[130px] space-y-1.5 text-xs">
                    {activeCategories.map((c, idx) => {
                      const isHovered = hoveredCategory === c.label
                      const dotColor = donutSegments[idx]?.color ?? "#8e8e93"
                      return (
                        <div
                          key={c.category}
                          onMouseEnter={() => setHoveredCategory(c.label)}
                          onMouseLeave={() => setHoveredCategory(null)}
                          className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 border transition-colors cursor-pointer min-w-0 ${
                            isHovered
                              ? "border-brand/40 bg-brand/10"
                              : "border-transparent hover:bg-canvas/70"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: dotColor }}
                              aria-hidden="true"
                            />
                            <span className="text-ink truncate">{c.label}</span>
                          </span>
                          <span className="font-mono font-semibold text-ink-soft tnum shrink-0">
                            {c.percentage.toFixed(0)}%
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Spending Trajectory: Daily Bars */}
              <div className="md:col-span-6 md:border-l md:border-hair/60 md:pl-5 space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-ink-soft">
                    Spending Trajectory
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-ink-soft">
                    {peakDay && (
                      <span>
                        Peak: D{peakDay.dayNumber} ({formatMinor(peakDay.totalMinor, baseCurrency)})
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="text-blue-700 dark:text-blue-400 font-semibold">
                      Avg: {formatMinor(avgDailySpend, baseCurrency)}/d
                    </span>
                  </div>
                </div>

                <DailyBars
                  data={dayTimeline.map((d) => ({
                    label: `D${d.dayNumber}`,
                    value: d.totalMinor,
                    date: d.date,
                    isPeak: peakDay ? d.dayNumber === peakDay.dayNumber && d.totalMinor > 0 : false,
                  }))}
                  avgMinor={avgDailySpend}
                  currency={baseCurrency}
                  height={92}
                />
              </div>
            </div>
          </section>

          {/* Compact Balances Summary Link & Recent Expenses */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Compact Balances Summary Link Card */}
            <section
              aria-labelledby="balances-summary-heading"
              className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs lg:col-span-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <Scale size={18} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 id="balances-summary-heading" className="text-sm sm:text-base font-semibold tracking-tight text-ink">
                    Balances &amp; Settlements
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-soft">
                    {balancesLoading || !balancesComplete
                      ? `View individual positions across ${memberCount} ${memberCount === 1 ? "member" : "members"}.`
                      : simplifiedTransfers.length === 0
                        ? `All ${memberCount} ${memberCount === 1 ? "member is" : "members are"} settled up.`
                        : `${simplifiedTransfers.length} suggested ${simplifiedTransfers.length === 1 ? "payment" : "payments"} across ${memberCount} ${memberCount === 1 ? "member" : "members"}.`}
                  </p>
                </div>
              </div>
              <Link
                to={`/trips/${tripId}/balances`}
                className="inline-flex min-h-11 w-full items-center justify-between rounded-xl border border-hair bg-canvas/50 px-3.5 text-xs font-semibold text-ink hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors"
              >
                <span>Open member balances &amp; settlements</span>
                <ArrowRight size={14} className="text-brand shrink-0" aria-hidden="true" />
              </Link>
            </section>

            {/* Recent Expenses Card */}
            <section
              aria-labelledby="recent-expenses-heading"
              className="rounded-2xl border border-hair bg-surface p-4 sm:p-5 shadow-2xs lg:col-span-7"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="recent-expenses-heading" className="text-sm sm:text-base font-semibold tracking-tight text-ink">
                  Recent Expenses
                </h2>
                <Link
                  to={`/trips/${tripId}/expenses`}
                  className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  aria-label={`View all (${expenseCount})`}
                >
                  View all ({expenseCount}) <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
              {recentExpenses.length === 0 ? (
                <p className="mt-3 text-sm text-ink-soft">No expenses added yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-hair">
                  {recentExpenses.map((exp: any) => (
                    <li key={exp.id} className="py-1.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/trips/${tripId}/expenses/${exp.id}`}
                        className="flex min-h-11 items-center justify-between gap-3 hover:bg-canvas/50 -mx-2 px-2 py-1.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors"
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
                          <ChevronRight size={14} className="text-ink-faint shrink-0" aria-hidden="true" />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ))}
    </div>
  )
}
