import { Outlet, useParams, NavLink, Link, useLocation } from "react-router"
import { TripNavigation } from "@/components/navigation/TripNavigation"
import { tripKeys, useTrip } from "@/features/trips/hooks"
import { useTripMembers } from "@/features/trips/useMembers"
import { useExpenses } from "@/features/expenses/hooks"
import { useBalances } from "@/features/balances/hooks"
import { computeGroupCategorySummary } from "@/features/balances/categoryMath"
import { simplifyDebts } from "@/features/balances/balanceMath"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { ShareSummaryModal } from "@/features/balances/ShareSummaryModal"
import {
  Home,
  Receipt,
  Scale,
  MoreHorizontal,
  ArrowLeft,
  Plus,
  UserPlus,
  Share2,
  Info,
} from "lucide-react"
import { useEffect, useState } from "react"
import { getSupabase } from "@/lib/supabase"
import { queryClient } from "@/lib/queryClient"
import { useOnline } from "@/lib/network"

export type TripLayoutOutletContext = {
  openInviteModal: () => void
  openShareModal: () => void
}

function TripShareModalHost({
  tripId,
  trip,
  onClose,
}: {
  tripId: string
  trip: any
  onClose: () => void
}) {
  const { data: membersData, isError: membersError } = useTripMembers(tripId)
  const { data: expensesData } = useExpenses(tripId)
  const { data: balancesData, isError: balancesError } = useBalances(tripId)

  const baseCurrency = trip.base_currency ?? "INR"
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

  const netBalances: Record<string, number> = {}
  const balanceUserIds = new Set<string>()
  if (balancesData && (balancesData as any[]).length > 0) {
    for (const r of balancesData as any[]) {
      netBalances[r.user_id] = r.net_minor ?? 0
      balanceUserIds.add(r.user_id)
    }
  }

  const balancesComplete =
    !!balancesData &&
    !!membersData &&
    !membersError &&
    !balancesError &&
    memberList.every((m: any) => balanceUserIds.has(m.user_id ?? m.id))
  const simplifiedTransfers = balancesComplete ? simplifyDebts(netBalances) : []
  const groupCategorySummary = computeGroupCategorySummary(activeExpenses)

  const summaryCardOptions = {
    tripName: trip.name ?? "Trip",
    currency: baseCurrency,
    totalMinor,
    expenseCount,
    memberCount,
    destination: trip.destination,
    dates: trip.start_date && trip.end_date ? `${trip.start_date} → ${trip.end_date}` : undefined,
    transfers: simplifiedTransfers.map((tr) => ({
      fromName: memberMap.get(tr.fromId) ?? "Member",
      toName: memberMap.get(tr.toId) ?? "Member",
      amountMinor: tr.amount,
    })),
    categories: groupCategorySummary.categories.map((c) => ({
      label: c.label,
      emoji: c.emoji,
      totalMinor: c.totalMinor,
      percentage: c.percentage,
    })),
  }

  return <ShareSummaryModal open onClose={onClose} opts={summaryCardOptions} />
}

export function TripLayout() {
  const { tripId } = useParams()
  const { data: trip, isError: tripError } = useTrip(tripId!)
  const [syncStatus, setSyncStatus] = useState<"connecting" | "live" | "unavailable">("connecting")
  const [moreOpen, setMoreOpen] = useState(false)
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false)
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)
  const location = useLocation()
  const online = useOnline()
  const supabase = getSupabase()
  useEffect(() => { setMoreOpen(false) }, [location.key])
  const base = `/trips/${tripId}`
  useEffect(() => {
    setSyncStatus("connecting")
    const client = getSupabase()
    if (!client || !tripId) return
    const channel = client
      .channel(`trip:${tripId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "expenses",
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["expenses", tripId] })
          queryClient.invalidateQueries({ queryKey: ["balances", tripId] })
          queryClient.invalidateQueries({ queryKey: ["activity", tripId] })
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "settlements",
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["balances", tripId] })
          queryClient.invalidateQueries({ queryKey: ["settlements", tripId] })
          queryClient.invalidateQueries({ queryKey: ["activity", tripId] })
          queryClient.invalidateQueries({ queryKey: tripKeys.all })
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "audit_logs",
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["activity", tripId] })
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trips", filter: `id=eq.${tripId}` },
        () => queryClient.invalidateQueries({ queryKey: tripKeys.all }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trip_members", filter: `trip_id=eq.${tripId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["trip_members", tripId] })
          queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId) })
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trip_invites", filter: `trip_id=eq.${tripId}` },
        () => queryClient.invalidateQueries({ queryKey: ["invites", tripId] }),
      )
      .subscribe((status) => setSyncStatus(status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED" ? "unavailable" : "connecting"))
    return () => {
      client.removeChannel(channel)
    }
  }, [tripId])
  const bottomTabs = [
    { to: base, end: true, label: "Overview", Icon: Home },
    { to: `${base}/expenses`, label: "Expenses", Icon: Receipt },
    { to: `${base}/balances`, label: "Balances", Icon: Scale },
  ] as const

  // Proper navigation: always render chrome. Skeleton keeps nav mounted so mobile/desktop never lose navigation.
  const t = trip as any
  const headerTitle = t?.name ?? "Trip"
  const headerDestination = t?.destination ?? ""
  const baseCurrency = t?.base_currency ?? "INR"
  const dateRange = t?.start_date && t?.end_date ? `${t.start_date} → ${t.end_date}` : ""
  const locationAndDates = [headerDestination, dateRange].filter(Boolean).join(" · ")
  const isActiveLiveTrip = !!supabase && t?.status === "active"

  const outletContext: TripLayoutOutletContext = {
    openInviteModal: () => setIsInviteModalOpen(true),
    openShareModal: () => setIsShareModalOpen(true),
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-6xl flex-col bg-canvas">
      <a href="#trip-content" className="skip-link">Skip to content</a>
      <header className="border-b border-hair/60 bg-surface/95 backdrop-blur-md px-4 pt-3 pb-3.5 sm:px-8 sm:py-5 transition-colors">
        <div className="flex items-center justify-between gap-2 mb-2">
          <Link
            to="/trips"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink hover:bg-canvas/60 rounded-xl px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand -ml-2 transition-all active:scale-[0.98]"
            aria-label="Back to all trips"
          >
            <ArrowLeft size={16} aria-hidden="true" /> All trips
          </Link>
          <div className="flex items-center gap-1.5 rounded-full border border-hair/60 bg-canvas/70 px-2.5 py-1 text-xs font-medium text-ink-soft shadow-2xs backdrop-blur-xs">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                online && syncStatus === "live"
                  ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                  : "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]"
              }`}
            />
            <span className="text-[11px]">{!online ? "Offline" : !supabase ? "Demo mode" : syncStatus === "live" ? "Live sync" : syncStatus === "unavailable" ? "Sync unavailable" : "Connecting"}</span>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] sm:text-2xl font-bold tracking-tight text-ink leading-tight break-words">
              {trip ? headerTitle : tripError ? "Trip unavailable" : <span className="inline-block h-5 w-40 animate-pulse rounded bg-hair" />}
            </h1>

            {trip ? (
              <div className="mt-1.5 flex items-center gap-x-1.5 text-xs text-ink-soft min-w-0">
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    t.status === "active"
                      ? "border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border border-hair bg-canvas text-ink-soft"
                  }`}
                >
                  {t.status}
                </span>
                <span className="shrink-0 font-mono font-semibold text-ink">
                  {baseCurrency}
                </span>
                {locationAndDates && (
                  <>
                    <span aria-hidden="true" className="shrink-0 text-ink-faint">·</span>
                    <span className="min-w-0 truncate">{locationAndDates}</span>
                  </>
                )}
              </div>
            ) : tripError ? (
              <p className="mt-1 text-sm text-ink-soft">Could not load trip details.</p>
            ) : (
              <p className="mt-1.5">
                <span className="inline-block h-4 w-32 animate-pulse rounded bg-hair/60" />
              </p>
            )}
          </div>

          {isActiveLiveTrip && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to={`${base}/expenses/new`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-2xs hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98] transition-all"
                aria-label="Add new expense"
              >
                <Plus size={16} aria-hidden="true" /> Add expense
              </Link>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink shadow-2xs hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98] transition-all cursor-pointer"
                aria-label="Invite traveler"
              >
                <UserPlus size={15} className="text-brand" aria-hidden="true" /> Invite
              </button>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink shadow-2xs hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98] transition-all cursor-pointer"
                aria-label="Share trip summary"
              >
                <Share2 size={15} className="text-brand" aria-hidden="true" /> Share
              </button>
            </div>
          )}
        </div>

        {!supabase && (
          <div
            role="status"
            className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-hair/70 bg-canvas/70 px-2.5 py-1.5 text-xs text-ink-soft"
          >
            <Info size={14} className="shrink-0 text-ink-faint" aria-hidden="true" />
            <span>Read-only sample</span>
          </div>
        )}

        {t?.status === "archived" && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-hair/80 bg-canvas/80 px-3.5 py-2 text-sm font-semibold text-ink-soft shadow-2xs"
          >
            Archived — read-only. No financial or membership changes allowed.
          </div>
        )}
      </header>
      <div className="hidden md:block sticky top-0 z-20 backdrop-blur-md bg-surface/85 border-b border-hair/60 transition-colors shadow-xs">
        <TripNavigation tripId={tripId!} base={base} />
      </div>
      <div id="trip-content" className="flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:px-8 sm:pt-6 md:pb-8">
        <Outlet context={outletContext} />
      </div>

      {isInviteModalOpen && trip && (
        <InviteTravelerModal
          open
          onClose={() => setIsInviteModalOpen(false)}
          tripId={tripId!}
          tripName={headerTitle}
        />
      )}

      {isShareModalOpen && trip && (
        <TripShareModalHost
          tripId={tripId!}
          trip={trip}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-hair/60 backdrop-blur-md bg-surface/85 shadow-[0_-8px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.35)] md:hidden transition-colors"
        aria-label="Trip sections"
      >
        <div className="mx-auto grid h-[calc(60px+env(safe-area-inset-bottom,0px))] w-full max-w-6xl grid-cols-4 items-center pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
          {bottomTabs.map((t) => (
            <NavLink
              key={t.label}
              to={t.to}
              end={"end" in t && t.end}
              className={({ isActive }) =>
                `focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-[-2px] flex min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] transition-all active:scale-[0.92] ${
                  isActive ? "text-brand font-semibold" : "text-ink-soft hover:text-ink"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <t.Icon size={20} strokeWidth={isActive ? 2.4 : 2} />
                  <span style={{ fontWeight: isActive ? 600 : 500 }}>{t.label}</span>
                </>
              )}
            </NavLink>
          ))}
          <div className="relative" onKeyDown={(event) => {
            if (event.key === "Escape" && moreOpen) {
              setMoreOpen(false)
              document.getElementById("trip-more")?.focus()
            }
          }}>
            <button id="trip-more" type="button" aria-expanded={moreOpen} aria-controls={moreOpen ? "trip-more-menu" : undefined} onClick={() => setMoreOpen(!moreOpen)} className={`flex min-h-11 w-full flex-col items-center justify-center gap-1 text-[11px] focus-visible:outline-2 focus-visible:outline-brand ${location.pathname.startsWith(`${base}/activity`) || location.pathname.startsWith(`${base}/settings`) ? "font-semibold text-brand" : "text-ink-soft"}`}>
              <MoreHorizontal size={20} /><span>More</span>
            </button>
            {moreOpen && (
              <div id="trip-more-menu" className="absolute bottom-full right-2 mb-2 min-w-44 rounded-xl border border-hair bg-surface p-1 shadow-lg">
                <Link to={`${base}/activity`} onClick={() => setMoreOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">Activity</Link>
                <Link to={`${base}/settings`} onClick={() => setMoreOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">Trip settings</Link>
              </div>
            )}
          </div>
        </div>
      </nav>
    </div>
  )
}

