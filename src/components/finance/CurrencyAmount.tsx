import { formatMinor } from "@/lib/currency"

export type CurrencyAmountTone = "ink" | "owed" | "owe" | "faint" | "brand" | "inherit"
export type CurrencyAmountSign = "auto" | "always" | "never"

export interface CurrencyAmountProps {
  minor: number
  currency?: string
  tone?: CurrencyAmountTone
  sign?: CurrencyAmountSign
  settledZero?: boolean
  locale?: string
  prefix?: string
  suffix?: string
  secondaryMinor?: number
  separator?: string
  className?: string
}

const TONE_CLASSES: Record<CurrencyAmountTone, string> = {
  ink: "text-ink",
  owed: "text-owed",
  owe: "text-owe",
  faint: "text-ink-faint",
  brand: "text-brand",
  inherit: "",
}

function formatWithSign(
  minor: number,
  currency: string,
  sign: CurrencyAmountSign,
  locale?: string,
): string {
  const safeMinor = Number.isFinite(minor) ? minor : 0
  if (sign === "never") {
    return formatMinor(Math.abs(safeMinor), currency, locale)
  }
  if (sign === "always") {
    if (safeMinor > 0) return `+${formatMinor(safeMinor, currency, locale)}`
    if (safeMinor < 0) return `-${formatMinor(Math.abs(safeMinor), currency, locale)}`
    return formatMinor(0, currency, locale)
  }
  return formatMinor(safeMinor, currency, locale)
}

export function CurrencyAmount({
  minor,
  currency = "INR",
  tone = "ink",
  sign = "auto",
  settledZero = false,
  locale,
  prefix = "",
  suffix = "",
  secondaryMinor,
  separator = " / ",
  className = "",
}: CurrencyAmountProps) {
  const safeMinor = Number.isFinite(minor) ? minor : 0
  const colorClass = settledZero && safeMinor === 0 ? "text-ink-soft" : TONE_CLASSES[tone]
  const classes = ["tnum", "tabular-nums", "font-mono", colorClass, className]
    .filter(Boolean)
    .join(" ")

  const primaryText = formatWithSign(safeMinor, currency, sign, locale)
  const secondaryText =
    secondaryMinor !== undefined
      ? `${separator}${formatWithSign(secondaryMinor, currency, sign, locale)}`
      : ""

  return (
    <span className={classes}>
      {`${prefix}${primaryText}${secondaryText}${suffix}`}
    </span>
  )
}
