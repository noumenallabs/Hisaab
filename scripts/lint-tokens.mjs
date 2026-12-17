#!/usr/bin/env node
/**
 * Design Token Lint Gate for Hisaab
 *
 * Detects raw Tailwind palette utility classes (e.g. bg-blue-600, text-rose-500)
 * and unapproved hex color literals (#rgb / #rrggbb) in src/ outside src/index.css.
 *
 * Uses scripts/token-lint-baseline.json as a per-file ratchet so existing debt
 * can be burned down incrementally while blocking any new raw color overrides.
 *
 * Usage:
 *   node scripts/lint-tokens.mjs                  # check against baseline (CI)
 *   node scripts/lint-tokens.mjs --update-baseline # regenerate baseline file
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, "..")
const SRC_DIR = path.join(ROOT, "src")
const BASELINE_PATH = path.join(__dirname, "token-lint-baseline.json")

const EXCLUDED_FILES = new Set([
  "src/index.css",
])

const PALETTE_RE =
  /\b(?:bg|text|border|ring|from|via|to|fill|stroke|divide|outline|accent|decoration|placeholder|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?:\/\d{1,3})?\b/g

const HEX_RE =
  /(?<![\w-])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full, out)
    } else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function scanFile(absPath) {
  const content = fs.readFileSync(absPath, "utf8")
  const lines = content.split(/\r?\n/)
  const paletteMatches = []
  const hexMatches = []

  lines.forEach((line, idx) => {
    const lineNo = idx + 1
    for (const match of line.matchAll(PALETTE_RE)) {
      paletteMatches.push({ line: lineNo, token: match[0] })
    }
    for (const match of line.matchAll(HEX_RE)) {
      hexMatches.push({ line: lineNo, token: match[0] })
    }
  })

  return { paletteMatches, hexMatches }
}

function main() {
  const updateBaseline = process.argv.includes("--update-baseline")
  const files = walk(SRC_DIR).sort()

  const current = {}
  const details = {}
  let totalPalette = 0
  let totalHex = 0

  for (const absPath of files) {
    const rel = path.relative(ROOT, absPath).split(path.sep).join("/")
    if (EXCLUDED_FILES.has(rel)) continue

    const { paletteMatches, hexMatches } = scanFile(absPath)
    if (paletteMatches.length > 0 || hexMatches.length > 0) {
      current[rel] = {
        palette: paletteMatches.length,
        hex: hexMatches.length,
      }
      details[rel] = { paletteMatches, hexMatches }
      totalPalette += paletteMatches.length
      totalHex += hexMatches.length
    }
  }

  if (updateBaseline) {
    const payload = {
      _comment:
        "Allowlist baseline for legacy raw Tailwind palette classes and hex literals. Do not increase counts; run `node scripts/lint-tokens.mjs --update-baseline` after burning down legacy debt.",
      files: current,
    }
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(payload, null, 2) + "\n", "utf8")
    console.log(
      `Updated ${path.relative(ROOT, BASELINE_PATH)} (${Object.keys(current).length} files: ${totalPalette} palette, ${totalHex} hex).`,
    )
    return
  }

  if (!fs.existsSync(BASELINE_PATH)) {
    console.error(
      `Missing baseline file at ${path.relative(ROOT, BASELINE_PATH)}. Run \`node scripts/lint-tokens.mjs --update-baseline\` first.`,
    )
    process.exit(1)
  }

  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"))
  const allowedFiles = baseline.files ?? {}

  const failures = []
  const improvements = []

  for (const [rel, counts] of Object.entries(current)) {
    const allowed = allowedFiles[rel] ?? { palette: 0, hex: 0 }
    if (counts.palette > allowed.palette) {
      failures.push({
        file: rel,
        kind: "raw Tailwind palette class",
        found: counts.palette,
        allowed: allowed.palette,
        samples: details[rel].paletteMatches.slice(0, 5),
      })
    }
    if (counts.hex > allowed.hex) {
      failures.push({
        file: rel,
        kind: "hex color literal",
        found: counts.hex,
        allowed: allowed.hex,
        samples: details[rel].hexMatches.slice(0, 5),
      })
    }
    if (counts.palette < allowed.palette || counts.hex < allowed.hex) {
      improvements.push(`${rel} (palette ${allowed.palette}→${counts.palette}, hex ${allowed.hex}→${counts.hex})`)
    }
  }

  for (const [rel, allowed] of Object.entries(allowedFiles)) {
    if (!current[rel] && (allowed.palette > 0 || allowed.hex > 0)) {
      improvements.push(`${rel} (cleared: palette ${allowed.palette}→0, hex ${allowed.hex}→0)`)
    }
  }

  if (failures.length > 0) {
    console.error("Design token lint failed! New raw color overrides detected:\n")
    for (const f of failures) {
      console.error(`  ✗ ${f.file}: ${f.found} ${f.kind}(es) found (baseline allows ${f.allowed})`)
      for (const s of f.samples) {
        console.error(`      L${s.line}: ${s.token}`)
      }
    }
    console.error(
      "\nUse semantic design tokens from src/index.css (bg-canvas, bg-surface, text-ink, text-ink-soft, bg-brand, text-owed, text-owe, border-hair) instead. See docs/design-system/README.md.",
    )
    process.exit(1)
  }

  console.log(
    `Design token lint passed (${Object.keys(current).length} legacy files within baseline: ${totalPalette} palette, ${totalHex} hex).`,
  )
  if (improvements.length > 0) {
    console.log(
      `Tip: ${improvements.length} file(s) reduced legacy token debt. Run \`node scripts/lint-tokens.mjs --update-baseline\` to ratchet the baseline down.`,
    )
  }
}

main()
