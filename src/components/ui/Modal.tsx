import {
  useEffect,
  useRef,
  type FormEventHandler,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ")

const openModalStack: symbol[] = []
let savedBodyOverflow: string | null = null

function setAppRootHidden(hidden: boolean) {
  const appRoot = document.getElementById("root") as
    | (HTMLElement & { inert?: boolean })
    | null
  if (!appRoot) return
  if (hidden) {
    appRoot.setAttribute("aria-hidden", "true")
    appRoot.setAttribute("inert", "")
    if ("inert" in appRoot) {
      appRoot.inert = true
    }
  } else {
    appRoot.removeAttribute("aria-hidden")
    appRoot.removeAttribute("inert")
    if ("inert" in appRoot) {
      appRoot.inert = false
    }
  }
}

function lockBackground(modalId: symbol) {
  const wasEmpty = openModalStack.length === 0
  openModalStack.push(modalId)
  if (wasEmpty) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    setAppRootHidden(true)
  }
}

function unlockBackground(modalId: symbol) {
  const idx = openModalStack.lastIndexOf(modalId)
  if (idx !== -1) {
    openModalStack.splice(idx, 1)
  }
  if (openModalStack.length === 0) {
    document.body.style.overflow = savedBodyOverflow ?? ""
    savedBodyOverflow = null
    setAppRootHidden(false)
  }
}

function isTopModal(modalId: symbol) {
  return openModalStack[openModalStack.length - 1] === modalId
}

function isFocusableElement(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false
  if (el.hasAttribute("disabled")) return false
  if (el.getAttribute("aria-disabled") === "true") return false
  if (el.closest("[hidden]")) return false
  if (el.tabIndex < 0) return false
  return true
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(isFocusableElement)
}

export function ModalCloseButton({
  onClick,
  ariaLabel = "Close dialog",
  disabled = false,
  className = "",
}: {
  onClick: () => void
  ariaLabel?: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft hover:bg-canvas hover:text-ink disabled:opacity-50 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 cursor-pointer ${className}`.trim()}
    >
      <X size={18} aria-hidden="true" />
    </button>
  )
}

export interface ModalProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  variant?: "sheet" | "lightbox"
  size?: "md" | "lg"
  as?: "div" | "form"
  onSubmit?: FormEventHandler<HTMLFormElement>
  panelId?: string
  ariaLabelledBy?: string
  ariaDescribedBy?: string
  ariaLabel?: string
  initialFocusRef?: RefObject<HTMLElement | null>
  disableDismiss?: boolean
  showGrabBar?: boolean
  showCloseButton?: boolean
  closeButtonLabel?: string
  panelClassName?: string
  backdropClassName?: string
  containerClassName?: string
}

export function Modal({
  open,
  onClose,
  children,
  variant = "sheet",
  size = "md",
  as = "div",
  onSubmit,
  panelId,
  ariaLabelledBy,
  ariaDescribedBy,
  ariaLabel,
  initialFocusRef,
  disableDismiss = false,
  showGrabBar,
  showCloseButton = false,
  closeButtonLabel = "Close dialog",
  panelClassName = "",
  backdropClassName = "",
  containerClassName = "",
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | HTMLFormElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const disableDismissRef = useRef(disableDismiss)
  disableDismissRef.current = disableDismiss
  const initialFocusRefHolder = useRef(initialFocusRef)
  initialFocusRefHolder.current = initialFocusRef

  useEffect(() => {
    if (!open || typeof document === "undefined") return

    const modalId = Symbol("modal")
    const prevFocus = document.activeElement as HTMLElement | null
    lockBackground(modalId)

    const panel = panelRef.current
    if (panel) {
      const requested = initialFocusRefHolder.current?.current ?? null
      if (isFocusableElement(requested) && panel.contains(requested)) {
        requested.focus()
      } else {
        const focusables = getFocusableElements(panel)
        if (focusables.length > 0) {
          focusables[0].focus()
        } else {
          panel.focus()
        }
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(modalId)) return

      if (e.key === "Escape") {
        if (!disableDismissRef.current) {
          e.preventDefault()
          onCloseRef.current()
        }
        return
      }

      if (e.key === "Tab") {
        const currentPanel = panelRef.current
        if (!currentPanel) return
        const nodes = getFocusableElements(currentPanel)
        if (nodes.length === 0) {
          e.preventDefault()
          currentPanel.focus()
          return
        }

        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        const active = document.activeElement as HTMLElement | null

        if (!active || !currentPanel.contains(active)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
          return
        }

        if (e.shiftKey && (active === first || active === currentPanel)) {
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
      unlockBackground(modalId)
      if (prevFocus && prevFocus.isConnected) {
        prevFocus.focus()
      }
    }
  }, [open])

  if (!open || typeof document === "undefined") return null

  const isSheet = variant === "sheet"
  const shouldShowGrabBar = showGrabBar ?? isSheet
  const maxWidthClass = size === "lg" ? "sm:max-w-lg" : "sm:max-w-md"

  const rootContainerClasses = isSheet
    ? `fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 overflow-y-auto ${containerClassName}`.trim()
    : `fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto ${containerClassName}`.trim()

  const backdropClasses = isSheet
    ? `fixed inset-0 bg-black/70 backdrop-blur-md animate-modal-backdrop ${backdropClassName}`.trim()
    : `fixed inset-0 bg-black/80 backdrop-blur-sm animate-modal-backdrop ${backdropClassName}`.trim()

  const panelClasses = isSheet
    ? `relative w-full border-t sm:border border-hair bg-surface p-6 shadow-2xl outline-none max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] ${maxWidthClass} sm:rounded-2xl sm:my-8 animate-modal-panel ${panelClassName}`.trim()
    : `relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-2xl bg-surface p-2 shadow-2xl outline-none animate-modal-dialog ${panelClassName}`.trim()

  const handleBackdropClick = () => {
    if (!disableDismissRef.current) {
      onCloseRef.current()
    }
  }

  const panelContent = (
    <>
      {shouldShowGrabBar && (
        <div
          className="sm:hidden -mt-2 mb-4 flex justify-center"
          aria-hidden="true"
        >
          <div className="h-1.5 w-12 rounded-full bg-hair" />
        </div>
      )}
      {showCloseButton && (
        <div className="absolute right-4 top-4 z-10">
          <ModalCloseButton
            onClick={handleBackdropClick}
            ariaLabel={closeButtonLabel}
            disabled={disableDismiss}
          />
        </div>
      )}
      {children}
    </>
  )

  return createPortal(
    <div
      className={rootContainerClasses}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-label={ariaLabel}
    >
      <div
        className={backdropClasses}
        onClick={handleBackdropClick}
        aria-hidden="true"
      />
      {as === "form" ? (
        <form
          ref={(el) => {
            panelRef.current = el
          }}
          id={panelId}
          tabIndex={-1}
          onSubmit={onSubmit}
          className={panelClasses}
        >
          {panelContent}
        </form>
      ) : (
        <div
          ref={(el) => {
            panelRef.current = el
          }}
          id={panelId}
          tabIndex={-1}
          className={panelClasses}
        >
          {panelContent}
        </div>
      )}
    </div>,
    document.body,
  )
}

export default Modal
