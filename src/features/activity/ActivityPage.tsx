import { Link, useParams } from "react-router"
import { useActivity } from "./hooks"
import { getSupabase } from "@/lib/supabase"
import { Skeleton } from "@/components/feedback/Skeleton"
import { useTripMembers } from "@/features/trips/useMembers"
import { useExpenses } from "@/features/expenses/hooks"
import { useTrip } from "@/features/trips/hooks"
import { formatActivitySummary } from "./activitySummary"
import { useState, useMemo } from "react"
import { UserAvatar } from "@/components/feedback/UserAvatar"
import { History } from "lucide-react"
import { Badge, Button, Card, SegmentedControl, type BadgeTone } from "@/components/ui"

function actionTone(action: string): BadgeTone {
  switch (action) {
    case "create":
    case "join":
      return "brand"
    case "settle":
    case "restore":
      return "owed"
    case "soft_delete":
    case "remove":
      return "owe"
    case "update":
    case "role_change":
    case "archive":
    default:
      return "warning"
  }
}

const ACTIVITY_FILTER_OPTIONS = [
  { value: "all", label: <span className="capitalize">all</span> },
  { value: "expenses", label: <span className="capitalize">expenses</span> },
  { value: "settlements", label: <span className="capitalize">settlements</span> },
  { value: "members", label: <span className="capitalize">members</span> },
] as const

type ActivityFilter = (typeof ACTIVITY_FILTER_OPTIONS)[number]["value"]

export function ActivityPage() {
  const { tripId } = useParams()
  const [filter, setFilter] = useState<ActivityFilter>("all")
  const q = useActivity(tripId!)
  const { data: trip } = useTrip(tripId!)
  const { data: members } = useTripMembers(tripId!)
  const { data: expenses } = useExpenses(tripId!)
  const baseCurrency = (trip as any)?.base_currency ?? "INR"

  const memberMap = useMemo(() => {
    const map = new Map<string, string>()
    if (members) {
      for (const m of members as any[]) {
        const id = (m.user_id ?? m.id) as string
        map.set(id, m.name ?? m.email ?? id.slice(0, 8))
      }
    }
    return map
  }, [members])

  const expensesMap = useMemo(() => {
    const map = new Map<string, any>()
    if (expenses) {
      for (const e of expenses as any[]) {
        map.set(e.id, e)
      }
    }
    return map
  }, [expenses])
  const rawPages = (q.data?.pages?.flat() ?? []) as any[]
  const pages = useMemo(() => {
    const seen = new Set<string | number>()
    return rawPages.filter((item: any) => {
      if (!item || seen.has(item.id)) return false
      seen.add(item.id)
      return true
    })
  }, [rawPages])

  const filteredPages = useMemo(() => {
    if (filter === "all") return pages
    return pages.filter((a: any) => {
      if (filter === "expenses") return ["create", "update", "soft_delete", "restore"].includes(a.action)
      if (filter === "members") return ["join", "role_change", "remove"].includes(a.action)
      if (filter === "settlements") return a.action === "settle"
      return true
    })
  }, [pages, filter])

  if (q.isError && !q.data) return <div role="alert">Unable to load activity. <button className="underline" onClick={() => q.refetch()}>Retry</button></div>

  if (q.isLoading) {
    return <Skeleton className="h-48 rounded-xl" />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-bold">Activity log</h2>
        <SegmentedControl
          options={ACTIVITY_FILTER_OPTIONS}
          value={filter}
          onChange={setFilter}
          ariaLabel="Filter activity"
          variant="brand"
          size="md"
          className="max-w-full overflow-x-auto"
        />
      </div>

      {!getSupabase() && (
        <div className="rounded-xl border border-hair bg-canvas/60 p-3 text-xs text-ink-soft">
          <span className="font-semibold text-ink">Demo mode</span> — live activity log stream requires Supabase connection.
        </div>
      )}

      {q.isError && q.data && <p role="alert">Some activity could not be refreshed. <button className="underline" onClick={() => q.refetch()}>Retry</button></p>}
      {filteredPages.length === 0 ? (
        <Card padding="lg" className="p-12 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-canvas text-ink-soft border border-hair">
            <History size={20} />
          </div>
          <div>
            <p className="text-sm font-bold text-ink">No {filter === "all" ? "" : filter} activity recorded yet</p>
            <p className="mt-1 text-xs text-ink-soft">All trip expenses, settlements, and member edits will appear here in chronological order.</p>
          </div>
        </Card>
      ) : (
        <Card padding="none" className="divide-y divide-hair overflow-hidden">
          {filteredPages.map((a: any) => {
            const actorId = a.actor_user_id as string
            const name = (memberMap.get(actorId) as string | undefined) ?? "Member"
            return (
              <div key={a.id} className="p-4 transition-all hover:bg-canvas/30">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <UserAvatar id={actorId} name={name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink break-words">{formatActivitySummary(a, name, memberMap, expensesMap, baseCurrency)}</p>
                      <p className="mt-0.5 text-xs text-ink-faint">
                        {new Date(a.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                    </div>
                  </div>
                  <Badge tone={actionTone(a.action)} size="sm" className="shrink-0 uppercase tracking-wider">
                    {a.action.replace("_", " ")}
                  </Badge>
                </div>
                {a.entity_type === "expense" && expensesMap.has(a.entity_id) && !expensesMap.get(a.entity_id)?.deleted_at && <Link className="ml-12 text-xs font-semibold text-brand underline" to={`/trips/${tripId}/expenses/${a.entity_id}`}>View expense</Link>}
                {(a.entity_type === "settlement" || a.action === "settle") && <Link className="ml-12 text-xs font-semibold text-brand underline" to={`/trips/${tripId}/balances#payment-history`}>View payment history</Link>}
                {a.changed_fields?.length > 0 && (
                  <div className="mt-2.5 rounded-lg bg-canvas/60 px-3 py-1.5 text-xs text-ink-soft border border-hair/40">
                    <span className="font-semibold text-ink">Modified fields:</span> {a.changed_fields.join(", ")}
                  </div>
                )}
              </div>
            )
          })}
        </Card>
      )}

      {q.hasNextPage && (
        <div className="text-center pt-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => q.fetchNextPage()}
            disabled={q.isFetchingNextPage}
            className="px-6 text-xs font-bold"
          >
            {q.isFetchingNextPage ? "Loading…" : "Load more activity"}
          </Button>
        </div>
      )}
    </div>
  )
}
