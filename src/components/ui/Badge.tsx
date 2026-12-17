import type { HTMLAttributes, Ref } from "react"

export type BadgeTone = "neutral" | "brand" | "owed" | "owe" | "warning"
export type BadgeSize = "sm" | "md"

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
  size?: BadgeSize
  ref?: Ref<HTMLSpanElement>
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-hair bg-canvas/80 text-ink-soft",
  brand: "border-brand/20 bg-brand-soft text-brand",
  owed: "border-emerald-200 bg-emerald-100/90 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/70 dark:text-emerald-300",
  owe: "border-red-200 bg-red-100/90 text-red-800 dark:border-red-800/60 dark:bg-red-950/70 dark:text-red-300",
  warning:
    "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300",
}

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-[10px]",
  md: "px-2.5 py-0.5 text-xs",
}

export function Badge({
  tone = "neutral",
  size = "sm",
  className = "",
  ref,
  ...props
}: BadgeProps) {
  return (
    <span
      ref={ref}
      className={`inline-flex items-center gap-1 rounded-full border font-bold tracking-wide ${TONE_CLASSES[tone]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...props}
    />
  )
}

export default Badge
