import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"

export interface SegmentedOption<T extends string = string> {
  value: T
  label: ReactNode
  ariaLabel?: string
  disabled?: boolean
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  variant?: "brand" | "surface"
  size?: "sm" | "md"
  layout?: "auto" | "equal"
  fullWidth?: boolean
  className?: string
}

interface PillMetrics {
  left: number
  width: number
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  variant = "brand",
  size = "md",
  layout = "auto",
  fullWidth = false,
  className = "",
}: SegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [pill, setPill] = useState<PillMetrics | null>(null)
  const [enableTransition, setEnableTransition] = useState(false)
  const hasMeasuredRef = useRef(false)

  const activeIndex = options.findIndex((opt) => opt.value === value)
  const canMeasure = typeof ResizeObserver !== "undefined"

  const measure = useCallback(() => {
    if (!canMeasure) {
      setPill(null)
      return
    }
    const track = trackRef.current
    const activeButton = activeIndex >= 0 ? buttonRefs.current[activeIndex] : null
    if (!track || !activeButton) {
      setPill(null)
      return
    }

    const trackRect = track.getBoundingClientRect()
    const buttonRect = activeButton.getBoundingClientRect()

    if (buttonRect.width <= 0 || trackRect.width <= 0) {
      setPill(null)
      return
    }

    const left = buttonRect.left - trackRect.left + track.scrollLeft - track.clientLeft
    const width = buttonRect.width

    setPill((prev) => {
      if (
        prev &&
        Math.abs(prev.left - left) < 0.25 &&
        Math.abs(prev.width - width) < 0.25
      ) {
        return prev
      }
      return { left, width }
    })

    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true
      requestAnimationFrame(() => {
        setEnableTransition(true)
      })
    }
  }, [activeIndex, canMeasure])

  useIsomorphicLayoutEffect(() => {
    measure()
  }, [measure, options, value])

  useEffect(() => {
    if (!canMeasure) return
    const track = trackRef.current
    if (!track) return

    const observer = new ResizeObserver(() => {
      measure()
    })
    observer.observe(track)
    for (const btn of buttonRefs.current) {
      if (btn) observer.observe(btn)
    }

    const handleResize = () => measure()
    window.addEventListener("resize", handleResize)

    let cancelled = false
    if (typeof document !== "undefined" && "fonts" in document && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure()
      })
    }

    return () => {
      cancelled = true
      observer.disconnect()
      window.removeEventListener("resize", handleResize)
    }
  }, [canMeasure, measure, options.length])

  const focusAndSelect = useCallback(
    (index: number) => {
      const targetOption = options[index]
      if (!targetOption || targetOption.disabled) return
      buttonRefs.current[index]?.focus()
      if (targetOption.value !== value) {
        onChange(targetOption.value)
      }
    },
    [onChange, options, value]
  )

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter((idx) => idx >= 0)

    if (enabledIndices.length === 0) return

    const pos = enabledIndices.indexOf(currentIndex)
    let nextIndex: number | null = null

    switch (e.key) {
      case "ArrowRight": {
        const nextPos = pos >= 0 ? (pos + 1) % enabledIndices.length : 0
        nextIndex = enabledIndices[nextPos]
        break
      }
      case "ArrowLeft": {
        const prevPos =
          pos >= 0
            ? (pos - 1 + enabledIndices.length) % enabledIndices.length
            : enabledIndices.length - 1
        nextIndex = enabledIndices[prevPos]
        break
      }
      case "Home":
        nextIndex = enabledIndices[0]
        break
      case "End":
        nextIndex = enabledIndices[enabledIndices.length - 1]
        break
      default:
        return
    }

    if (nextIndex !== null) {
      e.preventDefault()
      focusAndSelect(nextIndex)
    }
  }

  const isBrand = variant === "brand"
  const isSmall = size === "sm"
  const useEqualGrid = layout === "equal"

  const trackClasses = [
    "relative max-w-full overflow-x-auto text-xs font-semibold",
    useEqualGrid
      ? fullWidth
        ? "grid w-full grid-flow-col auto-cols-fr items-center"
        : "inline-grid grid-flow-col auto-cols-fr items-center"
      : fullWidth
        ? "flex w-full items-center"
        : "inline-flex items-center",
    isBrand
      ? "rounded-full bg-hair-opaque/65 dark:bg-surface-inset p-1"
      : isSmall
        ? "rounded-xl border border-hair bg-canvas p-0.5"
        : "rounded-xl bg-canvas p-1",
    className,
  ]
    .filter(Boolean)
    .join(" ")

  const pillShapeClasses = isBrand
    ? "top-1 bottom-1 rounded-full bg-brand shadow-xs"
    : isSmall
      ? "top-0.5 bottom-0.5 rounded-lg bg-surface shadow-2xs border border-hair/50"
      : "top-1 bottom-1 rounded-lg bg-surface shadow-2xs border border-hair/60"

  const staticActiveClasses = isBrand
    ? "bg-brand text-white shadow-xs"
    : isSmall
      ? "bg-surface text-brand shadow-2xs border border-hair/50"
      : "bg-surface text-brand shadow-2xs border border-hair/60"

  const buttonRadius = isBrand ? "rounded-full" : "rounded-lg"
  const buttonSizing = isSmall
    ? "min-h-11 sm:min-h-8 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs"
    : "min-h-11 sm:min-h-9 px-3 sm:px-3.5 py-1.5 text-[11px] sm:text-xs"

  const fallbackFirstEnabled = options.findIndex((o) => !o.disabled)

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation="horizontal"
      className={trackClasses}
    >
      {pill && (
        <div
          aria-hidden="true"
          role="presentation"
          data-testid="segmented-control-pill"
          className={`pointer-events-none absolute left-0 ${pillShapeClasses} ${
            enableTransition
              ? "transition-[transform,width] duration-200 ease-spring motion-reduce:transition-none"
              : ""
          }`}
          style={{
            width: `${pill.width}px`,
            transform: `translateX(${pill.left}px)`,
          }}
        />
      )}
      {options.map((option, index) => {
        const isSelected = option.value === value
        const isFocusable =
          isSelected || (activeIndex < 0 && index === fallbackFirstEnabled)

        const activeTextClass = isBrand ? "text-white font-bold" : "text-brand font-bold"
        const inactiveTextClass = "text-ink-soft hover:text-ink"

        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[index] = el
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={option.ariaLabel}
            tabIndex={isFocusable ? 0 : -1}
            disabled={option.disabled}
            onClick={() => {
              if (!option.disabled && option.value !== value) {
                onChange(option.value)
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`relative z-10 inline-flex items-center justify-center whitespace-nowrap text-center transition-colors duration-200 motion-reduce:transition-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
              useEqualGrid ? "w-full" : "flex-auto"
            } ${buttonRadius} ${buttonSizing} ${
              isSelected
                ? pill
                  ? activeTextClass
                  : `${activeTextClass} ${staticActiveClasses}`
                : inactiveTextClass
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export default SegmentedControl
