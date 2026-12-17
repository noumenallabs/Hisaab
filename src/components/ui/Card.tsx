import type { HTMLAttributes, Ref } from "react"

export type CardSize = "default" | "compact"
export type CardVariant = "default" | "inset" | "interactive"
export type CardPadding = "none" | "sm" | "md" | "lg"

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  size?: CardSize
  variant?: CardVariant
  padding?: CardPadding
  ref?: Ref<HTMLDivElement>
}

const SIZE_CLASSES: Record<CardSize, string> = {
  default: "rounded-2xl",
  compact: "rounded-xl",
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "border border-hair bg-surface shadow-2xs",
  inset: "border border-hair bg-canvas/40 shadow-2xs",
  interactive:
    "border border-hair bg-surface shadow-2xs transition-colors hover:bg-canvas/30 tactile-card",
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
  lg: "p-5 sm:p-6",
}

export function Card({
  size = "default",
  variant = "default",
  padding = "md",
  className = "",
  ref,
  ...props
}: CardProps) {
  return (
    <div
      ref={ref}
      className={`${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`.trim()}
      {...props}
    />
  )
}

export default Card
