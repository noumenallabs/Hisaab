import { useRef, type KeyboardEvent, type ReactNode } from "react"

export interface SegmentedOption<T extends string = string> {
  value: T
  label: ReactNode
  disabled?: boolean
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  variant?: "brand" | "surface"
  size?: "sm" | "md"
  className?: string
  fullWidth?: boolean
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  variant = "brand",
  size = "md",
  className = "",
  fullWidth = false,
}: SegmentedControlProps<T>) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  function selectIndex(nextIndex: number) {
    const option = options[nextIndex]
    if (!option || option.disabled) return
    onChange(option.value)
    tabRefs.current[nextIndex]?.focus()
  }

  function findNextEnabled(startIndex: number, step: 1 | -1): number {
    const len = options.length
    if (len === 0) return -1
    for (let offset = 1; offset <= len; offset++) {
      const idx = (startIndex + step * offset + len) % len
      if (!options[idx].disabled) return idx
    }
    return -1
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault()
      const next = findNextEnabled(index, 1)
      if (next !== -1) selectIndex(next)
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault()
      const prev = findNextEnabled(index, -1)
      if (prev !== -1) selectIndex(prev)
    } else if (e.key === "Home") {
      e.preventDefault()
      const first = options.findIndex((o) => !o.disabled)
      if (first !== -1) selectIndex(first)
    } else if (e.key === "End") {
      e.preventDefault()
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i].disabled) {
          selectIndex(i)
          break
        }
      }
    }
  }

  const sizeClass = size === "md" ? "min-h-11 px-3 text-xs" : "min-h-9 px-2.5 text-xs"

  const activeClass =
    variant === "brand"
      ? "bg-brand text-white font-bold shadow-xs"
      : "bg-surface text-brand font-bold shadow-2xs border border-hair/60"

  const inactiveClass =
    "text-ink-soft font-semibold hover:text-ink hover:bg-surface/60"

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-xl border border-hair bg-canvas p-1 ${fullWidth ? "w-full" : ""} ${className}`.trim()}
    >
      {options.map((opt, index) => {
        const isSelected = opt.value === value
        return (
          <button
            key={opt.value}
            ref={(el) => {
              tabRefs.current[index] = el
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`inline-flex flex-1 items-center justify-center rounded-lg whitespace-nowrap cursor-pointer tactile-press transition-colors disabled:opacity-50 disabled:pointer-events-none ${sizeClass} ${isSelected ? activeClass : inactiveClass}`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

export default SegmentedControl
