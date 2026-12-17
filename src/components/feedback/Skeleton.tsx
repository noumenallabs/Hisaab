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

export function PersonalStandingSkeleton() {
  return (
    <div
      className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs"
      role="status"
      aria-label="Loading personal balance"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="space-y-2 min-w-0">
            <Skeleton className="h-3 w-44 rounded" />
            <Skeleton className="h-8 sm:h-9 w-36 rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-10 w-36 shrink-0 rounded-xl" />
      </div>
    </div>
  )
}

export function QuickSettlementsSkeleton() {
  return (
    <div
      className="mt-4 space-y-2.5"
      role="status"
      aria-label="Loading quick settlements"
    >
      {[0, 1].map((row) => (
        <div
          key={row}
          className="flex items-center justify-between gap-3 rounded-xl border border-hair bg-canvas/40 p-3 shadow-2xs"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-40 rounded" />
            <Skeleton className="h-3.5 w-20 rounded" />
          </div>
          <Skeleton className="h-8 w-28 shrink-0 rounded-lg" />
        </div>
      ))}
    </div>
  )
}

export function TripOverviewSkeleton() {
  return (
    <div
      className="space-y-6"
      role="status"
      aria-label="Loading trip overview"
    >
      {/* Top Header Card */}
      <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-4 w-10 rounded" />
            </div>
            <Skeleton className="h-8 sm:h-9 w-56 rounded-lg" />
            <Skeleton className="h-4 w-48 rounded" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Skeleton className="h-11 w-32 rounded-xl" />
            <Skeleton className="h-11 w-24 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Personal Standing Hero Card */}
      <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
            <div className="space-y-2 min-w-0">
              <Skeleton className="h-3 w-44 rounded" />
              <Skeleton className="h-8 sm:h-9 w-36 rounded-lg" />
            </div>
          </div>
          <Skeleton className="h-10 w-36 shrink-0 rounded-xl" />
        </div>
      </div>

      {/* Top Stat Cards Hierarchy */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
        <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs sm:col-span-2 lg:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-28 rounded" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>
          <Skeleton className="h-8 sm:h-9 w-40 rounded-lg" />
          <Skeleton className="h-3.5 w-44 rounded" />
        </div>
        <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs lg:col-span-3 space-y-2.5">
          <Skeleton className="h-3 w-24 rounded" />
          <Skeleton className="h-7 w-28 rounded-lg" />
          <Skeleton className="h-3 w-24 rounded" />
        </div>
        <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs lg:col-span-2 space-y-2.5">
          <Skeleton className="h-3 w-20 rounded" />
          <Skeleton className="h-7 w-12 rounded-lg" />
          <Skeleton className="h-3 w-20 rounded" />
        </div>
        <div className="rounded-2xl border border-hair bg-surface p-5 shadow-2xs lg:col-span-2 space-y-2.5">
          <Skeleton className="h-3 w-20 rounded" />
          <Skeleton className="h-7 w-12 rounded-lg" />
          <Skeleton className="h-3 w-24 rounded" />
        </div>
      </div>

      {/* Lower Two-Column Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs lg:col-span-7 space-y-4">
          <Skeleton className="h-5 w-40 rounded" />
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="h-8 w-8 rounded-full" />
                    <Skeleton className="h-4 w-28 rounded" />
                  </div>
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-hair pb-3">
              <div className="space-y-1.5">
                <Skeleton className="h-5 w-36 rounded" />
                <Skeleton className="h-3 w-44 rounded" />
              </div>
              <Skeleton className="h-4 w-8 rounded" />
            </div>
            <div className="space-y-2.5">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 rounded-xl border border-hair bg-canvas/40 p-3"
                >
                  <div className="space-y-1.5 flex-1">
                    <Skeleton className="h-3.5 w-40 rounded" />
                    <Skeleton className="h-3.5 w-20 rounded" />
                  </div>
                  <Skeleton className="h-8 w-24 rounded-lg" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ActivitySkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading activity">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-7 w-32 rounded-lg" />
        <Skeleton className="h-11 sm:h-9 w-full sm:w-80 rounded-full" />
      </div>
      <div className="rounded-2xl border border-hair bg-surface divide-y divide-hair overflow-hidden shadow-2xs">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="p-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4 rounded" />
                <Skeleton className="h-3 w-36 rounded" />
              </div>
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function ExpenseDetailSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading expense">
      <Skeleton className="h-5 w-32 rounded-md" />
      <div className="rounded-xl border border-hair bg-surface p-6 shadow-sm space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-4 w-28 rounded" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-8 w-32 rounded-lg" />
          <Skeleton className="h-3 w-52 rounded" />
          <Skeleton className="h-3 w-48 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {[0, 1].map((col) => (
            <div
              key={col}
              className="rounded-xl border border-hair bg-canvas/30 p-4 shadow-2xs space-y-3"
            >
              <Skeleton className="h-3 w-16 rounded" />
              <div className="space-y-2.5">
                {[0, 1].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-6 w-6 rounded-full" />
                      <Skeleton className="h-4 w-24 rounded" />
                    </div>
                    <Skeleton className="h-4 w-16 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
