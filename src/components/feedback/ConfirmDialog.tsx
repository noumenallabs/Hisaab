import { useRef } from "react"
import { Button, Dialog } from "@/components/ui"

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
    <Dialog
      open={open}
      onClose={onClose}
      id="confirm-dialog"
      size="md"
      disableDismiss={!!pending}
      initialFocusRef={cancelRef}
      ariaLabelledBy="confirm-title"
      ariaDescribedBy="confirm-desc"
    >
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
        <Button
          ref={cancelRef}
          variant="secondary"
          onClick={onClose}
          disabled={!!pending}
          className="px-5"
        >
          Cancel
        </Button>
        <Button
          variant={danger ? "danger" : "primary"}
          disabled={!!pending}
          onClick={() => {
            const r = onConfirm()
            if (!(r instanceof Promise)) onClose()
          }}
          className="px-5"
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}
