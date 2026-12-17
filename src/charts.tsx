import { useState } from "react"
import { Crown } from "lucide-react"
import { formatMinor } from "@/lib/currency"

export type Slice = {
  label: string
  value: number
  color: string
  percentage?: number
  id?: string
}

export interface DonutProps {
  data: Slice[]
  currency?: string
  size?: number
  stroke?: number
  activeCategory?: string | null
  onHoverCategory?: (label: string | null) => void
  ariaLabel?: string
}

/**
 * Interactive SVG Donut Chart with animated stroke transitions,
 * hover arc scaling, center readout, and bidirectional category synchronization.
 * Pure Apple HIG calibrated SVG + Tailwind CSS.
 */
export function Donut({
  data,
  currency = "INR",
  size = 176,
  stroke = 16,
  activeCategory,
  onHoverCategory,
  ariaLabel = "Category spending distribution",
}: DonutProps) {
  const [internalActive, setInternalActive] = useState<number | null>(null)
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null)

  const total = data.reduce((s, d) => s + (d.value || 0), 0)
  const activeCount = data.filter((d) => d.value > 0).length
  const r = Math.max((size - stroke - 4) / 2, 10)
  const c = 2 * Math.PI * r
  const gap = total > 0 && activeCount > 1 ? 2.5 : 0

  // Resolve external or internal active segment
  const activeIndex =
    activeCategory !== undefined
      ? activeCategory === null
        ? null
        : data.findIndex(
            (d) => d.label.toLowerCase() === activeCategory.toLowerCase(),
          )
      : internalActive

  const handleSetActive = (index: number | null) => {
    setInternalActive(index)
    if (onHoverCategory) {
      onHoverCategory(index === null ? null : (data[index]?.label ?? null))
    }
  }

  let offset = 0
  const arcs = data.map((d, i) => {
    const frac = total > 0 ? Math.max(d.value, 0) / total : 0
    const arcLen = total > 0 ? Math.max(frac * c - gap, 0) : 0
    const arc = {
      d,
      i,
      frac,
      dash: `${arcLen} ${Math.max(c - arcLen, 0)}`,
      dashoffset: -offset,
    }
    offset += frac * c
    return arc
  })

  const shown =
    activeIndex !== null && activeIndex >= 0 && activeIndex < data.length
      ? data[activeIndex]
      : null
  const shownPct =
    shown && total > 0 ? Math.round((shown.value / total) * 100) : 0

  return (
    <div
      className="relative shrink-0 flex items-center justify-center select-none"
      style={{ width: size, height: size }}
      role="region"
      aria-label={ariaLabel}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 transform-gpu overflow-visible"
      >
        {/* Background track circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--color-hair)"
          strokeWidth={stroke}
          className="opacity-40 dark:opacity-30 transition-colors"
        />

        {/* Keyboard focus halo for focused arc */}
        {total > 0 &&
          focusedIndex !== null &&
          arcs[focusedIndex] && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="var(--color-brand)"
              strokeWidth={stroke + 8}
              strokeDasharray={arcs[focusedIndex].dash}
              strokeDashoffset={arcs[focusedIndex].dashoffset}
              strokeLinecap="butt"
              className="opacity-30 pointer-events-none"
            />
          )}

        {/* Dynamic arc segments */}
        {total > 0 &&
          arcs.map((a) => {
            const isCurrentActive = activeIndex === a.i
            const hasAnyActive = activeIndex !== null && activeIndex >= 0
            const currentStroke = isCurrentActive ? stroke + 3 : stroke
            const currentOpacity = isCurrentActive ? 1 : hasAnyActive ? 0.32 : 1

            return (
              <circle
                key={a.d.id ?? a.i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={a.d.color}
                strokeWidth={currentStroke}
                strokeDasharray={a.dash}
                strokeDashoffset={a.dashoffset}
                strokeLinecap="butt"
                onMouseEnter={() => handleSetActive(a.i)}
                onMouseLeave={() => handleSetActive(null)}
                onFocus={() => {
                  setFocusedIndex(a.i)
                  handleSetActive(a.i)
                }}
                onBlur={() => {
                  setFocusedIndex(null)
                  handleSetActive(null)
                }}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${a.d.label}: ${formatMinor(a.d.value, currency)} (${Math.round(a.frac * 100)}%)`}
                className="cursor-pointer focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
                style={{
                  opacity: currentOpacity,
                  transition:
                    "stroke-width 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease",
                }}
              />
            )
          })}
      </svg>

      {/* Center Readout */}
      <div
        className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4"
        aria-live="polite"
      >
        <span
          className={`text-[10px] font-bold uppercase tracking-wider transition-colors duration-150 truncate max-w-full ${
            shown ? "text-brand" : "text-ink-faint"
          }`}
        >
          {shown ? shown.label : "Total"}
        </span>
        <span className="tnum font-mono text-base sm:text-lg font-bold text-ink leading-tight tracking-tight mt-0.5 whitespace-nowrap">
          {formatMinor(shown ? shown.value : total, currency)}
        </span>
        {shown ? (
          <span className="text-[10px] tnum font-semibold text-brand mt-0.5 flex items-center gap-1">
            <span
              className="inline-block w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: shown.color }}
            />
            {shownPct}%
          </span>
        ) : (
          <span className="text-[11px] tnum font-medium text-ink-faint mt-0.5">
            {activeCount} {activeCount === 1 ? "category" : "categories"}
          </span>
        )}
      </div>
    </div>
  )
}

export interface DailyBarItem {
  label: string
  value?: number
  amountMinor?: number
  date?: string
  isPeak?: boolean
}

export interface DailyBarsProps {
  data?: DailyBarItem[]
  days?: DailyBarItem[]
  avgMinor?: number
  currency?: string
  height?: number
  ariaLabel?: string
}

const BAR_TRACK_HEIGHT = 72

/**
 * Interactive SVG/HTML Daily Spending Trajectory Bars.
 * Apple HIG Inset style: relative percentage heights, peak-day markers,
 * average daily spend dashed reference line anchored directly to the 72px bar track,
 * and edge-clamped tactile popover tooltips.
 */
export function DailyBars({
  data,
  days,
  avgMinor,
  currency = "INR",
  ariaLabel = "Daily spending trajectory chart",
}: DailyBarsProps) {
  const [active, setActive] = useState<number | null>(null)

  // Standardize input list
  const rawItems = data ?? days ?? []
  const items = rawItems.map((item) => ({
    label: item.label,
    value: item.value ?? item.amountMinor ?? 0,
    date: item.date,
    isPeak: item.isPeak,
  }))

  const max = Math.max(...items.map((d) => d.value), 1)
  const total = items.reduce((s, d) => s + d.value, 0)
  const computedAvg =
    avgMinor !== undefined
      ? avgMinor
      : items.length > 0
        ? Math.round(total / items.length)
        : 0

  // Reference line relative vertical position (bounded between 8% and 92%)
  const avgHeightPct =
    max > 0 && computedAvg > 0
      ? Math.min(Math.max((computedAvg / max) * 100, 8), 92)
      : null

  return (
    <div
      className="relative w-full px-1 pt-12 select-none"
      role="region"
      aria-label={ariaLabel}
    >
      {/* Bar Columns + Track Wrapper */}
      <div className="relative flex items-end justify-between gap-1.5 sm:gap-2.5">
        {/* Exact 72px Bar-Track Reference Overlay */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-0"
          style={{ height: `${BAR_TRACK_HEIGHT}px` }}
          aria-hidden="true"
        >
          <div className="absolute inset-x-0 bottom-0 h-px bg-hair" />
          {avgHeightPct !== null && items.length > 1 && (
            <div
              data-testid="daily-bars-avg-line"
              className="absolute inset-x-0 h-0 border-t border-dashed border-brand/45 dark:border-brand/55 flex items-center justify-end"
              style={{ bottom: `${avgHeightPct}%` }}
            >
              <span className="bg-surface text-brand px-1.5 py-0.5 text-[10px] font-mono tnum font-bold tracking-tight rounded-md shadow-2xs border border-hair -translate-y-1/2">
                avg {formatMinor(computedAvg, currency)}
              </span>
            </div>
          )}
        </div>

        {items.map((d, i) => {
          const isItemPeak =
            d.isPeak ?? (d.value === max && max > 0 && items.length > 1)
          const h =
            max > 0 ? Math.max((d.value / max) * 100, d.value > 0 ? 8 : 4) : 4
          const isActive = active === i
          const hasActive = active !== null

          const isFirst = i === 0 && items.length > 1
          const isLast = i === items.length - 1 && items.length > 1
          const tooltipPositionClass = isFirst
            ? "left-0 items-start"
            : isLast
              ? "right-0 items-end"
              : "left-1/2 -translate-x-1/2 items-center"
          const arrowPositionClass = isFirst
            ? "ml-3"
            : isLast
              ? "mr-3"
              : ""

          return (
            <div
              key={i}
              className="relative z-10 grow flex flex-col items-center group rounded-lg focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              tabIndex={0}
              role="button"
              aria-label={`Day ${d.label}: ${formatMinor(d.value, currency)}${
                isItemPeak ? " (Peak Day)" : ""
              }`}
            >
              {/* Tooltip Popover (edge-clamped for first/last columns) */}
              {isActive && (
                <div
                  data-testid="daily-bars-tooltip"
                  className={`absolute -top-11 z-30 whitespace-nowrap rounded-xl border border-hair bg-surface/95 px-2.5 py-1 text-[11px] font-medium text-ink shadow-lg animate-badge-pop backdrop-blur-md flex flex-col pointer-events-none ${tooltipPositionClass}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-ink-soft">
                      {d.label}
                    </span>
                    <span className="tnum font-mono font-bold text-ink">
                      {formatMinor(d.value, currency)}
                    </span>
                  </div>
                  {isItemPeak && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-500 dark:text-amber-400 uppercase tracking-wide">
                      <Crown size={14} strokeWidth={1.8} aria-hidden="true" />
                      Peak Day
                    </span>
                  )}
                  {/* Tooltip Arrow */}
                  <div
                    className={`w-1.5 h-1.5 bg-surface border-r border-b border-hair rotate-45 -mb-1 mt-0.5 ${arrowPositionClass}`}
                  />
                </div>
              )}

              {/* Peak Marker Badge */}
              {isItemPeak && !isActive && (
                <div
                  data-testid="daily-bars-peak-marker"
                  className="absolute -top-5 text-amber-500 dark:text-amber-400 pointer-events-none"
                  aria-hidden="true"
                >
                  <Crown size={14} strokeWidth={1.8} />
                </div>
              )}

              {/* Exact 72px Bar Track and Fill */}
              <div
                className="w-full flex items-end justify-center"
                style={{ height: `${BAR_TRACK_HEIGHT}px` }}
              >
                <div
                  data-testid={`daily-bar-fill-${i}`}
                  className={`w-full max-w-[28px] rounded-[5px_5px_1px_1px] transition-all duration-200 ${
                    isItemPeak
                      ? isActive
                        ? "bg-brand scale-y-105"
                        : "bg-brand"
                      : isActive
                        ? "bg-brand scale-y-105"
                        : hasActive
                          ? "bg-surface-inset opacity-60"
                          : "bg-hair-opaque hover:bg-surface-inset"
                  }`}
                  style={{
                    height: `${h}%`,
                    transformOrigin: "bottom",
                  }}
                />
              </div>

              {/* Day Label */}
              <span
                className={`text-[10px] leading-4 font-semibold transition-colors mt-1.5 ${
                  isActive
                    ? "text-brand font-bold"
                    : isItemPeak
                      ? "text-ink font-bold"
                      : "text-ink-faint"
                }`}
              >
                {d.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
