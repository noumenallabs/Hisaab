import { useParams, Link, useSearchParams } from "react-router"
import { useExpenses } from "./hooks"
import { getSupabase } from "@/lib/supabase"
import { formatMinor } from "@/lib/currency"
import { useTrip } from "@/features/trips/hooks"
import { useTripMembers } from "@/features/trips/useMembers"
import { Skeleton } from "@/components/feedback/Skeleton"
import { Plus, Search, Download, Paperclip, Filter, ArrowRight, Clock, AlertTriangle, RefreshCw, X } from "lucide-react"
import { downloadExpensesCsv } from "./csvExport"
import { useMemo, useState, useEffect } from "react"
import { useAuth } from "@/lib/auth"
import { useOfflineExpenseQueue, type QueuedExpenseItem } from "@/lib/offlineExpenseQueue"

export function ExpensesPage() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data: trip } = useTrip(tripId!)
  const { data: members } = useTripMembers(tripId ?? "")
  const memberMap = useMemo(
    () =>
      new Map<string, string>(
        ((members as any[]) ?? []).map((m: any) => [
          String(m.user_id ?? m.id),
          String(m.name ?? m.email ?? (m.user_id ?? m.id)?.slice(0, 8)),
        ])
      ),
    [members]
  )
  const isOwner = !!(user?.id && (members as any[])?.some((m) => (m.user_id === user.id || m.id === user.id) && m.role === "owner"))
  const [showDeleted, setShowDeleted] = useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const effectiveIncludeDeleted = isOwner && showDeleted
  const q = useExpenses(tripId!, { includeDeleted: effectiveIncludeDeleted })
  const { items: queuedItems, failedCount, retryItem, dismissItem } = useOfflineExpenseQueue(tripId)
  const supabase = getSupabase()
  const [query, setQuery] = useState(params.get("q") ?? "")
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "amount" | "updated">((params.get("sort") as "newest" | "oldest" | "amount" | "updated") ?? "newest")
  const [category, setCategory] = useState<string>(params.get("category") ?? "all")
  const [visible, setVisible] = useState(100)
  const [payer, setPayer] = useState<string>(params.get("payer") ?? "all")
  const [dateFrom, setDateFrom] = useState(params.get("from") ?? "")
  const [dateTo, setDateTo] = useState(params.get("to") ?? "")
  useEffect(() => {
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries({ q: query, sort: sortBy === "newest" ? "" : sortBy, category: category === "all" ? "" : category, payer: payer === "all" ? "" : payer, from: dateFrom, to: dateTo })) if (value) next.set(key, value)
    if (next.toString() !== params.toString()) setParams(next, { replace: true })
  }, [query, sortBy, category, payer, dateFrom, dateTo, params, setParams])
  const list = useMemo(() => {
    const serverList = (q.data as any[]) ?? []
    if (!queuedItems.length) return serverList

    const serverIds = new Set(serverList.map((e: any) => String(e.id)))
    const queuedEditsByExpenseId = new Map<string, QueuedExpenseItem>()
    const localCreates: any[] = []

    for (const item of queuedItems) {
      if (item.payload.expenseId) {
        queuedEditsByExpenseId.set(item.payload.expenseId, item)
      } else {
        const localId = item.payload.newExpenseId ?? item.id
        if (serverIds.has(localId)) continue
        localCreates.push({
          id: localId,
          description: item.payload.description,
          amount_minor: item.payload.amountMinor,
          currency: item.payload.currency,
          category: item.payload.category,
          expense_date: item.payload.expenseDate,
          notes: item.payload.notes ?? "",
          receipt_path: item.payload.receiptPath ?? null,
          expense_payers: item.payload.payers.map((p) => ({
            user_id: p.userId,
            amount_paid_minor: p.amountPaidMinor,
          })),
          expense_splits: item.payload.splits.map((s) => ({
            user_id: s.userId,
            amount_owed_minor: s.amountOwedMinor,
          })),
          updated_at: new Date(item.createdAt).toISOString(),
          _queueItem: item,
          _isLocalOnly: true,
        })
      }
    }

    const mergedServer = serverList.map((e: any) => {
      const edit = queuedEditsByExpenseId.get(String(e.id))
      if (!edit) return e
      return {
        ...e,
        description: edit.payload.description,
        amount_minor: edit.payload.amountMinor,
        category: edit.payload.category,
        expense_date: edit.payload.expenseDate,
        notes: edit.payload.notes ?? e.notes,
        expense_payers: edit.payload.payers.map((p) => ({
          user_id: p.userId,
          amount_paid_minor: p.amountPaidMinor,
        })),
        expense_splits: edit.payload.splits.map((s) => ({
          user_id: s.userId,
          amount_owed_minor: s.amountOwedMinor,
        })),
        _queueItem: edit,
      }
    })

    return [...localCreates, ...mergedServer]
  }, [q.data, queuedItems])
  const filtered = useMemo(
    () =>
      list.filter((e: any) => {
        if (!showDeleted && e.deleted_at) return false
        const q = query.toLowerCase()
        const desc = String(e.description ?? "").toLowerCase()
        const notes = String(e.notes ?? "").toLowerCase()
        const matchesQuery = desc.includes(q) || notes.includes(q)
        const matchesCategory = category === "all" || e.category === category
        const d = String(e.expense_date ?? e.date ?? "")
        const matchesFrom = !dateFrom || d >= dateFrom
        const matchesTo = !dateTo || d <= dateTo
        const payers = (e.expense_payers ?? e.payers ?? []) as any[]
        const matchesPayer = payer === "all" || payers.some((p: any) => (p.user_id ?? p.userId) === payer)
        return matchesQuery && matchesCategory && matchesFrom && matchesTo && matchesPayer
      }),
    [list, query, category, payer, dateFrom, dateTo, showDeleted],
  )
  const sorted = useMemo(() => {
    const arr = [...filtered]
    arr.sort((a: any, b: any) => {
      if (sortBy === "newest") return String(b.expense_date ?? b.date ?? "").localeCompare(String(a.expense_date ?? a.date ?? ""))
      if (sortBy === "oldest") return String(a.expense_date ?? a.date ?? "").localeCompare(String(b.expense_date ?? b.date ?? ""))
      if (sortBy === "amount") return (b.amount_minor ?? b.amount ?? 0) - (a.amount_minor ?? a.amount ?? 0)
      if (sortBy === "updated") return String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""))
      return 0
    })
    return arr
  }, [filtered, sortBy])

  if (q.isLoading && list.length === 0) return <Skeleton className="h-40" />
  if (q.isError && !q.data && list.length === 0) return <div role="alert">Could not load expenses. <button type="button" onClick={() => q.refetch()}>Retry</button></div>
  const isArchived = (trip as any)?.status === "archived"
  const isSettled = (trip as any)?.status === "settled"
  const canAdd = !!supabase && !isArchived && !isSettled

  function handleExportCsv() {
    downloadExpensesCsv(
      filtered,
      memberMap,
      (trip as any)?.name ?? "Trip",
      (trip as any)?.base_currency ?? "INR"
    )
  }

  const hasActiveFilters = category !== "all" || payer !== "all" || dateFrom !== "" || dateTo !== "" || sortBy !== "newest" || query !== ""
  const activeFiltersCount = (category !== "all" ? 1 : 0) + (payer !== "all" ? 1 : 0) + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0) + (sortBy !== "newest" ? 1 : 0)

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Expenses</h1>
          <p className="text-xs text-ink-soft">
            Showing {Math.min(visible, filtered.length)} of {filtered.length} {filtered.length !== list.length ? `filtered (${list.length} total)` : ""} transactions
          </p>
        </div>
        <div className="flex items-center gap-2">
          {list.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-bold text-ink shadow-2xs hover:bg-canvas active:scale-[0.98] transition-all duration-150 ease-spring"
              aria-label="Export expenses as CSV"
            >
              <Download size={15} className="text-brand" /> Export CSV
            </button>
          )}
          {canAdd ? (
            <Link
              to={`/trips/${tripId}/expenses/new`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 active:scale-[0.98] transition-all duration-150 ease-spring"
            >
              <Plus size={16} /> Add expense
            </Link>
          ) : (
            <span className="text-xs text-ink-faint" role="status">
              {!supabase ? "Sample trip - read-only" : isArchived ? "Archived - read-only" : "Settled - no new expenses"}
            </span>
          )}
        </div>
      </div>

      {/* Failed offline sync alert */}
      {failedCount > 0 && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-owe/30 bg-owe-soft/40 p-4 text-xs text-ink"
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-owe" />
          <div className="space-y-1">
            <p className="font-bold text-owe">
              {failedCount} queued {failedCount === 1 ? "expense needs" : "expenses need"} attention
            </p>
            <p className="text-ink-soft">
              Only the highlighted item{failedCount === 1 ? "" : "s"} paused during sync. Other valid queued expenses continue syncing automatically.
            </p>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-hair bg-surface p-4 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-3.5 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search description, notes, or items..."
              aria-label="Search expenses"
              className="w-full min-h-11 rounded-xl border border-hair bg-canvas/40 py-2 pl-10 pr-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand focus:bg-surface transition-all"
            />
          </div>

          {/* Mobile Filter Toggle Button */}
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((p) => !p)}
            className={`sm:hidden inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all duration-150 ease-spring active:scale-[0.98] ${
              mobileFiltersOpen || activeFiltersCount > 0
                ? "border-brand bg-brand/10 text-brand"
                : "border-hair bg-surface text-ink-soft hover:bg-canvas"
            }`}
            aria-label="Toggle filter controls"
          >
            <Filter size={15} />
            <span>Filters</span>
            {activeFiltersCount > 0 && (
              <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>

        {/* Filter Controls (Collapsible on mobile, always visible on sm+) */}
        <div className={`${mobileFiltersOpen ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-2.5 pt-1 text-xs border-t border-hair/50 sm:border-0`}>
          {/* Category Dropdown */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="filter-category" className="font-semibold text-ink-soft">Category:</label>
            <select
              id="filter-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-hair bg-surface px-2.5 py-1.5 font-medium outline-none focus:border-brand"
            >
              <option value="all">All categories</option>
              <option value="food">🍕 Food</option>
              <option value="transport">🚕 Transport</option>
              <option value="accommodation">🏨 Accommodation</option>
              <option value="tickets">🎟️ Tickets</option>
              <option value="shopping">🛍️ Shopping</option>
              <option value="other">📦 Other</option>
            </select>
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="filter-sort" className="font-semibold text-ink-soft">Sort:</label>
            <select
              id="filter-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="rounded-lg border border-hair bg-surface px-2.5 py-1.5 font-medium outline-none focus:border-brand"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="amount">Highest amount</option>
              <option value="updated">Recently updated</option>
            </select>
          </div>

          {/* Payer Dropdown */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="filter-payer" className="font-semibold text-ink-soft">Paid by:</label>
            <select
              id="filter-payer"
              value={payer}
              onChange={(e) => setPayer(e.target.value)}
              className="rounded-lg border border-hair bg-surface px-2.5 py-1.5 font-medium outline-none focus:border-brand"
            >
              <option value="all">Anyone</option>
              {Array.from(new Map(list.flatMap((e: any) => (e.expense_payers ?? e.payers ?? [])).map((p: any) => [p.user_id ?? p.userId, p])).values()).map((p: any) => {
                const pid = p.user_id ?? p.userId
                return (
                  <option key={pid} value={pid}>
                    {memberMap.get(pid) ?? String(pid).slice(0, 8)}
                  </option>
                )
              })}
            </select>
          </div>

          {/* Date range inputs */}
          <div className="flex items-center gap-1">
            <label htmlFor="filter-date-from" className="font-semibold text-ink-soft">From:</label>
            <input
              id="filter-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-hair bg-surface px-2 py-1 font-medium outline-none focus:border-brand"
            />
          </div>
          <div className="flex items-center gap-1">
            <label htmlFor="filter-date-to" className="font-semibold text-ink-soft">To:</label>
            <input
              id="filter-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-hair bg-surface px-2 py-1 font-medium outline-none focus:border-brand"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setCategory("all")
                setPayer("all")
                setDateFrom("")
                setDateTo("")
                setSortBy("newest")
                setQuery("")
              }}
              className="font-bold text-owe hover:underline text-xs"
            >
              Reset filters
            </button>
          )}

          {isOwner && (
            <label className="flex items-center gap-1.5 font-semibold text-ink-soft cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
                className="rounded border-hair"
              />
              <span>Show deleted</span>
            </label>
          )}
        </div>
      </div>

      {sorted.length === 0 && list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-hair bg-surface p-12 text-center shadow-2xs space-y-3" role="status">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft/60 text-2xl border border-brand/20">
            💸
          </div>
          <div>
            <p className="text-base font-bold text-ink">No expenses recorded yet</p>
            <p className="mt-1 text-xs text-ink-soft max-w-sm mx-auto">Add your first expense to calculate splits and group balances automatically.</p>
          </div>
          {canAdd && (
            <div className="pt-2">
              <Link
                to={`/trips/${tripId}/expenses/new`}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white hover:bg-blue-700 shadow-2xs active:scale-[0.98] transition-all duration-150 ease-spring"
              >
                <Plus size={16} /> Add first expense
              </Link>
            </div>
          )}
        </div>
      ) : sorted.length === 0 ? (
        <div className="rounded-2xl border border-hair bg-surface p-10 text-center shadow-2xs space-y-3" role="status">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-canvas text-xl border border-hair">
            🔍
          </div>
          <div>
            <p className="text-base font-bold text-ink">No matching expenses</p>
            <p className="mt-1 text-xs text-ink-soft">No expenses matched your filter criteria.</p>
          </div>
          <div className="pt-1">
            <button
              onClick={() => {
                setQuery("")
                setCategory("all")
                setPayer("all")
                setDateFrom("")
                setDateTo("")
              }}
              className="min-h-10 rounded-xl border border-hair bg-canvas/60 px-4 text-xs font-bold text-ink hover:bg-canvas active:scale-[0.98] transition-all duration-150 ease-spring shadow-2xs"
            >
              Clear all filters
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {(() => {
            const groups = new Map<string, any[]>()
            for (const e of sorted.slice(0, visible)) {
              const d = String(e.expense_date ?? e.date ?? "").slice(0, 10)
              const key = d || "No date"
              if (!groups.has(key)) groups.set(key, [])
              groups.get(key)!.push(e)
            }
            const catIcons: Record<string, string> = {
              food: "🍕",
              transport: "🚕",
              accommodation: "🏨",
              tickets: "🎟️",
              shopping: "🛍️",
              other: "📦",
            }
            return Array.from(groups.entries()).map(([date, items]) => (
              <div key={date} className="space-y-2">
                <p className="px-1 text-xs font-bold uppercase tracking-wider text-ink-soft">
                  {date === "No date" ? date : new Date(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                </p>
                <div className="overflow-hidden rounded-2xl border border-hair bg-surface shadow-2xs divide-y divide-hair">
                  {items.map((e: any) => {
                    const payers = e.expense_payers ?? e.payers ?? []
                    const payerNames = payers.map((p: any) => memberMap.get(p.user_id ?? p.userId) ?? "Member").join(", ")
                    const splitCount = (e.expense_splits ?? e.splits ?? []).length
                    const isDel = !!e.deleted_at
                    const queueItem = e._queueItem as QueuedExpenseItem | undefined
                    const isLocalOnly = !!e._isLocalOnly
                    const isFailed = queueItem?.status === "failed"

                    const rowContent = (
                      <>
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-canvas text-lg border border-hair shadow-2xs">
                            {catIcons[e.category] ?? "📦"}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <p className="font-semibold text-sm text-ink truncate min-w-0">{e.description}</p>
                              {isDel && (
                                <span className="shrink-0 rounded bg-owe/10 px-1.5 py-0.5 text-[10px] font-bold text-owe">
                                  Deleted
                                </span>
                              )}
                              {queueItem?.status === "pending" && (
                                <span
                                  className="shrink-0 inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300"
                                  data-testid="pending-sync-badge"
                                >
                                  <Clock size={10} /> Pending sync
                                </span>
                              )}
                              {queueItem?.status === "syncing" && (
                                <span
                                  className="shrink-0 inline-flex items-center gap-1 rounded-md border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand"
                                  data-testid="syncing-badge"
                                >
                                  <RefreshCw size={10} className="animate-spin" /> Syncing…
                                </span>
                              )}
                              {isFailed && (
                                <span
                                  className="shrink-0 inline-flex items-center gap-1 rounded-md border border-owe/30 bg-owe/10 px-1.5 py-0.5 text-[10px] font-bold text-owe"
                                  data-testid="sync-failed-badge"
                                >
                                  <AlertTriangle size={10} /> Needs attention
                                </span>
                              )}
                              {e.receipt_path && (
                                <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-hair bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-ink-soft" title="Receipt attached">
                                  <Paperclip size={10} className="text-brand" /> Receipt
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-ink-soft mt-0.5 truncate">
                              Paid by <span className="font-medium text-ink">{payerNames || "—"}</span> · Split among {splitCount} people
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 ml-3">
                          <p className="font-mono text-base font-bold text-ink tnum">
                            {formatMinor(e.amount_minor ?? e.amount ?? 0, (trip as any)?.base_currency ?? "INR")}
                          </p>
                          {isLocalOnly ? (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              {isFailed ? "Sync paused" : "Queued offline"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand group-hover:translate-x-0.5 transition-transform">
                              View details <ArrowRight size={12} />
                            </span>
                          )}
                        </div>
                      </>
                    )

                    return (
                      <div
                        key={e.id}
                        className={`${
                          isFailed
                            ? "bg-red-50/40 dark:bg-red-950/20"
                            : isDel
                              ? "opacity-60 bg-red-50/40 dark:bg-red-950/30"
                              : ""
                        }`}
                      >
                        {isLocalOnly ? (
                          <div className="flex items-center justify-between p-4">
                            {rowContent}
                          </div>
                        ) : (
                          <Link
                            to={`/trips/${tripId}/expenses/${e.id}`}
                            state={{ expensesSearch: params.toString() }}
                            className="group flex items-center justify-between p-4 transition-all duration-150 ease-spring hover:bg-canvas/60 active:scale-[0.995]"
                          >
                            {rowContent}
                          </Link>
                        )}
                        {isFailed && queueItem && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-owe/20 bg-owe-soft/30 px-4 py-2.5 text-xs">
                            <span className="font-medium text-owe">
                              {queueItem.errorMessage || "Could not sync this expense."}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void retryItem(queueItem.id)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-bold text-white hover:opacity-90"
                              >
                                <RefreshCw size={12} /> Retry
                              </button>
                              {queueItem.payload.expenseId && (
                                <Link
                                  to={`/trips/${tripId}/expenses/${queueItem.payload.expenseId}/edit`}
                                  className="inline-flex min-h-8 items-center rounded-lg border border-hair bg-surface px-2.5 text-xs font-bold text-ink hover:bg-canvas"
                                >
                                  Review & edit
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={() => void dismissItem(queueItem.id)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-owe/30 bg-surface px-2.5 text-xs font-bold text-owe hover:bg-owe-soft/50"
                              >
                                <X size={12} /> Dismiss
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))
          })()}

          {sorted.length > visible && (
            <div className="pt-2 flex flex-wrap justify-center gap-2">
              <button
                onClick={() => setVisible((v) => v + 50)}
                className="min-h-11 rounded-xl border border-hair bg-surface px-5 text-xs font-bold hover:bg-canvas active:scale-[0.98] transition-all duration-150 ease-spring shadow-2xs"
              >
                Load more ({sorted.length - visible} remaining)
              </button>
              <button
                onClick={() => setVisible(sorted.length)}
                className="min-h-11 rounded-xl border border-hair bg-surface px-5 text-xs font-bold text-brand hover:bg-canvas active:scale-[0.98] transition-all duration-150 ease-spring shadow-2xs"
              >
                Show all ({sorted.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
