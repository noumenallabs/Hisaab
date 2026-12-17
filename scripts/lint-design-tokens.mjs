#!/usr/bin/env node
/**
 * Design Token Lint Guardrail
 *
 * Rejects raw Tailwind palette color utility classes and inline hex color literals
 * anywhere in src/ outside src/index.css so all UI surfaces, statuses, and categories
 * stay bound to semantic OKLCH design tokens.
 */
import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const SRC_DIR = path.join(ROOT, "src")
const ALLOWED_TOKEN_FILE = path.normalize(path.join(SRC_DIR, "index.css"))

const TAILWIND_PALETTE_NAMES = [
  "slate",
  "gray",
  "zinc",
  "neutral",
  "stone",
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
].join("|")

const RAW_TAILWIND_REGEX = new RegExp(
  `\\b(?:[a-z0-9-]+:)*(?:bg|text|border|ring|from|via|to|fill|stroke|outline|decoration|accent|caret|divide|shadow|placeholder)-(?:${TAILWIND_PALETTE_NAMES})-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\\/\\d+)?\\b`,
  "g"
)

// Matches inline CSS hex colors (#RGB, #RGBA, #RRGGBB, #RRGGBBAA) inside quotes,
// template literals, JSX attributes, or Tailwind arbitrary values like bg-[#fff].
const INLINE_HEX_REGEX =
  /(?:["'`=\[(,\s:])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?=["'`\])},\s;]|$)/g

function walkFiles(dir) {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath))
    } else if (/\.(?:tsx?|jsx?|css)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

function stripLineComment(line) {
  // Strip trailing // comments only when not preceded by : (e.g. https://)
  const idx = line.search(/(^|[^:])\/\//)
  if (idx === -1) return line
  return line.slice(0, idx === 0 ? 0 : idx + 1)
}

const violations = []

for (const filePath of walkFiles(SRC_DIR)) {
  if (path.normalize(filePath) === ALLOWED_TOKEN_FILE) continue

  const relPath = path.relative(ROOT, filePath)
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/)

  let inBlockComment = false
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (inBlockComment) {
      const endIdx = line.indexOf("*/")
      if (endIdx === -1) continue
      line = line.slice(endIdx + 2)
      inBlockComment = false
    }
    const startBlock = line.indexOf("/*")
    if (startBlock !== -1) {
      const endBlock = line.indexOf("*/", startBlock + 2)
      if (endBlock === -1) {
        line = line.slice(0, startBlock)
        inBlockComment = true
      } else {
        line = line.slice(0, startBlock) + line.slice(endBlock + 2)
      }
    }

    const code = stripLineComment(line)
    if (!code.trim()) continue

    for (const match of code.matchAll(RAW_TAILWIND_REGEX)) {
      violations.push({
        file: relPath,
        line: i + 1,
        kind: "raw-tailwind-palette",
        token: match[0],
      })
    }

    for (const match of code.matchAll(INLINE_HEX_REGEX)) {
      const hex = match[0].slice(1)
      violations.push({
        file: relPath,
        line: i + 1,
        kind: "inline-hex-color",
        token: hex,
      })
    }
  }
}

if (violations.length > 0) {
  console.error(
    `\nDesign token lint failed: found ${violations.length} off-token color violation(s) outside src/index.css:\n`
  )
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}  [${v.kind}]  ${v.token}`)
  }
  console.error(
    "\nUse semantic theme tokens from src/index.css (e.g. bg-brand, text-owed, bg-cat-food) instead of raw palette classes or inline hex literals.\n"
  )
  process.exit(1)
}

console.log("Design token lint passed: 0 raw Tailwind palette classes and 0 inline hex literals outside src/index.css.")
