import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"

export interface ModalDialogProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  variant?: "sheet" | "lightbox"
  size?: "md" | "lg"
  preventClose?: boolean
  ariaLabelledBy?: string
  ariaDescribedBy?: string
  ariaLabel?: string
  initialFocusRef?: RefObject<HTMLElement | null>
  id?: string
  dialogClassName?: string
  panelClassName?: string
  showGrabBar?: boolean
}

const EXIT_FALLBACK_MS = 320

function supportsNativeModal(dialog: HTMLDialogElement | null): boolean {
  return !!dialog && typeof dialog.showModal === "function"
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function ModalDialog({
  open,
  onClose,
  children,
  variant = "sheet",
  size = "md",
  preventClose = false,
  ariaLabelledBy,
  ariaDescribedBy,
  ariaLabel,
  initialFocusRef,
  id,
  dialogClassName = "",
  panelClassName = "",
  showGrabBar = variant === "sheet",
}: ModalDialogProps) {
  const [mounted, setMounted] = useState(open)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const preventCloseRef = useRef(preventClose)
  preventCloseRef.current = preventClose
  const openRef = useRef(open)
  openRef.current = open

  // Ensure dialog mounts synchronously when open transitions to true
  if (open && !mounted) {
    setMounted(true)
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!mounted || !dialog) return

    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }

    const isNative = supportsNativeModal(dialog)

    if (open) {
      if (!prevFocusRef.current) {
        prevFocusRef.current = document.activeElement as HTMLElement | null
      }

      if (isNative) {
        if (!dialog.open) {
          dialog.showModal()
        }
      } else {
        dialog.setAttribute("open", "")
      }

      document.body.style.overflow = "hidden"
      if (!isNative) {
        const appRoot = document.getElementById("root")
        if (appRoot) appRoot.setAttribute("aria-hidden", "true")
      }

      if (initialFocusRef?.current) {
        initialFocusRef.current.focus()
      }
    } else {
      if (isNative) {
        if (dialog.open) {
          dialog.close()
        }
      } else {
        dialog.removeAttribute("open")
      }

      document.body.style.overflow = ""
      if (!isNative) {
        const appRoot = document.getElementById("root")
        if (appRoot) appRoot.removeAttribute("aria-hidden")
      }

      const toRestore = prevFocusRef.current
      prevFocusRef.current = null
      toRestore?.focus()

      if (!isNative || prefersReducedMotion()) {
        setMounted(false)
      } else {
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null
          if (!openRef.current) {
            setMounted(false)
          }
        }, EXIT_FALLBACK_MS)
      }
    }
  }, [open, mounted, initialFocusRef])

  // Fallback Escape & Tab focus trapping for test environments without native showModal()
  useEffect(() => {
    if (!open || !mounted) return
    const dialog = dialogRef.current
    if (!dialog || supportsNativeModal(dialog)) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!preventCloseRef.current) {
          onCloseRef.current()
        }
        return
      }
      if (e.key === "Tab") {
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
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [open, mounted])

  // Cleanup on unmount while open
  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      document.body.style.overflow = ""
      const appRoot = document.getElementById("root")
      if (appRoot) appRoot.removeAttribute("aria-hidden")
      const toRestore = prevFocusRef.current
      prevFocusRef.current = null
      toRestore?.focus()
    }
  }, [])

  if (!mounted) return null

  const sizeClass = size === "lg" ? "sm:max-w-lg" : "sm:max-w-md"

  const baseDialogClasses =
    variant === "lightbox"
      ? `hissaab-dialog hissaab-dialog--lightbox max-h-[90vh] max-w-[90vw] overflow-hidden rounded-2xl border border-hair bg-surface shadow-2xl ${dialogClassName}`
      : `hissaab-dialog hissaab-dialog--sheet w-full border-t sm:border border-hair bg-surface shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:m-0 max-sm:max-w-full max-sm:rounded-t-3xl max-sm:max-h-[90dvh] max-sm:overflow-y-auto sm:rounded-2xl sm:max-h-[90dvh] sm:overflow-y-auto ${sizeClass} ${dialogClassName}`

  const basePanelClasses =
    variant === "lightbox"
      ? `p-2 ${panelClassName}`
      : `p-6 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] ${panelClassName}`

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-label={ariaLabel}
      className={baseDialogClasses.trim()}
      onCancel={(e) => {
        e.preventDefault()
        if (!preventCloseRef.current) {
          onCloseRef.current()
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !preventCloseRef.current) {
          onCloseRef.current()
        }
      }}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && !openRef.current) {
          if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current)
            closeTimerRef.current = null
          }
          setMounted(false)
        }
      }}
    >
      <div className={basePanelClasses.trim()}>
        {showGrabBar && (
          <div className="sm:hidden -mt-2 mb-4 flex justify-center" aria-hidden="true">
            <div className="h-1.5 w-12 rounded-full bg-hair" />
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}

export default ModalDialog
