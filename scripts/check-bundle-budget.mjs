import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"

const MAX_GZIP_BYTES = 262_144 // 250 KiB

const distDir = path.resolve(
  process.argv[2] ?? path.resolve(import.meta.dirname, "..", "dist"),
)
const indexHtmlPath = path.join(distDir, "index.html")

if (!fs.existsSync(indexHtmlPath)) {
  console.error(`Error: ${indexHtmlPath} not found. Run "pnpm build" first.`)
  process.exit(1)
}

const html = fs.readFileSync(indexHtmlPath, "utf8")

/**
 * Parse HTML attributes from a single opening tag string.
 * @param {string} tag
 * @returns {Record<string, string>}
 */
function parseAttributes(tag) {
  const attrs = {}
  const attrRegex = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let match
  // Skip the tag name itself
  const firstSpace = tag.search(/\s/)
  if (firstSpace === -1) return attrs
  const attrSection = tag.slice(firstSpace)
  while ((match = attrRegex.exec(attrSection)) !== null) {
    const name = match[1].toLowerCase()
    const value = match[2] ?? match[3] ?? match[4] ?? ""
    attrs[name] = value
  }
  return attrs
}

/**
 * Extract initial JS asset paths referenced by <script type="module" src="...">
 * and <link rel="modulepreload" href="..."> in dist/index.html.
 * @param {string} content
 * @returns {string[]}
 */
function extractInitialJsAssets(content) {
  const assets = new Set()

  const scriptTags = content.match(/<script\b[^>]*>/gi) ?? []
  for (const tag of scriptTags) {
    const attrs = parseAttributes(tag)
    if (attrs.type?.toLowerCase() === "module" && attrs.src) {
      assets.add(attrs.src)
    }
  }

  const linkTags = content.match(/<link\b[^>]*>/gi) ?? []
  for (const tag of linkTags) {
    const attrs = parseAttributes(tag)
    const relTokens = (attrs.rel ?? "").toLowerCase().split(/\s+/).filter(Boolean)
    if (relTokens.includes("modulepreload") && attrs.href) {
      assets.add(attrs.href)
    }
  }

  return [...assets]
}

const rawAssets = extractInitialJsAssets(html)
const localAssets = rawAssets.filter(
  (asset) => !/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(asset),
)

if (localAssets.length === 0) {
  console.error(
    `Error: no initial module scripts or modulepreload links found in ${indexHtmlPath}.`,
  )
  process.exit(1)
}

let totalGzipBytes = 0
const breakdown = []

for (const asset of localAssets) {
  const cleanAsset = asset.split(/[?#]/)[0].replace(/^\/+/, "")
  const filePath = path.resolve(distDir, cleanAsset)
  if (!filePath.startsWith(distDir + path.sep) && filePath !== distDir) {
    console.error(`Error: asset path escapes dist directory: ${asset}`)
    process.exit(1)
  }
  if (!fs.existsSync(filePath)) {
    console.error(`Error: referenced initial JS asset not found: ${filePath}`)
    process.exit(1)
  }
  const content = fs.readFileSync(filePath)
  const gzipBytes = zlib.gzipSync(content).length
  totalGzipBytes += gzipBytes
  breakdown.push({ asset: cleanAsset, rawBytes: content.length, gzipBytes })
}

for (const item of breakdown) {
  console.log(
    `  ${item.asset}: ${item.gzipBytes} bytes gzip (${item.rawBytes} bytes raw)`,
  )
}
console.log(
  `Initial JS gzip total: ${totalGzipBytes} / ${MAX_GZIP_BYTES} bytes`,
)

if (totalGzipBytes > MAX_GZIP_BYTES) {
  console.error(
    `Error: initial JS gzip size (${totalGzipBytes} bytes) exceeds budget of ${MAX_GZIP_BYTES} bytes (250 KiB).`,
  )
  process.exit(1)
}
