export type ErrorStateProps = {
  message: string
  title?: string
  onRetry?: () => void
  retryLabel?: string
  variant?: "default" | "compact"
  className?: string
}

export function ErrorState({
  message,
  title,
  onRetry,
  retryLabel = "Retry",
  variant = "default",
  className = "",
}: ErrorStateProps) {
  if (variant === "compact") {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-owe/20 bg-owe-soft px-4 py-3 text-left ${className}`.trim()}
      >
        <div className="min-w-0 flex-1">
          {title && <p className="text-xs font-semibold text-owe">{title}</p>}
          <p className={title ? "mt-0.5 text-xs text-ink-soft" : "text-sm font-medium text-owe"}>
            {message}
          </p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 shrink-0 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-ink hover:bg-canvas transition-colors shadow-2xs cursor-pointer"
          >
            {retryLabel}
          </button>
        )}
      </div>
    )
  }

  return (
    <div
      role="alert"
      className={`rounded-xl border border-owe/20 bg-owe-soft p-6 text-center ${className}`.trim()}
    >
      <p className="text-sm font-semibold text-owe">{title ?? "Something went wrong"}</p>
      <p className="mt-1 text-sm text-ink-soft">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-11 rounded-xl border border-hair bg-surface px-5 text-sm font-semibold text-ink hover:bg-canvas transition-colors shadow-2xs cursor-pointer"
        >
          {retryLabel}
        </button>
      )}
    </div>
  )
}
