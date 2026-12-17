import { Sun, Moon } from "lucide-react"
import { useTheme } from "@/lib/theme"

interface ThemeToggleProps {
  className?: string
  size?: number
  rounded?: "xl" | "full"
}

export function ThemeToggle({ className = "", size = 16, rounded = "xl" }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  const shapeClass = rounded === "full" ? "rounded-full" : "rounded-xl"

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`grid h-11 w-11 sm:h-9 sm:w-9 shrink-0 place-items-center ${shapeClass} border border-hair bg-surface text-ink-soft hover:text-ink hover:bg-canvas transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {isDark ? (
        <Sun size={size} className="text-amber-400 transition-transform duration-200 rotate-0 hover:rotate-45" />
      ) : (
        <Moon size={size} className="text-ink-soft transition-transform duration-200 rotate-0 hover:-rotate-12" />
      )}
    </button>
  )
}
