import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, it, expect } from "vitest"

type RGB = [number, number, number]
type RGBA = [number, number, number, number]

const cssPath = resolve(__dirname, "../../src/index.css")
const css = readFileSync(cssPath, "utf8")

function parseVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {}
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(block)) !== null) {
    vars[match[1]] = match[2].trim()
  }
  return vars
}

function extractBlock(source: string, headerPattern: RegExp): string {
  const match = headerPattern.exec(source)
  if (!match) {
    throw new Error(`Could not find CSS block matching ${headerPattern}`)
  }
  const openIdx = source.indexOf("{", match.index + match[0].length - 1)
  let depth = 0
  for (let i = openIdx; i < source.length; i++) {
    if (source[i] === "{") depth++
    else if (source[i] === "}") {
      depth--
      if (depth === 0) return source.slice(openIdx + 1, i)
    }
  }
  throw new Error(`Unclosed CSS block for ${headerPattern}`)
}

function parseColor(value: string): RGBA {
  const hex = value.trim().match(/^#([0-9a-f]{6})$/i)
  if (hex) {
    const n = parseInt(hex[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
  }
  const rgba = value
    .trim()
    .match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+)\s*)?\)$/i)
  if (rgba) {
    return [
      Number(rgba[1]),
      Number(rgba[2]),
      Number(rgba[3]),
      rgba[4] === undefined ? 1 : Number(rgba[4]),
    ]
  }
  throw new Error(`Unsupported color format: ${value}`)
}

function compositeOver(fg: RGBA, bg: RGB): RGB {
  const a = fg[3]
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ]
}

function toOpaqueRgb(value: string, backdrop?: RGB): RGB {
  const rgba = parseColor(value)
  if (rgba[3] === 1) return [rgba[0], rgba[1], rgba[2]]
  if (!backdrop) {
    throw new Error(`Alpha color ${value} requires a backdrop surface`)
  }
  return compositeOver(rgba, backdrop)
}

function relativeLuminance([r, g, b]: RGB): number {
  const linearize = (channel: number) => {
    const s = channel / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

function contrastRatio(c1: RGB, c2: RGB): number {
  const l1 = relativeLuminance(c1)
  const l2 = relativeLuminance(c2)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

describe("WCAG 2.2 AA color token contrast (src/index.css)", () => {
  const lightVars = parseVars(extractBlock(css, /:root\s*\{/))
  const mediaDarkOuter = extractBlock(css, /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/)
  const mediaDarkVars = parseVars(extractBlock(mediaDarkOuter, /:root:not\(\.light\)\s*\{/))
  const classDarkVars = parseVars(extractBlock(css, /\.dark\s*\{/))
  const themeVars = parseVars(extractBlock(css, /@theme\s*\{/))

  it("keeps @media (prefers-color-scheme: dark) and .dark token blocks identical", () => {
    expect(mediaDarkVars).toEqual(classDarkVars)
  })

  it("exposes --color-on-accent in Tailwind @theme", () => {
    expect(themeVars["--color-on-accent"]).toBe("var(--on-accent)")
  })

  it("satisfies WCAG 2.2 SC 1.4.3 (>= 4.5:1) for all light theme text pairs", () => {
    const surface = toOpaqueRgb(lightVars["--surface"])
    const canvas = toOpaqueRgb(lightVars["--canvas"])
    const inset = toOpaqueRgb(lightVars["--surface-inset"])
    const brandSoft = toOpaqueRgb(lightVars["--brand-soft"], surface)
    const owedSoft = toOpaqueRgb(lightVars["--owed-soft"], surface)
    const oweSoft = toOpaqueRgb(lightVars["--owe-soft"], surface)

    const pairs: Array<[string, RGB, RGB]> = [
      ["--ink on --surface", toOpaqueRgb(lightVars["--ink"]), surface],
      ["--ink on --canvas", toOpaqueRgb(lightVars["--ink"]), canvas],
      ["--ink-soft on --surface", toOpaqueRgb(lightVars["--ink-soft"]), surface],
      ["--ink-soft on --canvas", toOpaqueRgb(lightVars["--ink-soft"]), canvas],
      ["--ink-soft on --surface-inset", toOpaqueRgb(lightVars["--ink-soft"]), inset],
      ["--ink-faint on --surface", toOpaqueRgb(lightVars["--ink-faint"]), surface],
      ["--ink-faint on --canvas", toOpaqueRgb(lightVars["--ink-faint"]), canvas],
      ["--brand on --surface", toOpaqueRgb(lightVars["--brand"]), surface],
      ["--brand on --canvas", toOpaqueRgb(lightVars["--brand"]), canvas],
      ["--brand on --brand-soft", toOpaqueRgb(lightVars["--brand"]), brandSoft],
      ["--owed on --surface", toOpaqueRgb(lightVars["--owed"]), surface],
      ["--owed on --canvas", toOpaqueRgb(lightVars["--owed"]), canvas],
      ["--owed on --owed-soft", toOpaqueRgb(lightVars["--owed"]), owedSoft],
      ["--owe on --surface", toOpaqueRgb(lightVars["--owe"]), surface],
      ["--owe on --canvas", toOpaqueRgb(lightVars["--owe"]), canvas],
      ["--owe on --owe-soft", toOpaqueRgb(lightVars["--owe"]), oweSoft],
      ["--on-accent on --brand", toOpaqueRgb(lightVars["--on-accent"]), toOpaqueRgb(lightVars["--brand"])],
      ["--on-accent on --owe", toOpaqueRgb(lightVars["--on-accent"]), toOpaqueRgb(lightVars["--owe"])],
    ]

    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg)
      expect(ratio, `Light ${label} contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("satisfies WCAG 2.2 SC 1.4.3 (>= 4.5:1) for all dark theme text pairs", () => {
    const surface = toOpaqueRgb(classDarkVars["--surface"])
    const canvas = toOpaqueRgb(classDarkVars["--canvas"])
    const inset = toOpaqueRgb(classDarkVars["--surface-inset"])
    const brandSoft = toOpaqueRgb(classDarkVars["--brand-soft"], surface)
    const owedSoft = toOpaqueRgb(classDarkVars["--owed-soft"], surface)
    const oweSoft = toOpaqueRgb(classDarkVars["--owe-soft"], surface)

    const pairs: Array<[string, RGB, RGB]> = [
      ["--ink on --surface", toOpaqueRgb(classDarkVars["--ink"]), surface],
      ["--ink on --canvas", toOpaqueRgb(classDarkVars["--ink"]), canvas],
      ["--ink-soft on --surface", toOpaqueRgb(classDarkVars["--ink-soft"]), surface],
      ["--ink-soft on --canvas", toOpaqueRgb(classDarkVars["--ink-soft"]), canvas],
      ["--ink-soft on --surface-inset", toOpaqueRgb(classDarkVars["--ink-soft"]), inset],
      ["--ink-faint on --surface", toOpaqueRgb(classDarkVars["--ink-faint"]), surface],
      ["--ink-faint on --canvas", toOpaqueRgb(classDarkVars["--ink-faint"]), canvas],
      ["--brand on --surface", toOpaqueRgb(classDarkVars["--brand"]), surface],
      ["--brand on --canvas", toOpaqueRgb(classDarkVars["--brand"]), canvas],
      ["--brand on --brand-soft", toOpaqueRgb(classDarkVars["--brand"]), brandSoft],
      ["--owed on --surface", toOpaqueRgb(classDarkVars["--owed"]), surface],
      ["--owed on --canvas", toOpaqueRgb(classDarkVars["--owed"]), canvas],
      ["--owed on --owed-soft", toOpaqueRgb(classDarkVars["--owed"]), owedSoft],
      ["--owe on --surface", toOpaqueRgb(classDarkVars["--owe"]), surface],
      ["--owe on --canvas", toOpaqueRgb(classDarkVars["--owe"]), canvas],
      ["--owe on --owe-soft", toOpaqueRgb(classDarkVars["--owe"]), oweSoft],
      ["--on-accent on --brand", toOpaqueRgb(classDarkVars["--on-accent"]), toOpaqueRgb(classDarkVars["--brand"])],
      ["--on-accent on --owe", toOpaqueRgb(classDarkVars["--on-accent"]), toOpaqueRgb(classDarkVars["--owe"])],
    ]

    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg)
      expect(ratio, `Dark ${label} contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("satisfies WCAG 2.2 SC 1.4.11 (>= 3.0:1) for non-text accent tokens on adjacent surfaces", () => {
    for (const [themeName, vars] of [
      ["Light", lightVars],
      ["Dark", classDarkVars],
    ] as const) {
      const surfaces: Array<[string, RGB]> = [
        ["--surface", toOpaqueRgb(vars["--surface"])],
        ["--canvas", toOpaqueRgb(vars["--canvas"])],
        ["--surface-inset", toOpaqueRgb(vars["--surface-inset"])],
      ]
      for (const accent of ["--brand", "--owed", "--owe"] as const) {
        const accentRgb = toOpaqueRgb(vars[accent])
        for (const [surfaceName, surfaceRgb] of surfaces) {
          const ratio = contrastRatio(accentRgb, surfaceRgb)
          expect(
            ratio,
            `${themeName} ${accent} on ${surfaceName} non-text contrast ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(3.0)
        }
      }
    }
  })
})
