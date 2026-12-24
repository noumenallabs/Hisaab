import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react"
import { toUserMessage } from "@/lib/errors"

export type ToastKind = "info" | "success" | "error"

export type ToastAction = {
  label: string
  onClick: () => void | Promise<void>
}

export type ToastOptions = {
  action?: ToastAction
  durationMs?: number
}

type Toast = {
  id: number
  message: string
  kind: ToastKind
  action?: ToastAction
  pending?: boolean
}

type ToastContextValue = {
  toast: (message: string, kind?: ToastKind, options?: ToastOptions) => void
}

const Ctx = createContext<ToastContextValue | null>(null)
const defaultToastCtx: ToastContextValue = { toast: () => {} }

export function useToast() {
  const v = useContext(Ctx)
  return v ?? defaultToastCtx
}

const UNDO_TOAST_DURATION_MS = 8000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())
  const runningIdsRef = useRef<Set<number>>(new Set())

  const clearTimer = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id)
      runningIdsRef.current.delete(id)
      setToasts((prev) => prev.filter((t) => t.id !== id))
    },
    [clearTimer]
  )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  const toast = useCallback(
    (message: string, kind: ToastKind = "info", options?: ToastOptions) => {
      const id = Date.now() + Math.random()
      const action = options?.action
      setToasts((prev) => [...prev, { id, message, kind, action }])
      // error persists longer; undoable action toasts stay visible for 8s
      const ttl =
        options?.durationMs ??
        (action ? UNDO_TOAST_DURATION_MS : kind === "error" ? 6000 : 2800)
      const timer = setTimeout(() => {
        timersRef.current.delete(id)
        runningIdsRef.current.delete(id)
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, ttl)
      timersRef.current.set(id, timer)
    },
    []
  )

  const handleAction = useCallback(
    async (t: Toast) => {
      if (!t.action || runningIdsRef.current.has(t.id)) return
      runningIdsRef.current.add(t.id)
      clearTimer(t.id)
      setToasts((prev) =>
        prev.map((item) => (item.id === t.id ? { ...item, pending: true } : item))
      )
      try {
        await t.action.onClick()
        dismiss(t.id)
      } catch (err: any) {
        dismiss(t.id)
        toast(toUserMessage(err?.message ?? err), "error")
      }
    },
    [clearTimer, dismiss, toast]
  )

  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-full max-w-[min(92vw,440px)] -translate-x-1/2 flex-col gap-2.5 sm:bottom-6"
        aria-live="polite"
        aria-atomic="false"
        role="status"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            aria-live={t.kind === "error" ? "assertive" : "polite"}
            className={`animate-toast-in pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold backdrop-blur-xl transition-all shadow-lg bg-surface/95 text-ink ${
              t.kind === "error"
                ? "border-owe/40 shadow-glow-owe"
                : t.kind === "success"
                ? "border-owed/40 shadow-glow-owed"
                : "border-hair shadow-glow-brand"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`animate-badge-pop flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                  t.kind === "error"
                    ? "bg-owe/15 text-owe"
                    : t.kind === "success"
                    ? "bg-owed/15 text-owed"
                    : "bg-brand/15 text-brand"
                }`}
              >
                {t.kind === "error" ? (
                  <AlertCircle className="h-4 w-4" />
                ) : t.kind === "success" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <Info className="h-4 w-4" />
                )}
              </span>
              <span className="truncate text-ink">{t.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {t.action && (
                <button
                  type="button"
                  disabled={!!t.pending}
                  onClick={() => void handleAction(t)}
                  className="min-h-8 rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand/20 disabled:opacity-50 active:scale-[0.96] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {t.pending ? "Working…" : t.action.label}
                </button>
              )}
              <button
                type="button"
                disabled={!!t.pending}
                onClick={() => dismiss(t.id)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-canvas hover:text-ink disabled:opacity-50 active:scale-[0.90] transition-all cursor-pointer"
                aria-label="Dismiss toast"
              >
                <X className="h-4 w-4 opacity-70 hover:opacity-100" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
