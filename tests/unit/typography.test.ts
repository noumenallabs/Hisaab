import { describe, it, expect } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, resolve } from "node:path"

const ROOT_DIR = resolve(__dirname, "../..")
const SRC_DIR = join(ROOT_DIR, "src")

function collectSourceFiles(dir: string): string[] {
  const entries = readdirSync(dir)
  const files: string[] = []
  for (const entry of entries) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      files.push(...collectSourceFiles(fullPath))
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      files.push(fullPath)
    }
  }
  return files
}

describe("Typography scale and webfont guardrails", () => {
  it("forbids arbitrary pixel font-size utilities (text-[*px]) anywhere in src/", () => {
    const files = collectSourceFiles(SRC_DIR)
    const violations: string[] = []
    const pxTextRegex = /\btext-\[\d+(?:\.\d+)?px\]/g

    for (const file of files) {
      const content = readFileSync(file, "utf8")
      const lines = content.split("\n")
      lines.forEach((line, idx) => {
        const matches = line.match(pxTextRegex)
        if (matches) {
          violations.push(`${relative(ROOT_DIR, file)}:${idx + 1} -> ${matches.join(", ")}`)
        }
      })
    }

    expect(
      violations,
      `Found forbidden fixed-pixel font-size utilities in src/:\n${violations.join("\n")}`
    ).toEqual([])
  })

  it("promotes Plus Jakarta Sans and JetBrains Mono first in src/index.css without MFont", () => {
    const css = readFileSync(join(SRC_DIR, "index.css"), "utf8")

    expect(css).not.toContain("MFont")
    expect(css).toMatch(/--font-sans:\s*"Plus Jakarta Sans",/)
    expect(css).toMatch(/--font-mono:\s*"JetBrains Mono",/)
  })

  it("defines semantic rem typography scale tokens with a 0.75rem minimum floor", () => {
    const css = readFileSync(join(SRC_DIR, "index.css"), "utf8")
    const requiredTokens = ["--text-micro", "--text-badge", "--text-label", "--text-caption"]

    for (const token of requiredTokens) {
      const match = css.match(new RegExp(`${token}:\\s*([0-9.]+)rem;`))
      expect(match, `Expected ${token} to be defined in rem in src/index.css`).not.toBeNull()
      expect(Number(match![1])).toBeGreaterThanOrEqual(0.75)
    }
  })

  it("preserves display=swap on the Google Fonts stylesheet in index.html", () => {
    const html = readFileSync(join(ROOT_DIR, "index.html"), "utf8")

    expect(html).toContain("fonts.googleapis.com/css2")
    expect(html).toContain("Plus+Jakarta+Sans")
    expect(html).toContain("JetBrains+Mono")
    expect(html).toContain("display=swap")
  })
})
