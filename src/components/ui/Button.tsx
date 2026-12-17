import type { ButtonHTMLAttributes, Ref } from "react"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger"
export type ButtonSize = "sm" | "md" | "lg" | "icon"

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  ref?: Ref<HTMLButtonElement>
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-white font-bold shadow-sm hover:opacity-90",
  secondary:
    "border border-hair bg-surface text-ink font-semibold shadow-2xs hover:bg-canvas",
  ghost:
    "bg-transparent text-ink-soft font-semibold hover:bg-canvas hover:text-ink",
  danger:
    "bg-owe text-white font-bold shadow-sm hover:opacity-90",
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-9 rounded-xl px-3 text-xs gap-1.5",
  md: "min-h-11 rounded-xl px-4 text-sm gap-2",
  lg: "min-h-12 rounded-xl px-5 text-sm gap-2",
  icon: "h-11 w-11 rounded-xl p-0",
}

export function Button({
  variant = "secondary",
  size = "md",
  type = "button",
  className = "",
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center cursor-pointer select-none tactile-press transition-colors disabled:opacity-50 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...props}
    />
  )
}

export default Button
