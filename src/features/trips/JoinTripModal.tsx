import { useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"
import { useAuth } from "@/lib/auth"
import { demoInviteCode } from "@/lib/demo"
import { JoinTripForm } from "./JoinTripForm"

type Props = {
  open: boolean
  onClose: () => void
  onJoined: (tripId: string) => void
}

export function JoinTripModal({ open, onClose, onJoined }: Props) {
  const { isDemo } = useAuth()
  const dialogRef = useRef<HTMLDivElement>(null)
  const prevFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    prevFocus.current = document.activeElement as HTMLElement | null

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose()
        return
      }
      if (e.key === "Tab") {
        const dialog = dialogRef.current
        if (!dialog) return
        const nodes = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
          )
        ).filter((el) => !el.hasAttribute("disabled"))
        if (!nodes.length) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    document.body.style.overflow = "hidden"
    const appRoot = document.getElementById("root")
    if (appRoot) appRoot.setAttribute("aria-hidden", "true")

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      document.body.style.overflow = ""
      if (appRoot) appRoot.removeAttribute("aria-hidden")
      prevFocus.current?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-trip-modal-title"
      aria-describedby="join-trip-modal-desc"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        className="relative w-full border-t sm:border border-hair bg-surface p-6 shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:max-w-md sm:rounded-2xl sm:my-8 animate-in slide-in-from-bottom duration-250 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95"
      >
        <div className="sm:hidden -mt-2 mb-4 flex justify-center" aria-hidden="true">
          <div className="h-1.5 w-12 rounded-full bg-hair" />
        </div>

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="join-trip-modal-title" className="text-lg font-bold text-ink">
              Join a trip
            </h2>
            <p id="join-trip-modal-desc" className="mt-1 text-xs leading-5 text-ink-soft">
              {isDemo
                ? `Explore the read-only sample with code ${demoInviteCode}.`
                : "Enter an invite code from a trip organizer to preview and join."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-11 w-11 sm:h-9 sm:w-9 shrink-0 -mr-1.5 -mt-1.5 place-items-center rounded-xl text-ink-soft hover:bg-canvas hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
            aria-label="Close join trip dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5">
          <JoinTripForm autoFocusCode onSuccess={onJoined} />
        </div>
      </div>
    </div>,
    document.body
  )
}
