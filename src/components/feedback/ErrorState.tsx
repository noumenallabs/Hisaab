import { toUserMessage } from "@/lib/errors"

export function ErrorState({
  message,
  onRetry,
  variant = "card",
}: {
  message: string
  onRetry?: () => void
  variant?: "card" | "inline"
}) {
  const safeMessage = toUserMessage(message)

  if (variant === "inline") {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-owe/20 bg-owe-soft px-4 py-3 text-sm text-owe"
      >
        <p className="font-medium text-owe">{safeMessage}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 shrink-0 rounded-xl border border-hair bg-surface px-4 text-sm font-semibold text-ink hover:bg-canvas transition-colors shadow-2xs cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="rounded-xl border border-owe/20 bg-owe-soft p-6 text-center"
    >
      <p className="text-sm font-semibold text-owe">Something went wrong</p>
      <p className="mt-1 text-sm text-ink-soft">{safeMessage}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-11 rounded-xl border border-hair bg-surface px-5 text-sm font-semibold text-ink hover:bg-canvas transition-colors shadow-2xs cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  )
}
