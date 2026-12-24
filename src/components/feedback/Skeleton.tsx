export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-hair/60 ${className}`} />
}

export function FullPageSkeleton() {
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-canvas p-6">
      <div className="space-y-4 text-center">
        <Skeleton className="mx-auto h-10 w-48 rounded-xl" />
        <Skeleton className="mx-auto h-4 w-72 rounded-lg" />
      </div>
    </main>
  )
}

export function FormSkeleton() {
  return (
    <div className="mx-auto max-w-lg space-y-5" aria-label="Loading form" role="status">
      <Skeleton className="h-4 w-28 rounded-md" />
      <div className="rounded-2xl border border-hair bg-surface p-6 shadow-2xs space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-20 rounded" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Skeleton className="h-3 w-16 rounded" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3 w-16 rounded" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        </div>
        <div className="space-y-2 pt-2">
          <Skeleton className="h-3 w-24 rounded" />
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
          </div>
        </div>
        <div className="pt-3">
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </div>
    </div>
  )
}

export function BalancesSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading balances" role="status">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Skeleton className="h-4 w-36 rounded" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
          </div>
        </div>
        <div className="space-y-4 lg:col-span-5">
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    </div>
  )
}

export function ExpenseListSkeleton() {
  return (
    <div className="space-y-5" aria-label="Loading expenses" role="status">
      <div className="h-14 rounded-2xl border border-hair bg-surface p-3">
        <Skeleton className="h-8 w-full rounded-xl" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-4 w-28 rounded" />
        <div className="rounded-2xl border border-hair bg-surface divide-y divide-hair">
          <div className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-32 rounded" />
                <Skeleton className="h-3 w-48 rounded" />
              </div>
            </div>
            <Skeleton className="h-5 w-20 rounded" />
          </div>
          <div className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-24 rounded" />
                <Skeleton className="h-3 w-40 rounded" />
              </div>
            </div>
            <Skeleton className="h-5 w-20 rounded" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function OverviewStatGridSkeleton({ withStatus = true }: { withStatus?: boolean }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12"
      role={withStatus ? "status" : undefined}
      aria-label={withStatus ? "Loading trip stats" : undefined}
    >
      <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs sm:col-span-2 lg:col-span-5 min-w-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-28 rounded" />
          <Skeleton className="h-4 w-10 rounded-md" />
        </div>
        <Skeleton className="h-8 w-36 rounded-lg" />
        <Skeleton className="h-3.5 w-44 max-w-full rounded" />
      </div>

      <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs lg:col-span-3 min-w-0 space-y-2.5">
        <Skeleton className="h-3.5 w-24 rounded" />
        <Skeleton className="h-7 w-28 rounded-lg" />
        <Skeleton className="h-3 w-24 rounded" />
      </div>

      <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs lg:col-span-2 min-w-0 space-y-2.5">
        <Skeleton className="h-3.5 w-16 rounded" />
        <Skeleton className="h-7 w-12 rounded-lg" />
        <Skeleton className="h-3 w-20 rounded" />
      </div>

      <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs lg:col-span-2 min-w-0 space-y-2.5">
        <Skeleton className="h-3.5 w-16 rounded" />
        <Skeleton className="h-7 w-12 rounded-lg" />
        <Skeleton className="h-3 w-24 rounded" />
      </div>
    </div>
  )
}

export function OverviewLowerSectionSkeleton({ withStatus = true }: { withStatus?: boolean }) {
  return (
    <div
      className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      role={withStatus ? "status" : undefined}
      aria-label={withStatus ? "Loading trip breakdown" : undefined}
    >
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-hair/60 pb-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-40 rounded" />
              <Skeleton className="h-3 w-48 max-w-full rounded" />
            </div>
            <Skeleton className="h-3.5 w-14 rounded" />
          </div>
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-xl border border-hair bg-canvas/40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
                    <div className="space-y-1.5 min-w-0">
                      <Skeleton className="h-3.5 w-28 rounded" />
                      <Skeleton className="h-2.5 w-16 rounded" />
                    </div>
                  </div>
                  <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <Skeleton className="h-3 w-24 rounded" />
                    <Skeleton className="h-3 w-20 rounded" />
                  </div>
                  <Skeleton className="h-1.5 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-hair pb-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-36 rounded" />
              <Skeleton className="h-3 w-44 max-w-full rounded" />
            </div>
            <Skeleton className="h-3.5 w-8 rounded" />
          </div>
          <div className="space-y-2.5">
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-hair bg-canvas/40 p-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <Skeleton className="h-3.5 w-36 max-w-full rounded" />
                  <Skeleton className="h-3.5 w-20 rounded" />
                </div>
                <Skeleton className="h-8 w-24 shrink-0 rounded-lg" />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-3.5 w-20 rounded" />
          </div>
          <div className="divide-y divide-hair">
            {[0, 1, 2].map((i) => (
              <div key={i} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <Skeleton className="h-3.5 w-36 max-w-full rounded" />
                  <Skeleton className="h-2.5 w-28 rounded" />
                </div>
                <Skeleton className="h-4 w-16 shrink-0 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading trip overview" role="status">
      {/* Header Card */}
      <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-4 w-10 rounded" />
            </div>
            <Skeleton className="h-8 w-52 sm:w-72 max-w-full rounded-lg" />
            <Skeleton className="h-4 w-44 max-w-full rounded" />
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <Skeleton className="h-11 w-32 rounded-xl" />
            <Skeleton className="h-11 w-24 rounded-xl" />
            <Skeleton className="h-11 w-24 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Personal Balance Banner */}
      <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
            <div className="space-y-2 min-w-0">
              <Skeleton className="h-3.5 w-44 max-w-full rounded" />
              <Skeleton className="h-8 w-32 rounded-lg" />
            </div>
          </div>
          <Skeleton className="h-10 w-36 rounded-xl" />
        </div>
      </div>

      {/* Four-card Stat Grid */}
      <OverviewStatGridSkeleton withStatus={false} />

      {/* Lower Content Cards */}
      <OverviewLowerSectionSkeleton withStatus={false} />
    </div>
  )
}

export function ActivityListSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading activity" role="status">
      {/* Header + 4-tab filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-7 w-28 rounded-lg" />
        <div className="flex items-center gap-1 rounded-xl bg-canvas p-1 max-w-full">
          <Skeleton className="h-7 w-14 sm:w-16 rounded-lg" />
          <Skeleton className="h-7 w-16 sm:w-20 rounded-lg" />
          <Skeleton className="h-7 w-20 sm:w-24 rounded-lg" />
          <Skeleton className="h-7 w-16 sm:w-20 rounded-lg" />
        </div>
      </div>

      {/* Stacked timeline rows */}
      <div className="rounded-2xl border border-hair bg-surface divide-y divide-hair overflow-hidden shadow-2xs">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="p-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4 max-w-xs rounded" />
                <Skeleton className="h-3 w-28 rounded" />
              </div>
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}
