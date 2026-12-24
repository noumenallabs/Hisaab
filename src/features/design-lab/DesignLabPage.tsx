import { useEffect, useState } from "react"
import { Link } from "react-router"
import {
  Check,
  Sparkles,
  Play,
  Sun,
  Moon,
  AlertCircle,
  ShieldAlert,
  ArrowRight,
  Columns2,
  Layers,
} from "lucide-react"
import { useTheme } from "@/lib/theme"
import { ThemeToggle } from "@/components/navigation/ThemeToggle"
import { HissaabLogo } from "@/components/navigation/HissaabLogo"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { FormField } from "@/components/forms/FormField"
import { CurrencyInput } from "@/components/forms/CurrencyInput"
import { queryClient } from "@/lib/queryClient"

type TokenSpec = {
  cssVar: string
  utility: string
  label: string
  swatchClass: string
}

const SURFACE_TOKENS: TokenSpec[] = [
  { cssVar: "--canvas", utility: "bg-canvas", label: "Canvas", swatchClass: "bg-canvas" },
  { cssVar: "--surface", utility: "bg-surface", label: "Surface", swatchClass: "bg-surface" },
  { cssVar: "--surface-inset", utility: "bg-surface-inset", label: "Surface Inset", swatchClass: "bg-surface-inset" },
  { cssVar: "--ink", utility: "text-ink", label: "Ink (Primary)", swatchClass: "bg-ink" },
  { cssVar: "--ink-soft", utility: "text-ink-soft", label: "Ink Soft", swatchClass: "bg-ink-soft" },
  { cssVar: "--ink-faint", utility: "text-ink-faint", label: "Ink Faint", swatchClass: "bg-ink-faint" },
  { cssVar: "--hair-opaque", utility: "border-hair-opaque", label: "Hair Opaque", swatchClass: "bg-hair-opaque" },
  { cssVar: "--brand", utility: "bg-brand", label: "Brand", swatchClass: "bg-brand" },
  { cssVar: "--brand-soft", utility: "bg-brand-soft", label: "Brand Soft", swatchClass: "bg-brand-soft" },
  { cssVar: "--owed", utility: "text-owed", label: "Owed (Positive)", swatchClass: "bg-owed" },
  { cssVar: "--owed-soft", utility: "bg-owed-soft", label: "Owed Soft", swatchClass: "bg-owed-soft" },
  { cssVar: "--owe", utility: "text-owe", label: "Owe (Negative)", swatchClass: "bg-owe" },
  { cssVar: "--owe-soft", utility: "bg-owe-soft", label: "Owe Soft", swatchClass: "bg-owe-soft" },
  { cssVar: "--system-gray", utility: "text-system-gray", label: "System Gray", swatchClass: "bg-system-gray" },
]

const MOTION_CURVES = [
  {
    name: "Spring (Default)",
    cssVar: "--ease-spring",
    value: "cubic-bezier(0.16, 1, 0.3, 1)",
    duration: "500ms",
    usage: "Sheets, toasts, tactile cards",
  },
  {
    name: "Spring Snappy",
    cssVar: "--ease-spring-snappy",
    value: "cubic-bezier(0.2, 0, 0, 1)",
    duration: "320ms",
    usage: "Toggles, tabs, rapid state snaps",
  },
  {
    name: "Spring Bouncy",
    cssVar: "--ease-spring-bouncy",
    value: "cubic-bezier(0.34, 1.56, 0.64, 1)",
    duration: "550ms",
    usage: "Badge pops, confirmation pulses",
  },
]

function ThemeSpecimenCard({ mode }: { mode: "light" | "dark" }) {
  const wrapperClass = mode === "dark" ? "dark" : "light"
  return (
    <div className={`${wrapperClass} rounded-2xl border border-hair bg-canvas p-5 text-ink`}>
      <div className="flex items-center justify-between gap-2 pb-3 hairline-b">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-soft">
          {mode === "dark" ? <Moon size={14} /> : <Sun size={14} />}
          {mode === "dark" ? "OLED Dark" : "Grouped Light"}
        </span>
        <span className="rounded-full bg-owed-soft px-2.5 py-0.5 font-mono text-[11px] font-bold text-owed tnum">
          +€120.00
        </span>
      </div>
      <div className="mt-4 rounded-2xl border border-hair bg-surface p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-ink">Lisbon Long Weekend</p>
            <p className="text-xs text-ink-soft">3 travelers · Base EUR</p>
          </div>
          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand">
            Active
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-surface-inset p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">You are owed</p>
            <p className="mt-1 font-mono text-lg font-bold text-owed tnum">€145.50</p>
          </div>
          <div className="rounded-xl bg-surface-inset p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">You owe</p>
            <p className="mt-1 font-mono text-lg font-bold text-owe tnum">€42.00</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            className="tactile-press min-h-11 rounded-xl bg-brand px-4 text-xs font-bold text-white cursor-pointer"
          >
            Add expense
          </button>
          <button
            type="button"
            className="tactile-press min-h-11 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-ink cursor-pointer"
          >
            Settle up
          </button>
        </div>
      </div>
    </div>
  )
}

export function DesignLabPage() {
  const { resolvedTheme, setTheme } = useTheme()
  const [resolvedValues, setResolvedValues] = useState<Record<string, string>>({})
  const [motionMoved, setMotionMoved] = useState(false)
  const [badgeKey, setBadgeKey] = useState(0)
  const [toastKey, setToastKey] = useState(0)
  const [showCompare, setShowCompare] = useState(true)

  // Interactive form state
  const [sampleName, setSampleName] = useState("Dinner at Time Out Market")
  const [sampleAmountMinor, setSampleAmountMinor] = useState<number | null>(8450)

  // Interactive dialog states
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [dangerConfirmOpen, setDangerConfirmOpen] = useState(false)
  const [settlementOpen, setSettlementOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)

  useEffect(() => {
    // Seed a deterministic demo invite so InviteTravelerModal renders cleanly without Supabase
    queryClient.setQueryDefaults(["invites", "design-lab-demo"], {
      queryFn: async () => [
        {
          id: "design-lab-invite-1",
          code: "LISBON24",
          created_at: "2026-06-01T10:00:00Z",
          expires_at: "2026-12-31T23:59:59Z",
          max_uses: 10,
          use_count: 3,
          revoked_at: null,
          is_active: true,
        },
      ],
      staleTime: Infinity,
    })
  }, [])

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const styles = getComputedStyle(document.documentElement)
      const next: Record<string, string> = {}
      for (const token of SURFACE_TOKENS) {
        next[token.cssVar] = styles.getPropertyValue(token.cssVar).trim()
      }
      setResolvedValues(next)
    })
    return () => cancelAnimationFrame(id)
  }, [resolvedTheme])

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink">
      {/* Sticky Frosted Glass Header */}
      <header className="glass-header sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <HissaabLogo size={30} textSize="text-base" showWordmark />
            <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-brand">
              DEV LAB
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="tactile-press inline-flex min-h-11 items-center gap-2 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-inset cursor-pointer"
            >
              {resolvedTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              <span>{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</span>
            </button>
            <ThemeToggle />
            <Link
              to="/sign-in"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-inset"
            >
              App <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        {/* Intro */}
        <section className="rounded-2xl border border-hair bg-surface p-6">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-brand">
            Hisaab Design System · Dev-Only Route
          </p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Design Lab &amp; Component Workbench
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">
            Inspect live semantic CSS tokens from <code className="font-mono text-xs text-ink">src/index.css</code>,
            typography scales, radii, spring motion curves, and interactive component states across light and OLED dark themes.
            Excluded from production bundles via <code className="font-mono text-xs text-ink">import.meta.env.DEV</code>.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCompare(v => !v)}
              aria-pressed={showCompare}
              className="tactile-press inline-flex min-h-11 items-center gap-2 rounded-xl border border-hair bg-surface-inset px-4 text-xs font-semibold text-ink cursor-pointer"
            >
              <Columns2 size={15} />
              {showCompare ? "Hide side-by-side themes" : "Show side-by-side themes"}
            </button>
            <span className="rounded-full bg-surface-inset px-3 py-1 font-mono text-xs font-semibold text-ink-soft">
              Active theme: {resolvedTheme}
            </span>
          </div>
        </section>

        {/* Side-by-Side Light & Dark Theme Preview */}
        {showCompare && (
          <section aria-labelledby="lab-compare-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="lab-compare-heading" className="text-lg font-bold text-ink">
                Side-by-Side Theme Parity
              </h2>
              <span className="text-xs text-ink-soft">Grouped Light vs OLED Dark</span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <ThemeSpecimenCard mode="light" />
              <ThemeSpecimenCard mode="dark" />
            </div>
          </section>
        )}

        {/* Semantic Color Tokens */}
        <section aria-labelledby="lab-tokens-heading" className="rounded-2xl border border-hair bg-surface p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="lab-tokens-heading" className="text-lg font-bold text-ink">
              Semantic Color Tokens
            </h2>
            <p className="text-xs text-ink-soft">Live computed values for the active ({resolvedTheme}) theme</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SURFACE_TOKENS.map(token => (
              <div
                key={token.cssVar}
                className="flex items-center gap-3 rounded-xl border border-hair bg-canvas p-3"
              >
                <div
                  className={`h-10 w-10 shrink-0 rounded-lg border border-hair ${token.swatchClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">{token.label}</p>
                  <p className="truncate font-mono text-[11px] text-ink-soft">{token.cssVar}</p>
                  <p className="truncate font-mono text-[11px] text-ink-faint">
                    {resolvedValues[token.cssVar] || token.utility}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Typography & Tabular Numerals */}
        <section aria-labelledby="lab-type-heading" className="rounded-2xl border border-hair bg-surface p-6 space-y-5">
          <h2 id="lab-type-heading" className="text-lg font-bold text-ink">
            Typography &amp; Financial Numerals
          </h2>
          <div className="divide-y divide-hair">
            <div className="py-3 first:pt-0">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">Hero Balance · tnum</p>
              <p className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight text-ink tnum">
                €1,248.50
              </p>
            </div>
            <div className="py-3">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">Page Title</p>
              <p className="mt-1 text-2xl font-bold tracking-tight text-ink">
                Balances &amp; Settlements
              </p>
            </div>
            <div className="py-3">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">Section Heading</p>
              <p className="mt-1 text-lg font-bold text-ink">
                Suggested transfers
              </p>
            </div>
            <div className="py-3">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">Body Copy</p>
              <p className="mt-1 text-sm leading-6 text-ink-soft">
                All expenses and settlements use integer minor units so rounding errors never drift across splits.
              </p>
            </div>
            <div className="py-3 last:pb-0">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">Monospace Tabular Alignment</p>
              <div className="mt-2 grid max-w-xs gap-1 font-mono text-sm tnum">
                <div className="flex justify-between">
                  <span className="text-ink-soft">Alex Morgan</span>
                  <span className="font-bold text-owed">+€145.50</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-soft">Sam Rivera</span>
                  <span className="font-bold text-owe">-€90.00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-soft">Jordan Lee</span>
                  <span className="font-bold text-owe">-€55.50</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Radii & Elevation */}
        <section aria-labelledby="lab-radii-heading" className="rounded-2xl border border-hair bg-surface p-6 space-y-4">
          <h2 id="lab-radii-heading" className="text-lg font-bold text-ink">
            Radii, Hairlines &amp; Surfaces
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-hair bg-canvas p-4">
              <p className="font-mono text-xs font-bold text-brand">rounded-2xl (16px)</p>
              <p className="mt-1 text-xs text-ink-soft">Primary grouped cards &amp; desktop dialogs</p>
            </div>
            <div className="rounded-xl border border-hair bg-canvas p-4">
              <p className="font-mono text-xs font-bold text-brand">rounded-xl (12px)</p>
              <p className="mt-1 text-xs text-ink-soft">Buttons, form inputs &amp; inset rows</p>
            </div>
            <div className="rounded-lg border border-hair bg-canvas p-4">
              <p className="font-mono text-xs font-bold text-brand">rounded-lg (8px)</p>
              <p className="mt-1 text-xs text-ink-soft">Compact segmented controls &amp; chips</p>
            </div>
            <div className="glass-surface rounded-2xl p-4">
              <p className="inline-flex items-center gap-1 font-mono text-xs font-bold text-brand">
                <Layers size={13} /> .glass-surface
              </p>
              <p className="mt-1 text-xs text-ink-soft">Frosted blur(20px) + 0.5px hairline</p>
            </div>
          </div>
        </section>

        {/* Spring Motion Demos */}
        <section aria-labelledby="lab-motion-heading" className="rounded-2xl border border-hair bg-surface p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="lab-motion-heading" className="text-lg font-bold text-ink">
                Spring Motion Curves &amp; Micro-Interactions
              </h2>
              <p className="text-xs text-ink-soft">Trigger transitions to compare easing curves and tactile feedback.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMotionMoved(m => !m)}
                className="tactile-press inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white cursor-pointer"
              >
                <Play size={14} /> Replay curves
              </button>
              <button
                type="button"
                onClick={() => {
                  setBadgeKey(k => k + 1)
                  setToastKey(k => k + 1)
                }}
                className="tactile-press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-inset cursor-pointer"
              >
                <Sparkles size={14} /> Replay keyframes
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {MOTION_CURVES.map(curve => (
              <div key={curve.cssVar} className="rounded-xl border border-hair bg-canvas p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink">{curve.name}</span>
                  <span className="font-mono text-ink-soft">{curve.cssVar}: {curve.value}</span>
                </div>
                <div className="relative h-10 overflow-hidden rounded-lg bg-surface-inset p-1">
                  <div
                    className="h-8 w-20 rounded-md bg-brand"
                    style={{
                      transform: motionMoved ? "translateX(calc(100% + 8rem))" : "translateX(0)",
                      transitionProperty: "transform",
                      transitionDuration: curve.duration,
                      transitionTimingFunction: curve.value,
                    }}
                  />
                </div>
                <p className="text-xs text-ink-faint">{curve.usage}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <div
              key={`toast-${toastKey}`}
              className="animate-toast-in inline-flex items-center gap-2 rounded-xl border border-hair bg-surface-inset px-4 py-2.5 text-xs font-semibold text-ink"
            >
              <Check size={14} className="text-owed" />
              .animate-toast-in preview
            </div>
            <span
              key={`badge-${badgeKey}`}
              className="animate-badge-pop inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand"
            >
              .animate-badge-pop
            </span>
          </div>
        </section>

        {/* Interactive Component States */}
        <section aria-labelledby="lab-components-heading" className="rounded-2xl border border-hair bg-surface p-6 space-y-6">
          <h2 id="lab-components-heading" className="text-lg font-bold text-ink">
            Interactive Component States
          </h2>

          {/* Buttons */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">Buttons</h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                className="tactile-press min-h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white cursor-pointer"
              >
                Primary
              </button>
              <button
                type="button"
                className="tactile-press min-h-11 rounded-xl border border-hair bg-surface px-5 text-sm font-semibold text-ink hover:bg-surface-inset cursor-pointer"
              >
                Secondary
              </button>
              <button
                type="button"
                className="tactile-press min-h-11 rounded-xl bg-surface-inset px-5 text-sm font-semibold text-ink cursor-pointer"
              >
                Inset Ghost
              </button>
              <button
                type="button"
                className="tactile-press min-h-11 rounded-xl bg-owe px-5 text-sm font-bold text-white cursor-pointer"
              >
                Destructive
              </button>
              <button
                type="button"
                disabled
                className="min-h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white opacity-50 cursor-not-allowed"
              >
                Disabled
              </button>
            </div>
          </div>

          {/* Badges */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">Badges &amp; Status Pills</h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
                Owner
              </span>
              <span className="rounded-full bg-owed-soft px-3 py-1 font-mono text-xs font-bold text-owed tnum">
                +€145.50 owed
              </span>
              <span className="rounded-full bg-owe-soft px-3 py-1 font-mono text-xs font-bold text-owe tnum">
                -€90.00 owe
              </span>
              <span className="rounded-full border border-hair bg-surface-inset px-3 py-1 text-xs font-semibold text-ink-soft">
                Settled
              </span>
            </div>
          </div>

          {/* Inputs */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">Inputs &amp; Validation</h3>
            <div className="grid gap-4 md:grid-cols-3">
              <FormField label="Expense description" hint="Shown in trip activity and splits">
                <input
                  id="lab-expense-title"
                  type="text"
                  value={sampleName}
                  onChange={e => setSampleName(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-hair bg-surface px-3.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand"
                />
              </FormField>
              <FormField label="Amount (EUR)" hint="Integer minor units with tabular numerals">
                <CurrencyInput
                  id="lab-currency-input"
                  currency="EUR"
                  valueMinor={sampleAmountMinor}
                  onChange={setSampleAmountMinor}
                />
              </FormField>
              <FormField label="Validation error" error="Amount must be greater than zero.">
                <input
                  id="lab-error-input"
                  type="text"
                  defaultValue="0.00"
                  aria-invalid="true"
                  className="min-h-11 w-full rounded-xl border border-owe bg-surface px-3.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-owe"
                />
              </FormField>
            </div>
          </div>

          {/* Modal Dialogs */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">Modal Dialogs</h3>
            <p className="text-xs text-ink-soft">
              Launch production dialog components with live focus trapping, Escape dismissal, and dark-mode parity.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="tactile-press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-inset cursor-pointer"
              >
                <AlertCircle size={15} className="text-brand" /> Open ConfirmDialog
              </button>
              <button
                type="button"
                onClick={() => setDangerConfirmOpen(true)}
                className="tactile-press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-owe hover:bg-owe-soft cursor-pointer"
              >
                <ShieldAlert size={15} className="text-owe" /> Open Danger ConfirmDialog
              </button>
              <button
                type="button"
                onClick={() => setSettlementOpen(true)}
                className="tactile-press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-inset cursor-pointer"
              >
                Open SettlementDialog
              </button>
              <button
                type="button"
                onClick={() => setInviteOpen(true)}
                className="tactile-press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-inset cursor-pointer"
              >
                Open InviteTravelerModal
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Live Production Dialog Instances */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title="Mark trip as settled?"
        description="All balances are zero. Settled trips remain readable and can be reopened by an owner later."
        confirmLabel="Mark settled"
      />

      <ConfirmDialog
        open={dangerConfirmOpen}
        onClose={() => setDangerConfirmOpen(false)}
        onConfirm={() => setDangerConfirmOpen(false)}
        title="Delete expense?"
        description="This soft-deletes the expense and logs an audit entry. An owner can restore it later."
        confirmLabel="Delete"
        danger
      />

      <SettlementDialog
        open={settlementOpen}
        onClose={() => setSettlementOpen(false)}
        tripId="design-lab-demo"
        fromId="demo-sam"
        toId="demo-user"
        fromName="Sam Rivera"
        toName="Alex Morgan"
        outstandingMinor={9000}
        currency="EUR"
        balanceAvailable={false}
      />

      <InviteTravelerModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        tripId="design-lab-demo"
        tripName="Lisbon Long Weekend"
      />
    </div>
  )
}

export default DesignLabPage
