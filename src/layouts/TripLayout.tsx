import { Outlet, useParams, NavLink, Link, useLocation } from "react-router"
import { TripNavigation } from "@/components/navigation/TripNavigation"
import { tripKeys, useTrip } from "@/features/trips/hooks"
import { useTripMembers } from "@/features/trips/useMembers"
import { useExpenses } from "@/features/expenses/hooks"
import { useBalances } from "@/features/balances/hooks"
import { simplifyDebts } from "@/features/balances/balanceMath"
import { computeGroupCategorySummary } from "@/features/balances/categoryMath"
import { Home, Receipt, Scale, MoreHorizontal, ArrowLeft, Plus, UserPlus, Share2 } from "lucide-react"
import { lazy, Suspense, useEffect, useState } from "react"
import { getSupabase } from "@/lib/supabase"
import { queryClient } from "@/lib/queryClient"
import { useOnline } from "@/lib/network"

const InviteTravelerModal = lazy(() =>
  import("@/features/trips/InviteTravelerModal").then((m) => ({ default: m.InviteTravelerModal }))
)
const ShareSummaryModal = lazy(() =>
  import("@/features/balances/ShareSummaryModal").then((m) => ({ default: m.ShareSummaryModal }))
)

function TripHeaderShareModal({
  tripId,
  trip,
  onClose,
}: {
  tripId: string
  trip: any
  onClose: () => void
}) {
  const { data: membersData } = useTripMembers(tripId)
  const { data: expensesData } = useExpenses(tripId)
  const { data: balancesData } = useBalances(tripId)

  const memberList = (membersData as any[]) ?? []
  const memberMap = new Map<string, string>(
    memberList.map((m: any) => [
      String(m.user_id ?? m.id),
      String(m.name ?? m.email ?? (m.user_id ?? m.id)?.slice(0, 8)),
    ])
  )
  const activeExpenses = ((expensesData as any[]) ?? []).filter((e: any) => !e.deleted_at && !e.deleted)
  const totalMinor = activeExpenses.reduce((s: number, e: any) => s + (e.amount_minor ?? e.amount ?? 0), 0)
  const netBalances: Record<string, number> = {}
  if (balancesData && (balancesData as any[]).length > 0) {
    for (const r of balancesData as any[]) {
      netBalances[r.user_id] = r.net_minor ?? 0
    }
  }
  const simplifiedTransfers = simplifyDebts(netBalances)
  const groupCategorySummary = computeGroupCategorySummary(activeExpenses)

  return (
    <ShareSummaryModal
      open
      onClose={onClose}
      opts={{
        tripName: trip?.name ?? "Trip",
        currency: trip?.base_currency ?? "INR",
        totalMinor,
        expenseCount: activeExpenses.length,
        memberCount: memberList.length,
        destination: trip?.destination,
        dates: trip?.start_date && trip?.end_date ? `${trip.start_date} → ${trip.end_date}` : trip?.start_date,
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
      }}
    />
  )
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
    const supabase = getSupabase()
    if (!supabase || !tripId) return
    const channel = supabase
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
      supabase.removeChannel(channel)
    }
  }, [tripId])
  const bottomTabs = [
    { to: base, end: true, label: "Overview", Icon: Home },
    { to: `${base}/expenses`, label: "Expenses", Icon: Receipt },
    { to: `${base}/balances`, label: "Balances", Icon: Scale },
  ] as const

  // Proper navigation: always render chrome. Skeleton keeps nav mounted so mobile/desktop never lose navigation.
  const t = trip as any
  const headerTitle = t?.name ?? (tripId ? "Trip" : "Trip")
  const headerDestination = t?.destination ?? ""
  const headerDates =
    t?.start_date && t?.end_date
      ? `${t.start_date} → ${t.end_date}`
      : t?.start_date ?? ""
  const baseCurrency = t?.base_currency ?? ""
  const canShowActiveActions = !!supabase && t?.status === "active"

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-6xl flex-col bg-canvas">
      <a href="#trip-content" className="skip-link">Skip to content</a>
      <header className="border-b border-hair/60 bg-surface/90 backdrop-blur-md px-4 py-3.5 sm:px-8 sm:py-5 transition-colors">
        <div className="flex items-center justify-between mb-2">
          <Link
            to="/trips"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-soft hover:text-ink hover:bg-canvas/60 rounded-xl px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand -ml-1 transition-all active:scale-[0.98]"
            aria-label="Back to all trips"
          >
            <ArrowLeft size={16} /> All trips
          </Link>
          <div className="flex items-center gap-1.5 rounded-full border border-hair/60 bg-canvas/70 px-2.5 py-1 text-xs font-medium text-ink-soft shadow-2xs backdrop-blur-xs">
            <span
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
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-ink-soft">
              {trip ? (
                <>
                  {headerDestination && <span className="font-medium text-ink-soft break-words">{headerDestination}</span>}
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      t.status === "active"
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border border-hair/60 bg-canvas text-ink-soft"
                    }`}
                  >
                    {t.status}
                  </span>
                  {headerDates && (
                    <>
                      <span aria-hidden="true" className="text-ink-faint">·</span>
                      <span className="font-mono text-xs text-ink-soft tnum">{headerDates}</span>
                    </>
                  )}
                  {baseCurrency && (
                    <>
                      <span aria-hidden="true" className="text-ink-faint">·</span>
                      <span className="rounded-md border border-hair/60 bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                        {baseCurrency}
                      </span>
                    </>
                  )}
                </>
              ) : tripError ? (
                <span>Could not load trip details.</span>
              ) : (
                <span className="inline-block h-4 w-32 animate-pulse rounded bg-hair/60" />
              )}
            </div>
          </div>

          {canShowActiveActions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to={`${base}/expenses/new`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-2xs hover:opacity-95 active:scale-[0.98] transition-all"
                aria-label="Add new expense"
              >
                <Plus size={15} /> Add expense
              </Link>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink shadow-2xs hover:bg-canvas active:scale-[0.98] transition-all cursor-pointer"
                aria-label="Invite traveler"
              >
                <UserPlus size={15} className="text-brand" /> Invite
              </button>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink shadow-2xs hover:bg-canvas active:scale-[0.98] transition-all cursor-pointer"
                aria-label="Share trip summary"
              >
                <Share2 size={15} className="text-brand" /> Share
              </button>
            </div>
          )}
        </div>
        {t?.status === "archived" && (
          <div role="alert" className="mt-3 rounded-xl border border-hair/80 bg-canvas/80 px-3.5 py-2 text-sm font-semibold text-ink-soft shadow-2xs">
            Archived — read-only. No financial or membership changes allowed.
          </div>
        )}
      </header>
      <div className="hidden md:block sticky top-0 z-20 backdrop-blur-md bg-surface/85 border-b border-hair/60 transition-colors shadow-xs">
        <TripNavigation tripId={tripId!} base={base} />
      </div>
      <div id="trip-content" className="flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:px-8 sm:pt-8 md:pb-8">
        <Outlet />
      </div>
      {isInviteModalOpen && tripId && (
        <Suspense fallback={null}>
          <InviteTravelerModal
            open
            onClose={() => setIsInviteModalOpen(false)}
            tripId={tripId}
            tripName={t?.name ?? "Trip"}
          />
        </Suspense>
      )}
      {isShareModalOpen && tripId && trip && (
        <Suspense fallback={null}>
          <TripHeaderShareModal
            tripId={tripId}
            trip={trip}
            onClose={() => setIsShareModalOpen(false)}
          />
        </Suspense>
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

