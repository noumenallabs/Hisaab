import { useEffect, useRef, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"

export type DialogSize = "sm" | "md" | "lg" | "full"
export type DialogPresentation = "sheet" | "lightbox"

export interface DialogProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  size?: DialogSize
  presentation?: DialogPresentation
  disableDismiss?: boolean
  initialFocusRef?: RefObject<HTMLElement | null>
  showGrabBar?: boolean
  id?: string
  ariaLabel?: string
  ariaLabelledBy?: string
  ariaDescribedBy?: string
  panelClassName?: string
  backdropClassName?: string
}

const FOCUSABLE_SELECTOR =
  "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"

const SIZE_CLASSES: Record<DialogSize, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  full: "max-w-[90vw] max-h-[90vh]",
}

let activeDialogCount = 0

function lockBodyScroll() {
  activeDialogCount += 1
  if (activeDialogCount === 1) {
    document.body.style.overflow = "hidden"
    const appRoot = document.getElementById("root")
    if (appRoot) appRoot.setAttribute("aria-hidden", "true")
  }
}

function unlockBodyScroll() {
  activeDialogCount = Math.max(0, activeDialogCount - 1)
  if (activeDialogCount === 0) {
    document.body.style.overflow = ""
    const appRoot = document.getElementById("root")
    if (appRoot) appRoot.removeAttribute("aria-hidden")
  }
}

export function Dialog({
  open,
  onClose,
  children,
  size = "md",
  presentation = "sheet",
  disableDismiss = false,
  initialFocusRef,
  showGrabBar = presentation === "sheet",
  id,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  panelClassName = "",
  backdropClassName = "",
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const disableDismissRef = useRef(disableDismiss)
  disableDismissRef.current = disableDismiss

  useEffect(() => {
    if (!open) return

    prevFocusRef.current = document.activeElement as HTMLElement | null
    lockBodyScroll()

    const focusInitial = () => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus()
        return
      }
      const panel = panelRef.current
      if (!panel) return
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => !el.hasAttribute("disabled") && el.tabIndex !== -1)
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        panel.focus()
      }
    }

    focusInitial()

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!disableDismissRef.current) {
          e.stopPropagation()
          onCloseRef.current()
        }
        return
      }

      if (e.key === "Tab") {
        const panel = panelRef.current
        if (!panel) return
        const nodes = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => !el.hasAttribute("disabled") && el.tabIndex !== -1)

        if (nodes.length === 0) {
          e.preventDefault()
          panel.focus()
          return
        }

        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        const active = document.activeElement as HTMLElement | null

        if (!active || !panel.contains(active)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        } else if (e.shiftKey && active === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && active === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      unlockBodyScroll()
      prevFocusRef.current?.focus()
    }
  }, [open, initialFocusRef])

  if (!open || typeof document === "undefined") return null

  const isLightbox = presentation === "lightbox"

  const wrapperClass = isLightbox
    ? "fixed inset-0 z-50 flex items-center justify-center p-4"
    : "fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 overflow-y-auto"

  const defaultBackdropClass = isLightbox
    ? "fixed inset-0 bg-black/80 backdrop-blur-sm animate-dialog-backdrop"
    : "fixed inset-0 bg-black/70 backdrop-blur-md animate-dialog-backdrop"

  const defaultPanelClass = isLightbox
    ? `relative overflow-hidden rounded-2xl bg-surface p-2 shadow-2xl animate-dialog-panel ${SIZE_CLASSES[size]}`
    : `relative w-full border-t sm:border border-hair bg-surface p-6 shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:rounded-2xl sm:my-8 animate-dialog-panel ${SIZE_CLASSES[size]}`

  return createPortal(
    <div
      className={wrapperClass}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
    >
      <div
        className={`${defaultBackdropClass} ${backdropClassName}`.trim()}
        onClick={() => {
          if (!disableDismiss) onClose()
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        id={id}
        tabIndex={-1}
        className={`${defaultPanelClass} ${panelClassName}`.trim()}
      >
        {showGrabBar && (
          <div className="sm:hidden -mt-2 mb-4 flex justify-center" aria-hidden="true">
            <div className="h-1.5 w-12 rounded-full bg-hair" />
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  )
}

export default Dialog
