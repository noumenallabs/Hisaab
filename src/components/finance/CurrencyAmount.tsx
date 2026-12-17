import { formatMinor } from "@/lib/currency"

export type CurrencyAmountTone =
  | "ink"
  | "owed"
  | "owe"
  | "faint"
  | "soft"
  | "brand"
  | "inherit"
  | "auto"

export type CurrencyAmountSize =
  | "xs"
  | "sm"
  | "base"
  | "lg"
  | "xl"
  | "2xl"
  | "3xl"
  | "inherit"

const TONE_CLASSES: Record<Exclude<CurrencyAmountTone, "auto">, string> = {
  ink: "text-ink",
  owed: "text-owed",
  owe: "text-owe",
  faint: "text-ink-faint",
  soft: "text-ink-soft",
  brand: "text-brand",
  inherit: "",
}

const SIZE_CLASSES: Record<CurrencyAmountSize, string> = {
  xs: "text-xs",
  sm: "text-sm",
  base: "text-base",
  lg: "text-lg",
  xl: "text-xl",
  "2xl": "text-2xl",
  "3xl": "text-2xl sm:text-3xl",
  inherit: "",
}

export function CurrencyAmount({
  minor,
  currency = "INR",
  tone = "ink",
  size = "inherit",
  signed = false,
  prefix = "",
  suffix = "",
  asText = false,
  className = "",
}: {
  minor: number
  currency?: string
  tone?: CurrencyAmountTone
  size?: CurrencyAmountSize
  signed?: boolean
  prefix?: string
  suffix?: string
  asText?: boolean
  className?: string
}) {
  const safeMinor = Number.isFinite(minor) ? minor : 0
  const resolvedTone =
    tone === "auto"
      ? safeMinor > 0
        ? "owed"
        : safeMinor < 0
          ? "owe"
          : "ink"
      : tone

  const formatted = signed
    ? safeMinor > 0
      ? `+${formatMinor(safeMinor, currency)}`
      : safeMinor < 0
        ? `-${formatMinor(Math.abs(safeMinor), currency)}`
        : formatMinor(0, currency)
    : formatMinor(safeMinor, currency)

  const text = `${prefix}${formatted}${suffix}`

  if (asText) {
    return <>{text}</>
  }

  const classes = [
    "tnum tabular-nums font-mono",
    TONE_CLASSES[resolvedTone],
    SIZE_CLASSES[size],
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return <span className={classes}>{text}</span>
}
