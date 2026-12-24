import { useEffect, useRef, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ")

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute("disabled") &&
      !el.hidden &&
      el.getAttribute("aria-hidden") !== "true" &&
      !el.closest("[hidden]") &&
      !el.closest("[inert]")
  )
}

export interface ModalDialogProps {
  open: boolean
  onClose: () => void
  preventClose?: boolean
  labelledBy?: string
  ariaLabel?: string
  describedBy?: string
  initialFocusRef?: RefObject<HTMLElement | null>
  panelId?: string
  panelClassName?: string
  variant?: "sheet" | "lightbox"
  children: ReactNode
}

export function ModalDialog({
  open,
  onClose,
  preventClose = false,
  labelledBy,
  ariaLabel,
  describedBy,
  initialFocusRef,
  panelId,
  panelClassName,
  variant = "sheet",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const preventCloseRef = useRef(preventClose)
  preventCloseRef.current = preventClose
  const initialFocusRefHolder = useRef(initialFocusRef)
  initialFocusRefHolder.current = initialFocusRef
  const handledEscapeRef = useRef(false)

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    if (!dialog) return

    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    if (typeof dialog.showModal === "function") {
      if (!dialog.open) {
        try {
          dialog.showModal()
        } catch {
          dialog.setAttribute("open", "")
        }
      }
    } else {
      dialog.setAttribute("open", "")
    }

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    const appRoot = document.getElementById("root") as (HTMLElement & { inert?: boolean }) | null
    const hadInert = appRoot ? appRoot.hasAttribute("inert") || Boolean(appRoot.inert) : false
    if (appRoot && !hadInert) {
      appRoot.setAttribute("inert", "")
      appRoot.inert = true
    }

    // Move initial focus into the dialog
    const targetInitial = initialFocusRefHolder.current?.current
    if (
      targetInitial &&
      !targetInitial.hasAttribute("disabled") &&
      !targetInitial.hidden &&
      dialog.contains(targetInitial)
    ) {
      targetInitial.focus()
    } else {
      const focusables = getFocusableElements(dialog)
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        ;(panelRef.current ?? dialog).focus()
      }
    }

    const handleCancel = (e: Event) => {
      e.preventDefault()
      if (!preventCloseRef.current && !handledEscapeRef.current) {
        onCloseRef.current()
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        if (!preventCloseRef.current) {
          handledEscapeRef.current = true
          queueMicrotask(() => {
            handledEscapeRef.current = false
          })
          onCloseRef.current()
        }
        return
      }

      if (e.key === "Tab") {
        const nodes = getFocusableElements(dialog)
        if (nodes.length === 0) {
          e.preventDefault()
          ;(panelRef.current ?? dialog).focus()
          return
        }
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        const active = document.activeElement as HTMLElement | null
        const isInside = active !== null && nodes.includes(active)

        if (!isInside) {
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

    dialog.addEventListener("cancel", handleCancel)
    window.addEventListener("keydown", handleKeyDown)

    return () => {
      dialog.removeEventListener("cancel", handleCancel)
      window.removeEventListener("keydown", handleKeyDown)

      if (typeof dialog.close === "function") {
        if (dialog.open) {
          try {
            dialog.close()
          } catch {
            dialog.removeAttribute("open")
          }
        }
      } else {
        dialog.removeAttribute("open")
      }

      document.body.style.overflow = prevOverflow

      if (appRoot && !hadInert) {
        appRoot.removeAttribute("inert")
        appRoot.inert = false
      }

      const prevFocus = prevFocusRef.current
      prevFocusRef.current = null
      if (prevFocus && prevFocus.isConnected) {
        prevFocus.focus()
      }
    }
  }, [open])

  if (!open || typeof document === "undefined") return null

  const dialogClasses =
    variant === "lightbox"
      ? "fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none border-0 bg-transparent p-4 text-ink open:flex items-center justify-center overflow-y-auto backdrop:bg-black/80 backdrop:backdrop-blur-sm animate-in fade-in duration-200"
      : "fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none border-0 bg-transparent p-0 sm:p-4 text-ink open:flex items-end justify-center sm:items-center overflow-y-auto backdrop:bg-black/70 backdrop:backdrop-blur-md"

  const panelClasses =
    variant === "lightbox"
      ? `relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-2xl bg-surface p-2 shadow-2xl focus:outline-none ${panelClassName ?? ""}`
      : `relative w-full border-t sm:border border-hair bg-surface p-6 shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:rounded-2xl sm:my-8 animate-in slide-in-from-bottom duration-250 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 focus:outline-none ${panelClassName ?? "sm:max-w-md"}`

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      className={dialogClasses}
      onClick={(e) => {
        if (e.target === e.currentTarget && !preventCloseRef.current) {
          onCloseRef.current()
        }
      }}
    >
      <div ref={panelRef} id={panelId} tabIndex={-1} className={panelClasses}>
        {children}
      </div>
    </dialog>,
    document.body
  )
}

export default ModalDialog
