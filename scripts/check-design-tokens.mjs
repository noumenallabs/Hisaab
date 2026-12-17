#!/usr/bin/env node
/**
 * Zero-dependency Design Token & WCAG 2.2 AA Contrast Governance Check.
 *
 * Verifies:
 * 1. src/index.css defines dark mode tokens once (no duplicated @media block).
 * 2. All 24 core WCAG 2.2 AA light/dark token pairs pass (4.5:1 text, 3.0:1 borders).
 * 3. Extended semantic, category, and avatar pairs pass WCAG 2.2 AA in light & dark modes.
 * 4. Zero raw Tailwind palette overrides exist in non-test src/ files.
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, "..")
const CSS_PATH = path.join(ROOT, "src", "index.css")
const SRC_DIR = path.join(ROOT, "src")

// ---------- Color math (sRGB WCAG 2.2) ----------

function parseColor(raw) {
  const val = raw.trim().toLowerCase()
  if (val.startsWith("#")) {
    const hex = val.slice(1)
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      }
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      }
    }
  }
  const rgba = val.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/
  )
  if (rgba) {
    return {
      r: Number(rgba[1]),
      g: Number(rgba[2]),
      b: Number(rgba[3]),
      a: rgba[4] !== undefined ? Number(rgba[4]) : 1,
    }
  }
  throw new Error(`Unsupported color value: ${raw}`)
}

function compositeOver(fg, bg) {
  const alpha = fg.a
  return {
    r: Math.round(fg.r * alpha + bg.r * (1 - alpha)),
    g: Math.round(fg.g * alpha + bg.g * (1 - alpha)),
    b: Math.round(fg.b * alpha + bg.b * (1 - alpha)),
    a: 1,
  }
}

function relativeLuminance({ r, g, b }) {
  const [R, G, B] = [r, g, b].map((channel) => {
    const s = channel / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * R + 0.7152 * G + 0.0722 * B
}

function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1)
  const l2 = relativeLuminance(c2)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

// ---------- CSS block parser ----------

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "")
}

function extractVarsFromBlock(blockBody) {
  const vars = {}
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi
  let m
  while ((m = re.exec(blockBody)) !== null) {
    vars[m[1]] = m[2].trim()
  }
  return vars
}

function extractTopLevelBlocks(css) {
  const clean = stripComments(css)
  const rootBlocks = []
  const darkBlocks = []
  const mediaDarkTokenBlocks = []

  // Simple brace-matching walker
  let i = 0
  while (i < clean.length) {
    const braceIdx = clean.indexOf("{", i)
    if (braceIdx === -1) break
    const rawSelector = clean.slice(i, braceIdx)
    const selector = (rawSelector.includes(";") ? rawSelector.slice(rawSelector.lastIndexOf(";") + 1) : rawSelector).trim()
    let depth = 1
    let j = braceIdx + 1
    while (j < clean.length && depth > 0) {
      if (clean[j] === "{") depth++
      else if (clean[j] === "}") depth--
      j++
    }
    const body = clean.slice(braceIdx + 1, j - 1)
    if (selector === ":root") {
      rootBlocks.push(extractVarsFromBlock(body))
    } else if (selector === ".dark" || selector === ":root.dark") {
      darkBlocks.push(extractVarsFromBlock(body))
    } else if (selector.startsWith("@media") && selector.includes("prefers-color-scheme: dark")) {
      const innerVars = extractVarsFromBlock(body)
      if (Object.keys(innerVars).length > 0) {
        mediaDarkTokenBlocks.push(innerVars)
      }
    }
    i = j
  }

  return { rootBlocks, darkBlocks, mediaDarkTokenBlocks }
}

// ---------- 1 & 2. Check src/index.css tokens ----------

const cssSource = fs.readFileSync(CSS_PATH, "utf8")
const { rootBlocks, darkBlocks, mediaDarkTokenBlocks } = extractTopLevelBlocks(cssSource)

const errors = []

if (mediaDarkTokenBlocks.length > 0) {
  errors.push(
    `Duplicated dark mode tokens found in @media (prefers-color-scheme: dark) block (${Object.keys(mediaDarkTokenBlocks[0]).length} tokens). Dark tokens must have a single source of truth in .dark.`
  )
}
if (darkBlocks.length !== 1) {
  errors.push(`Expected exactly 1 .dark token block in src/index.css, found ${darkBlocks.length}.`)
}
if (rootBlocks.length !== 1) {
  errors.push(`Expected exactly 1 :root token block in src/index.css, found ${rootBlocks.length}.`)
}

const lightTokens = rootBlocks[0] ?? {}
const darkTokens = darkBlocks[0] ?? {}

function resolveColor(tokens, tokenName, backdropName) {
  const raw = tokens[tokenName]
  if (!raw) throw new Error(`Missing CSS token ${tokenName}`)
  const color = parseColor(raw)
  if (color.a < 1) {
    const backdrop = parseColor(tokens[backdropName])
    return compositeOver(color, backdrop)
  }
  return color
}

const CORE_PAIR_SPECS = [
  { fg: "--ink", bg: "--surface", min: 4.5, label: "ink on surface" },
  { fg: "--ink", bg: "--canvas", min: 4.5, label: "ink on canvas" },
  { fg: "--ink-soft", bg: "--surface", min: 4.5, label: "ink-soft on surface" },
  { fg: "--ink-soft", bg: "--canvas", min: 4.5, label: "ink-soft on canvas" },
  { fg: "--ink-faint", bg: "--surface", min: 4.5, label: "ink-faint on surface" },
  { fg: "--ink-faint", bg: "--canvas", min: 4.5, label: "ink-faint on canvas" },
  { fg: "--brand", bg: "--surface", min: 4.5, label: "brand on surface" },
  { fg: "--on-brand", bg: "--brand", min: 4.5, label: "on-brand on brand" },
  { fg: "--owed", bg: "--surface", min: 4.5, label: "owed on surface" },
  { fg: "--owe", bg: "--surface", min: 4.5, label: "owe on surface" },
  { fg: "--hair", bg: "--surface", min: 3.0, label: "hair border on surface" },
  { fg: "--hair-opaque", bg: "--surface", min: 3.0, label: "hair-opaque border on surface" },
]

const EXTENDED_PAIR_SPECS = [
  { fg: "--brand", bg: "--brand-soft", backdrop: "--surface", min: 4.5, label: "brand on brand-soft" },
  { fg: "--on-brand", bg: "--brand-hover", min: 4.5, label: "on-brand on brand-hover" },
  { fg: "--owed", bg: "--owed-soft", backdrop: "--surface", min: 4.5, label: "owed on owed-soft" },
  { fg: "--on-owed", bg: "--owed", min: 4.5, label: "on-owed on owed" },
  { fg: "--owe", bg: "--owe-soft", backdrop: "--surface", min: 4.5, label: "owe on owe-soft" },
  { fg: "--on-owe", bg: "--owe", min: 4.5, label: "on-owe on owe" },
  { fg: "--warning", bg: "--surface", min: 4.5, label: "warning on surface" },
  { fg: "--warning", bg: "--warning-soft", backdrop: "--surface", min: 4.5, label: "warning on warning-soft" },
  ...["food", "transport", "accommodation", "tickets", "shopping", "other"].map((c) => ({
    fg: `--cat-${c}-fg`,
    bg: `--cat-${c}-bg`,
    min: 4.5,
    label: `category ${c} badge`,
  })),
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({
    fg: `--avatar-${n}-fg`,
    bg: `--avatar-${n}-bg`,
    min: 4.5,
    label: `avatar palette ${n}`,
  })),
]

function evaluatePairs(specs, modeName, tokens) {
  let passed = 0
  for (const spec of specs) {
    try {
      const bgColor = resolveColor(tokens, spec.bg, spec.backdrop ?? "--surface")
      const fgRaw = tokens[spec.fg]
      if (!fgRaw) throw new Error(`Missing CSS token ${spec.fg}`)
      let fgColor = parseColor(fgRaw)
      if (fgColor.a < 1) {
        fgColor = compositeOver(fgColor, bgColor)
      }
      const ratio = contrastRatio(fgColor, bgColor)
      if (ratio >= spec.min) {
        passed++
      } else {
        errors.push(
          `[${modeName}] FAIL ${spec.label} (${spec.fg} on ${spec.bg}): ${ratio.toFixed(2)}:1 < ${spec.min}:1`
        )
      }
    } catch (err) {
      errors.push(`[${modeName}] ERROR ${spec.label}: ${err.message}`)
    }
  }
  return { passed, total: specs.length }
}

const coreLight = evaluatePairs(CORE_PAIR_SPECS, "light", lightTokens)
const coreDark = evaluatePairs(CORE_PAIR_SPECS, "dark", darkTokens)
const extLight = evaluatePairs(EXTENDED_PAIR_SPECS, "light", lightTokens)
const extDark = evaluatePairs(EXTENDED_PAIR_SPECS, "dark", darkTokens)

const corePassed = coreLight.passed + coreDark.passed
const coreTotal = coreLight.total + coreDark.total
const extPassed = extLight.passed + extDark.passed
const extTotal = extLight.total + extDark.total

// ---------- 3. Scan src/ for raw Tailwind palette classes ----------

const PALETTES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose"
const PREFIXES =
  "bg|text|border|ring|from|via|to|fill|stroke|outline|decoration|divide|shadow|accent|caret|placeholder"
const RAW_PALETTE_RE = new RegExp(
  `(?:^|[\\s"'\`{])((?:[a-z0-9-]+:)*(?:${PREFIXES})-(?:${PALETTES})-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\\/\\d+)?)`,
  "g"
)

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, out)
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.test\.|\.spec\./.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

const violations = []
for (const file of walkFiles(SRC_DIR)) {
  const rel = path.relative(ROOT, file)
  const lines = fs.readFileSync(file, "utf8").split("\n")
  lines.forEach((line, idx) => {
    let m
    RAW_PALETTE_RE.lastIndex = 0
    while ((m = RAW_PALETTE_RE.exec(line)) !== null) {
      violations.push(`${rel}:${idx + 1}: raw Tailwind palette class "${m[1]}"`)
    }
  })
}

for (const v of violations) {
  errors.push(v)
}

// ---------- Output summary ----------

console.log(`Design Token Governance Check`)
console.log(`  Core WCAG 2.2 AA pairs : ${corePassed}/${coreTotal} passed`)
console.log(`  Extended semantic pairs: ${extPassed}/${extTotal} passed`)
console.log(`  Dark token blocks      : ${darkBlocks.length} (.dark), ${mediaDarkTokenBlocks.length} (@media duplicate)`)
console.log(`  Raw Tailwind overrides : ${violations.length} across src/**/*.{ts,tsx}`)

if (errors.length > 0) {
  console.error(`\nFound ${errors.length} token governance issue(s):`)
  for (const e of errors) {
    console.error(`  - ${e}`)
  }
  process.exit(1)
}

console.log("\nAll design token checks passed!")
