import { useState } from "react"
import { Check, Moon, ShieldCheck, Sun } from "lucide-react"
import { formatMinor } from "@/lib/currency"
import { useTheme } from "@/lib/theme"

interface SwatchSpec {
  name: string
  token: string
  lightHex: string
  darkHex: string
  contrast: string
}

const TOKEN_SWATCHES: SwatchSpec[] = [
  { name: "Canvas", token: "--canvas", lightHex: "#F2F2F7", darkHex: "#000000", contrast: "Base" },
  { name: "Surface", token: "--surface", lightHex: "#FFFFFF", darkHex: "#1C1C1E", contrast: "Card" },
  { name: "Inset", token: "--surface-inset", lightHex: "#F2F2F7", darkHex: "#2C2C2E", contrast: "Row" },
  { name: "Ink", token: "--ink", lightHex: "#000000", darkHex: "#FFFFFF", contrast: "21.0:1" },
  { name: "Ink Soft", token: "--ink-soft", lightHex: "#6E6E73", darkHex: "#8E8E93", contrast: "5.1:1" },
  { name: "Brand", token: "--brand", lightHex: "#007AFF", darkHex: "#0A84FF", contrast: "4.5:1" },
  { name: "Owed", token: "--owed", lightHex: "#34C759", darkHex: "#30D158", contrast: "Positive" },
  { name: "Owe", token: "--owe", lightHex: "#FF3B30", darkHex: "#FF453A", contrast: "Negative" },
]

interface CurrencyCase {
  label: string
  code: string
  locale: string
  minor: number
  tone: "neutral" | "owed" | "owe"
  note: string
}

const CURRENCY_CASES: CurrencyCase[] = [
  { label: "Indian Rupee (Lakh grouping)", code: "INR", locale: "en-IN", minor: 14825000, tone: "owed", note: "2 decimals · 3-2-2 grouping" },
  { label: "Indian Rupee (Negative settlement)", code: "INR", locale: "en-IN", minor: -4235075, tone: "owe", note: "Signed debit alignment" },
  { label: "US Dollar (Standard)", code: "USD", locale: "en-US", minor: 184050, tone: "neutral", note: "2 decimals · Western grouping" },
  { label: "US Dollar (Large overflow stress)", code: "USD", locale: "en-US", minor: 9999999999, tone: "neutral", note: "10-digit tabular stability" },
  { label: "Japanese Yen (Zero-decimal)", code: "JPY", locale: "ja-JP", minor: 125400, tone: "owed", note: "0 decimals · minor === major" },
  { label: "Japanese Yen (Negative)", code: "JPY", locale: "ja-JP", minor: -8750, tone: "owe", note: "0 decimals · negative" },
  { label: "Euro (Cent precision)", code: "EUR", locale: "en-IE", minor: 1, tone: "neutral", note: "Minimum minor unit (0.01)" },
  { label: "UAE Dirham (High-value split)", code: "AED", locale: "en-US", minor: 987654321, tone: "neutral", note: "Multi-char currency symbol" },
]

const SPRING_CURVES = [
  { name: "Spring Standard", token: "--ease-spring", value: "cubic-bezier(0.16, 1, 0.3, 1)", widthClass: "w-4/5", barClass: "bg-brand" },
  { name: "Spring Snappy", token: "--ease-spring-snappy", value: "cubic-bezier(0.2, 0, 0, 1)", widthClass: "w-3/5", barClass: "bg-owed" },
  { name: "Spring Bouncy", token: "--ease-spring-bouncy", value: "cubic-bezier(0.34, 1.56, 0.64, 1)", widthClass: "w-2/3", barClass: "bg-owe" },
]

export default function DesignLabPage() {
  const { resolvedTheme, setTheme } = useTheme()
  const [reducedMotion, setReducedMotion] = useState(false)

  return (
    <div className="min-h-[100dvh] flex flex-col bg-canvas text-ink">
      {/* Sticky Header */}
      <header className="glass-header sticky top-0 z-20">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-8">
            <a href="#tokens" className="text-lg font-bold tracking-tight text-ink">
              Hissaab Design Lab
            </a>
            <nav aria-label="Design Lab sections" className="hidden md:flex items-center gap-6 text-sm font-medium">
              <a href="#tokens" className="text-brand">Tokens</a>
              <a href="#surfaces" className="text-ink-soft hover:text-ink">Surfaces</a>
              <a href="#currency" className="text-ink-soft hover:text-ink">Currency</a>
              <a href="#motion" className="text-ink-soft hover:text-ink">Motion</a>
              <a href="#visual-gate" className="text-ink-soft hover:text-ink">Visual Gate</a>
            </nav>
          </div>

          {/* Live Light / OLED Dark Polarity Switch */}
          <div
            role="group"
            aria-label="Theme polarity"
            className="inline-flex items-center rounded-xl border border-hair-opaque bg-surface-inset p-1"
          >
            <button
              type="button"
              onClick={() => setTheme("light")}
              aria-pressed={resolvedTheme === "light"}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                resolvedTheme === "light"
                  ? "bg-brand text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme("dark")}
              aria-pressed={resolvedTheme === "dark"}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                resolvedTheme === "dark"
                  ? "bg-brand text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              OLED Dark
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-8 sm:px-8 sm:py-10">
        {/* 01 · Light & OLED Dark Token Matrices */}
        <section id="tokens" className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 hairline-b pb-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
                01 · Surface &amp; Polarity
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Light &amp; OLED Dark Token Matrices
              </h1>
            </div>
            <span className="text-xs font-medium text-ink-soft">Apple HIG Grouped Tokens</span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Light Mode Matrix Card */}
            <article className="light rounded-2xl border border-hair-opaque bg-[#F2F2F7] p-6 text-[#000000]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">HIG Grouped Light</h2>
                  <p className="text-sm text-[#6E6E73]">Daytime grouped system canvas &amp; elevated cards</p>
                </div>
                <span className="rounded-lg border border-[#E5E5EA] bg-[#FFFFFF] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase text-[#6E6E73]">
                  Light
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {TOKEN_SWATCHES.map((swatch) => (
                  <div key={`light-${swatch.token}`} className="space-y-1.5">
                    <div
                      className="h-12 rounded-xl border border-[#E5E5EA]"
                      style={{ backgroundColor: swatch.lightHex }}
                      aria-hidden="true"
                    />
                    <p className="text-xs font-semibold">{swatch.name}</p>
                    <p className="tnum font-mono text-[11px] text-[#6E6E73]">{swatch.lightHex}</p>
                  </div>
                ))}
              </div>
            </article>

            {/* OLED Dark Mode Matrix Card */}
            <article className="dark rounded-2xl border border-[#38383A] bg-[#000000] p-6 text-[#FFFFFF]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">OLED True Black Dark</h2>
                  <p className="text-sm text-[#8E8E93]">Zero-luminance OLED canvas with calibrated accents</p>
                </div>
                <span className="rounded-lg border border-[#38383A] bg-[#1C1C1E] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase text-[#0A84FF]">
                  OLED Dark
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {TOKEN_SWATCHES.map((swatch) => (
                  <div key={`dark-${swatch.token}`} className="space-y-1.5">
                    <div
                      className="h-12 rounded-xl border border-[#38383A]"
                      style={{ backgroundColor: swatch.darkHex }}
                      aria-hidden="true"
                    />
                    <p className="text-xs font-semibold">{swatch.name}</p>
                    <p className="tnum font-mono text-[11px] text-[#8E8E93]">{swatch.darkHex}</p>
                  </div>
                ))}
              </div>
            </article>
          </div>
        </section>

        {/* 02 · Grouped iOS Card Surfaces */}
        <section id="surfaces" className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 hairline-b pb-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
                02 · Grouped iOS Surfaces
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight">
                Card Hierarchy, Hairlines &amp; Status Pills
              </h2>
            </div>
            <span className="text-xs font-medium text-ink-soft">Live Active Theme ({resolvedTheme})</span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Grouped iOS List Card */}
            <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-hair-opaque bg-surface">
              <div className="flex items-center justify-between px-5 py-4 hairline-b">
                <div>
                  <p className="text-sm font-semibold text-ink">Lisbon Long Weekend</p>
                  <p className="text-xs text-ink-soft">4 travelers · EUR grouped ledger</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-owed-soft px-3 py-1 text-xs font-semibold text-owed tnum">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Owed {formatMinor(12450, "EUR", "en-IE")}
                </span>
              </div>

              <div className="divide-y divide-hair-opaque">
                <div className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-ink">Apartment stay</p>
                    <p className="text-xs text-ink-soft">Paid by Alex · Equal 4-way split</p>
                  </div>
                  <span className="tnum text-sm font-semibold text-ink">
                    {formatMinor(48000, "EUR", "en-IE")}
                  </span>
                </div>
                <div className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-ink">Seafood dinner at Alfama</p>
                    <p className="text-xs text-ink-soft">Paid by Jordan · You owe share</p>
                  </div>
                  <span className="tnum text-sm font-semibold text-owe">
                    {formatMinor(-6425, "EUR", "en-IE")}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-surface-inset px-5 py-3">
                  <span className="text-xs font-medium text-ink-soft">Inset surface row (--surface-inset)</span>
                  <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand">
                    Active
                  </span>
                </div>
              </div>
            </div>

            {/* Glass Surface & Interactive Controls */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl glass-surface p-6">
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-soft">
                  Frosted Glass &amp; Controls
                </p>
                <p className="text-sm text-ink-soft">
                  Verified hairline borders, focus-visible outlines, and tactile spring press targets.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="tactile-press inline-flex h-11 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white"
                >
                  Primary Action
                </button>
                <button
                  type="button"
                  className="tactile-press inline-flex h-11 items-center justify-center rounded-xl border border-hair-opaque bg-surface px-4 text-sm font-semibold text-ink"
                >
                  Secondary
                </button>
                <span className="inline-flex h-11 items-center rounded-xl bg-owe-soft px-3.5 text-xs font-semibold text-owe">
                  Settlement Due
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 03 · Multi-Currency Tabular-Number Edge Cases */}
        <section id="currency" className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 hairline-b pb-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
                03 · Tabular Numerals &amp; Currency Edge Cases
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight">
                INR, USD, JPY &amp; High-Precision Formatting
              </h2>
            </div>
            <span className="text-xs font-medium text-ink-soft">src/lib/currency.ts · .tnum</span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-hair-opaque bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-surface-inset text-xs font-semibold uppercase tracking-wider text-ink-soft hairline-b">
                    <th className="px-4 sm:px-5 py-3">Scenario</th>
                    <th className="px-3 sm:px-4 py-3">Code</th>
                    <th className="hidden sm:table-cell px-4 py-3 text-right">Minor Units</th>
                    <th className="px-4 py-3 text-right">Formatted Output</th>
                    <th className="hidden md:table-cell px-5 py-3">Edge Case</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hair-opaque">
                  {CURRENCY_CASES.map((row) => {
                    const formatted = formatMinor(row.minor, row.code, row.locale)
                    const amountTone =
                      row.tone === "owed"
                        ? "text-owed"
                        : row.tone === "owe"
                          ? "text-owe"
                          : "text-ink"
                    return (
                      <tr key={`${row.code}-${row.minor}`}>
                        <td className="px-4 sm:px-5 py-3.5 font-medium text-ink">{row.label}</td>
                        <td className="px-3 sm:px-4 py-3.5 font-mono text-xs text-ink-soft">{row.code}</td>
                        <td className="hidden sm:table-cell px-4 py-3.5 text-right font-mono text-xs text-ink-soft tnum">
                          {row.minor}
                        </td>
                        <td className={`px-4 py-3.5 text-right text-sm sm:text-base font-semibold tnum whitespace-nowrap ${amountTone}`}>
                          {formatted}
                        </td>
                        <td className="hidden md:table-cell px-5 py-3.5 text-xs text-ink-soft">{row.note}</td>
                      </tr>
                    )
                  })}
                  {/* Long-decimal FX rate display check */}
                  <tr>
                    <td className="px-4 sm:px-5 py-3.5 font-medium text-ink">FX Rate &amp; Long Decimal</td>
                    <td className="px-3 sm:px-4 py-3.5 font-mono text-xs text-ink-soft">INR/USD</td>
                    <td className="hidden sm:table-cell px-4 py-3.5 text-right font-mono text-xs text-ink-soft tnum">
                      rate
                    </td>
                    <td className="px-4 py-3.5 text-right text-sm sm:text-base font-semibold text-ink tnum whitespace-nowrap">
                      1 USD = ₹83.947250
                    </td>
                    <td className="hidden md:table-cell px-5 py-3.5 text-xs text-ink-soft">6-decimal tabular alignment</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 04 · Spring Choreography */}
        <section id="motion" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 hairline-b pb-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
                04 · Choreography
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight">Spring Easing Tokens</h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                className="h-4 w-4 accent-brand"
              />
              Reduced Motion Preview
            </label>
          </div>

          <div className="space-y-4 rounded-2xl border border-hair-opaque bg-surface p-6">
            {SPRING_CURVES.map((curve) => (
              <div key={curve.token} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink">
                    {curve.name} · <span className="font-mono text-ink-soft">{curve.token}</span>
                  </span>
                  <span className="tnum font-mono text-ink-soft">{curve.value}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-inset">
                  <div
                    className={`h-full rounded-full ${curve.barClass} ${curve.widthClass} ${
                      reducedMotion ? "opacity-50" : "transition-all duration-500"
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Playwright Visual Gate Footer */}
      <footer id="visual-gate" className="hairline-t bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-4 text-xs text-ink-soft sm:flex-row sm:px-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" />
            <span>Playwright Visual Gate: 1440×900 Desktop &amp; 390×844 Mobile Baselines (Light &amp; OLED Dark)</span>
          </div>
          <span className="font-mono">Dev-Gated · Excluded from Production Bundle</span>
        </div>
      </footer>
    </div>
  )
}
