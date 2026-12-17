# Hisaab Design System

This directory is the living source of truth for **Hisaab** UI design rules, semantic tokens, typography, radii, motion curves, and dark-mode parity. All token values below mirror the live CSS custom properties in `src/index.css`.

> **Brand note:** The product name is **Hisaab** (replacing legacy `TripSplit` and `SplitPurse` working titles). Do not introduce legacy names in UI copy, docs, or new storage keys.

---

## 1. Visual Language

Hisaab follows an **Apple HIG Inset Grouped** travel-finance aesthetic:

- **Grouped hierarchy:** Light mode pairs an inset gray canvas (`--canvas`) with crisp white grouped cards (`--surface`). Dark mode pairs an OLED true-black canvas (`#000000`) with elevated charcoal cards (`#1c1c1e`) and inner insets (`#2c2c2e`).
- **Financial clarity:** All monetary values use monospace or tabular numerals (`.tnum`), explicit signed formatting, and semantic status colors (`--owed` for money owed to you, `--owe` for money you owe, `--brand` for primary actions).
- **Retina hairlines & frosted glass:** Navigation bars and mobile docks use `.glass-header`, `.glass-surface`, and `.glass-dock` with `0.5px` `--hair` borders rather than heavy drop shadows.
- **No decorative clutter:** Prefer clean typography, tactile press feedback, and scannable financial rows over gradients or decorative illustrations.

---

## 2. Semantic Color Tokens (`src/index.css`)

Always reference semantic Tailwind utilities (`bg-canvas`, `bg-surface`, `text-ink`, `text-ink-soft`, `border-hair`, `bg-brand`, `text-owed`, `text-owe`, etc.) rather than raw Tailwind palette classes (`bg-blue-600`, `text-rose-500`) or raw hex literals. Enforced in CI by `pnpm lint:tokens`.

### Surfaces, Text & Hairlines

| CSS Custom Property | Tailwind Utility | Light Mode (`:root`) | Dark Mode (`.dark` / `prefers-color-scheme: dark`) | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `--ink` | `text-ink` | `#000000` | `#ffffff` | Primary labels, headings, key amounts |
| `--ink-soft` | `text-ink-soft` | `#545458` | `#aeaeb2` | Secondary labels, metadata, helper copy |
| `--ink-faint` | `text-ink-faint` | `#68686d` | `#98989d` | Tertiary labels, timestamps, subtle captions |
| `--canvas` | `bg-canvas` | `#f2f2f7` | `#000000` | Page background (iOS Grouped / OLED True Black) |
| `--canvas-glass` | `bg-canvas-glass` | `rgba(242, 242, 247, 0.82)` | `rgba(0, 0, 0, 0.82)` | Translucent canvas backdrop |
| `--surface` | `bg-surface` | `#ffffff` | `#1c1c1e` | Primary grouped cards, inputs, modals |
| `--surface-glass` | `bg-surface-glass` | `rgba(255, 255, 255, 0.85)` | `rgba(28, 28, 30, 0.85)` | Frosted headers, docks, glass cards |
| `--surface-inset` | `bg-surface-inset` | `#f2f2f7` | `#2c2c2e` | Nested inset panels, pill tracks, wells |
| `--hair` | `border-hair` | `rgba(60, 60, 67, 0.14)` | `rgba(255, 255, 255, 0.12)` | Translucent `0.5px` / `1px` separators |
| `--hair-opaque` | `border-hair-opaque` | `#e5e5ea` | `#38383a` | Opaque dividers & scrollbar thumbs |
| `--hair-glass` | `border-hair-glass` | `rgba(60, 60, 67, 0.10)` | `rgba(255, 255, 255, 0.08)` | Subtle borders on translucent surfaces |

### Semantic Accents & Status

| CSS Custom Property | Tailwind Utility | Light Mode (`:root`) | Dark Mode (`.dark`) | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `--brand` | `bg-brand` / `text-brand` | `#005fcc` | `#409cff` | Primary actions, active nav, focus rings |
| `--brand-solid` | `.dark .bg-brand.text-white` | `#005fcc` | `#005fcc` | Solid primary button fill guaranteeing >= 4.5:1 with white text in dark mode |
| `--brand-soft` | `bg-brand-soft` | `rgba(0, 95, 204, 0.10)` | `rgba(64, 156, 255, 0.16)` | Tinted brand badges & active highlights |
| `--owed` | `bg-owed` / `text-owed` | `#146c2e` | `#30d158` | Positive net balance (owed to user) |
| `--owed-soft` | `bg-owed-soft` | `rgba(20, 108, 46, 0.12)` | `rgba(48, 209, 88, 0.16)` | Positive balance badge fill |
| `--owe` | `bg-owe` / `text-owe` | `#b91c1c` | `#ff6961` | Negative net balance (user owes), destructive actions |
| `--owe-solid` | `.dark .bg-owe.text-white` | `#b91c1c` | `#b91c1c` | Solid destructive button fill guaranteeing >= 4.5:1 with white text in dark mode |
| `--owe-soft` | `bg-owe-soft` | `rgba(185, 28, 28, 0.12)` | `rgba(255, 105, 97, 0.16)` | Negative balance & alert fill |
| `--system-gray` | `text-system-gray` | `#68686d` | `#98989d` | Neutral settled state, inactive icons |

---

## 3. Typography & Financial Numerals

Defined in `@theme` in `src/index.css`:

- **Sans stack (`--font-sans`):** `"MFont", -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Plus Jakarta Sans", "Helvetica Neue", sans-serif`
- **Mono stack (`--font-mono`):** `"SF Mono", "JetBrains Mono", ui-monospace, Menlo, Monaco, Consolas, monospace`
- **Tabular numerals (`.tnum`):** Always apply `.tnum` (`font-variant-numeric: tabular-nums`) to currency amounts, percentages, split counts, and dates in lists so columns align cleanly without horizontal jitter.

### Type Scale

| Role | Classes | Usage |
| :--- | :--- | :--- |
| Hero / Balance Display | `text-3xl sm:text-4xl font-bold tracking-tight tnum` | Net trip balance, total group spend |
| Page Title | `text-2xl font-bold tracking-tight text-ink` | Primary route `<h1>` |
| Section / Card Heading | `text-lg font-bold text-ink` | Card headers, modal titles |
| Row Title / Control | `text-sm font-semibold text-ink` | Expense descriptions, button labels |
| Body / Helper Copy | `text-sm leading-6 text-ink-soft` | Descriptions, empty states, dialog bodies |
| Eyebrow / Field Label | `text-xs font-bold uppercase tracking-wider text-ink-soft` | Form labels, table/section eyebrows |
| Micro Badge / Pill | `text-[11px] font-bold uppercase tracking-wide` | Status pills, role tags |

---

## 4. Spacing, Touch Targets & Corner Radii

- **Minimum touch target:** All interactive buttons, links, inputs, and controls MUST use `min-h-11` (`44px`) on mobile for comfortable one-handed tapping.
- **Page container:** Standard content width uses `mx-auto max-w-5xl px-4 sm:px-6` with vertical section spacing `space-y-6`.
- **Card padding:** `p-5 sm:p-6` on primary grouped cards; `p-3.5` or `p-4` on nested rows and inset wells.

### Corner Radii

| Surface | Tailwind Token | Pixels | Usage |
| :--- | :--- | :--- | :--- |
| Primary grouped cards & desktop modals | `rounded-2xl` | `16px` | Main content cards, dialogs on `sm+` |
| Mobile bottom sheets | `rounded-t-3xl` | `24px` | Full-width sheet modals on `< sm` |
| Buttons, inputs, nested cards | `rounded-xl` | `12px` | Controls, form fields, list items, alerts |
| Compact inline controls / icon chips | `rounded-lg` | `8px` | Compact segmented buttons, code chips |
| Badges, avatars, grab bars | `rounded-full` | `9999px` | Status pills, user avatars, sheet handles |

---

## 5. Surfaces, Hairlines & Motion Curves

### Frosted Glass & Hairline Utilities (`src/index.css`)

- `.glass-header`: Sticky top navigation (`blur(20px) saturate(180%)`, bottom `0.5px` hairline).
- `.glass-surface`: Elevated translucent card (`blur(20px) saturate(160%)`, `0.5px` hairline border).
- `.glass-dock`: Mobile bottom navigation dock (`blur(20px) saturate(180%)`, top `0.5px` hairline).
- `.hairline-b`, `.hairline-t`, `.hairline-x`, `.hairline-y`: Crisp `0.5px` separators using `--color-hair`.

### Spring Motion & Reduced Motion

Defined in `@theme` in `src/index.css`:

| Token / Utility | Value | Usage |
| :--- | :--- | :--- |
| `--ease-spring` | `cubic-bezier(0.16, 1, 0.3, 1)` | Primary UI transitions, `.tactile-press`, `.tactile-card`, `.animate-toast-in` |
| `--ease-spring-snappy` | `cubic-bezier(0.2, 0, 0, 1)` | Fast state snaps, toggles, focus transitions |
| `--ease-spring-bouncy` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Celebratory micro-interactions (`.animate-badge-pop`) |
| `.tactile-press` | `scale(0.97)` on `:active` | Buttons and interactive chips |
| `.tactile-card` | `scale(0.985)` on `:active` | Tappable cards and rows |

- **Reduced motion:** `src/index.css` globally honors `@media (prefers-reduced-motion: reduce)` by collapsing animation/transition durations to `0.01ms` and disabling active scale transforms. Never override this with inline `!important` animations.

---

## 6. Dark-Mode Parity & Accessibility Rules

1. **Theme activation:** `ThemeProvider` (`src/lib/theme.tsx`) persists user choice under `localStorage["hissaab-theme"]` (`"light" | "dark" | "system"`) and toggles `.dark` / `.light` on `<html>`. Tailwind v4 dark variants use `@custom-variant dark (&:where(.dark, .dark *));`.
2. **WCAG 2.1 AA contrast:** Normal text (`< 18pt` / `< 14pt bold`) MUST achieve at least **4.5:1** contrast against its rendered background in **both** light and dark themes. Large text and UI components require at least **3:1**.
3. **Focus visibility:** All focusable elements inherit `:focus-visible` (`2px solid var(--color-brand)`, `outline-offset: 2px`) or explicit `focus-visible:ring-2 focus-visible:ring-brand`.
4. **Modal dialogs:** Every modal (`ConfirmDialog`, `SettlementDialog`, `InviteTravelerModal`, `PairwiseBreakdownDialog`, `ShareSummaryModal`) must render via portal with `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, keyboard `Escape` dismissal, `Tab` focus trapping, `aria-hidden="true"` on `#root` while open, and focus restoration on close.

---

## 7. Developer Tooling & CI Quality Gates

- **Interactive Prototype Lab (`/design-lab`):** Run `pnpm dev` and visit `http://127.0.0.1:8443/design-lab` to inspect live semantic tokens, typography, radii, spring curves, side-by-side light/dark comparison, and interactive states for buttons, inputs, badges, and dialogs. Gated by `import.meta.env.DEV` so zero bytes ship in production `dist/`.
- **Token Lint (`pnpm lint:tokens`):** Blocks any new raw Tailwind palette utility classes or unapproved hex color literals in `src/`, ratcheting against `scripts/token-lint-baseline.json`.
- **Accessibility Gate (`pnpm exec playwright test e2e/a11y.spec.ts`):** Runs `@axe-core/playwright` WCAG 2.1 AA checks across light mode, dark mode, and open modal dialogs.
- **Visual Regression Gate (`pnpm test:visual`):** Runs Playwright `toHaveScreenshot` diffs across `mobile` (`390x844`) and `desktop` (`1440x900`) viewports in light and dark themes.
