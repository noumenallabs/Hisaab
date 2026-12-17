import type {
  InputHTMLAttributes,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react"

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
  mono?: boolean
  ref?: Ref<HTMLInputElement>
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
  ref?: Ref<HTMLSelectElement>
}

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

const BASE_FIELD_CLASS =
  "w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint transition-colors disabled:opacity-50"

function borderClass(invalid?: boolean) {
  return invalid
    ? "border-owe focus:border-owe"
    : "border-hair focus:border-brand"
}

export function Input({
  invalid,
  mono,
  className = "",
  ref,
  ...props
}: InputProps) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || props["aria-invalid"]}
      className={`${BASE_FIELD_CLASS} min-h-11 ${borderClass(invalid)} ${mono ? "font-mono tabular-nums tnum" : ""} ${className}`.trim()}
      {...props}
    />
  )
}

export function Select({
  invalid,
  className = "",
  ref,
  ...props
}: SelectProps) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || props["aria-invalid"]}
      className={`${BASE_FIELD_CLASS} min-h-11 cursor-pointer ${borderClass(invalid)} ${className}`.trim()}
      {...props}
    />
  )
}

export function Textarea({
  invalid,
  className = "",
  ref,
  ...props
}: TextareaProps) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || props["aria-invalid"]}
      className={`${BASE_FIELD_CLASS} ${borderClass(invalid)} ${className}`.trim()}
      {...props}
    />
  )
}

export default Input
