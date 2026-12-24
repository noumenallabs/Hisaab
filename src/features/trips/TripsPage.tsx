import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { ArrowRight, Plus, Upload, Users, X } from "lucide-react"
import { useTripsQuery } from "./hooks"
import { formatMinor } from "@/lib/currency"
import { Skeleton } from "@/components/feedback/Skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"

export function TripsPage() {
  const { data: trips, isLoading, error } = useTripsQuery() as any
  const navigate = useNavigate()
  const supabaseOn = !!import.meta.env.VITE_SUPABASE_URL
  const [importPickerOpen, setImportPickerOpen] = useState(false)
  const activeTrips = ((trips as any[]) ?? []).filter((t: any) => t.status === "active")

  function handleStartImport() {
    if (!supabaseOn) return
    if (activeTrips.length > 0) {
      setImportPickerOpen(true)
    } else {
      navigate("/trips/new?import=csv")
    }
  }

  return (
    <>
        {!supabaseOn && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Read-only sample: explore the example trip. Creating trips and recording expenses require a connected backend.
          </div>
        )}
        {supabaseOn && error && (
          <div className="mt-4 rounded-lg border border-owe/20 bg-owe-soft px-3 py-2 text-xs text-owe">
            Supabase error: {(error as Error).message} — check RLS / migration applied.
          </div>
        )}
        <div className="mt-10 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[.14em] text-brand">
              Your workspaces
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Trips, without the maths.
            </h1>
            <p className="mt-2 text-sm text-ink-soft">
              Choose a trip to review what’s spent, owed, and settled.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleStartImport}
              disabled={!supabaseOn}
              title={!supabaseOn ? "Import requires a connected backend" : "Import expenses from Splitwise or CSV"}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-hair bg-surface px-4 text-sm font-semibold hover:bg-canvas disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition-all cursor-pointer"
            >
              <Upload size={16} className="text-brand" /> Import CSV
            </button>
            <Link
              to="/join"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-hair bg-surface px-4 text-sm font-semibold hover:bg-canvas active:scale-[0.98] transition-all cursor-pointer"
            >
              <Users size={17} /> Join trip
            </Link>
            <Link
              to="/trips/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white hover:bg-blue-700 active:scale-[0.98] transition-all cursor-pointer shadow-2xs"
            >
              <Plus size={17} /> New trip
            </Link>
          </div>
        </div>
        {isLoading ? (
          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-48 rounded-2xl" />
            <Skeleton className="h-48 rounded-2xl" />
            <Skeleton className="h-48 rounded-2xl" />
          </div>
        ) : error ? null : !trips?.length ? (
          <div className="mt-8">
            <EmptyState
              title="No trips yet"
              description="Create a trip, join with an invite code, or import an existing Splitwise or CSV group."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    to="/trips/new"
                    className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 active:scale-[0.98] transition-all"
                  >
                    Create trip
                  </Link>
                  <button
                    type="button"
                    onClick={handleStartImport}
                    disabled={!supabaseOn}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-hair bg-surface px-5 text-sm font-bold text-ink shadow-2xs hover:bg-canvas disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Upload size={16} className="text-brand" /> Import from CSV
                  </button>
                </div>
              }
            />
          </div>
        ) : (
          <section className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {trips.map((t: any) => (
              <Link
                key={t.id}
                to={`/trips/${t.id}`}
                className="group relative overflow-hidden rounded-2xl border border-hair bg-surface p-6 shadow-2xs transition-all active:scale-[0.98] hover:border-hair/80"
              >
                <div className="relative flex items-start justify-between">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      t.status === "active"
                        ? "border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : t.status === "settled"
                        ? "border border-blue-500/20 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                        : "border border-hair bg-canvas/80 text-ink-soft"
                    }`}
                  >
                    {t.status}
                  </span>
                  <ArrowRight
                    size={18}
                    className="text-ink-faint transition-transform group-hover:translate-x-1 group-hover:text-brand"
                  />
                </div>
                <h2 className="relative mt-6 text-xl font-bold tracking-tight text-ink group-hover:text-brand transition-colors truncate">
                  {t.name}
                </h2>
                <p className="relative mt-1 text-xs text-ink-soft truncate">
                  📍 {t.destination || "Flexible"} · {t.start_date ?? t.dates ?? "Dates TBD"}
                </p>
                <div className="relative mt-6 grid grid-cols-3 gap-2 border-t border-hair pt-4 text-xs">
                  <span className="min-w-0">
                    <b className="block font-mono text-sm font-bold text-ink tnum tabular-nums truncate">
                      {t.total || t.total_minor ? formatMinor(t.total ?? t.total_minor ?? 0, t.base_currency ?? "INR") : "—"}
                    </b>
                    <span className="text-ink-faint text-[10px] truncate block">Tracked</span>
                  </span>
                  <span className="min-w-0">
                    <b className="block text-sm font-bold text-ink truncate">
                      {t.memberCount ?? "—"}
                    </b>
                    <span className="text-ink-faint text-[10px] truncate block">Travelers</span>
                  </span>
                  <span className="min-w-0">
                    <b className="block text-sm font-bold text-ink capitalize truncate">
                      {t.role ?? "member"}
                    </b>
                    <span className="text-ink-faint text-[10px] truncate block">Your role</span>
                  </span>
                </div>
              </Link>
            ))}
          </section>
        )}

        {importPickerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-trip-picker-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setImportPickerOpen(false)}
              aria-hidden="true"
            />
            <div className="relative w-full max-w-md rounded-2xl border border-hair bg-surface p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="import-trip-picker-title" className="text-base font-bold text-ink">
                    Import CSV or Splitwise
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-soft">
                    Choose an active trip to import expenses into, or start a new trip.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setImportPickerOpen(false)}
                  aria-label="Close trip selector"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-canvas hover:text-ink cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {activeTrips.map((t: any) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setImportPickerOpen(false)
                      navigate(`/trips/${t.id}/expenses?import=csv`)
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-hair bg-canvas/40 px-4 py-3 text-left hover:border-brand/50 hover:bg-canvas transition-all cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink truncate">{t.name}</p>
                      <p className="text-xs text-ink-soft truncate">
                        {t.destination || "Flexible"} · {t.base_currency ?? "INR"}
                      </p>
                    </div>
                    <ArrowRight size={16} className="text-brand shrink-0 ml-2" />
                  </button>
                ))}
              </div>
              <div className="border-t border-hair pt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportPickerOpen(false)
                    navigate("/trips/new?import=csv")
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Plus size={14} /> Create new trip &amp; import
                </button>
                <button
                  type="button"
                  onClick={() => setImportPickerOpen(false)}
                  className="min-h-10 rounded-xl border border-hair px-4 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
    </>
  )
}
