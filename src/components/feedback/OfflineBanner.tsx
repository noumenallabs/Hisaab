import { useOnline } from "@/lib/network"
import { useOfflineExpenseQueue } from "@/lib/offlineExpenseQueue"

export function OfflineBanner() {
  const online = useOnline()
  const { pendingCount, failedCount, isSyncing } = useOfflineExpenseQueue()

  if (!online) {
    const label =
      pendingCount > 0
        ? `Offline — ${pendingCount} ${pendingCount === 1 ? "expense" : "expenses"} queued`
        : "Offline — queueing enabled"
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className="sticky top-0 z-30 bg-amber-700 px-4 py-2.5 text-center text-sm font-semibold text-white"
      >
        {pendingCount > 0
          ? `You're offline — ${pendingCount} ${pendingCount === 1 ? "expense" : "expenses"} queued for sync. You can keep logging expenses.`
          : "You're offline — cached trips remain available and new expenses will queue for automatic sync."}
      </div>
    )
  }

  if (isSyncing || pendingCount > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Syncing queued expenses"
        className="sticky top-0 z-30 bg-brand px-4 py-2.5 text-center text-sm font-semibold text-white"
      >
        Back online — syncing {pendingCount} queued {pendingCount === 1 ? "expense" : "expenses"}…
      </div>
    )
  }

  if (failedCount > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Queued expenses need attention"
        className="sticky top-0 z-30 bg-[#c53c34] px-4 py-2.5 text-center text-sm font-semibold text-white"
      >
        {failedCount} queued {failedCount === 1 ? "expense" : "expenses"} couldn't sync — review in Expenses.
      </div>
    )
  }

  return null
}
