import { useEffect, useState } from "react"

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function useOverlayPresence(open: boolean, exitDurationMs = 180) {
  const [mounted, setMounted] = useState(open)

  if (open && !mounted) {
    setMounted(true)
  }

  useEffect(() => {
    if (open || !mounted) return
    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setMounted(false)
      return
    }
    const timer = window.setTimeout(() => {
      setMounted(false)
    }, exitDurationMs)
    return () => window.clearTimeout(timer)
  }, [open, mounted, exitDurationMs])

  return {
    mounted: open || mounted,
    state: open ? ("open" as const) : ("closed" as const),
  }
}
