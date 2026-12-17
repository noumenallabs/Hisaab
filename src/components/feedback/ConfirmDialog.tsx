import { useRef } from "react"
import { ModalDialog } from "./ModalDialog"

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  danger,
  pending,
  error,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title: string
  description: string
  confirmLabel?: string
  danger?: boolean
  pending?: boolean
  error?: string | null
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={!!pending}
      labelledBy="confirm-title"
      describedBy="confirm-desc"
      initialFocusRef={cancelRef}
      panelId="confirm-dialog"
      panelClassName="sm:max-w-md"
    >
      {/* Mobile Grab Bar */}
      <div className="sm:hidden -mt-2 mb-4 flex justify-center" aria-hidden="true">
        <div className="h-1.5 w-12 rounded-full bg-hair" />
      </div>

      <h2 id="confirm-title" className="text-lg font-bold text-ink">
        {title}
      </h2>
      <p id="confirm-desc" className="mt-2 text-sm leading-6 text-ink-soft">
        {description}
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-owe/10 px-3 py-2 text-sm text-owe">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
        <button
          ref={cancelRef}
          onClick={onClose}
          disabled={!!pending}
          className="min-h-11 rounded-xl border border-hair bg-surface px-5 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-50 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer"
        >
          Cancel
        </button>
        <button
          disabled={!!pending}
          onClick={() => {
            const r = onConfirm()
            if (!(r instanceof Promise)) onClose()
          }}
          className={`min-h-11 rounded-xl px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer ${
            danger ? "bg-owe hover:bg-red-700" : "bg-brand hover:bg-blue-700"
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalDialog>
  )
}
