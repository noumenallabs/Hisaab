import { formatMinor } from "@/lib/currency"
import { CATEGORY_IDS, resolveCategoryColor, type Category } from "@/lib/categories"

export type SummaryTransfer = {
  fromName: string
  toName: string
  amountMinor: number
}

export type SummaryCategory = {
  category?: Category | string
  label: string
  emoji: string
  totalMinor: number
  percentage: number
}

export type SummaryCardOptions = {
  tripName: string
  currency: string
  totalMinor: number
  expenseCount: number
  memberCount: number
  transfers: SummaryTransfer[]
  categories?: SummaryCategory[]
  destination?: string
  dates?: string
}

const CANVAS_TOKENS = {
  bgStart: "oklch(0.14 0.02 260)",
  bgMid: "oklch(0.19 0.025 258)",
  bgEnd: "oklch(0.26 0.03 255)",
  glowStart: "oklch(0.62 0.18 255 / 0.18)",
  glowEnd: "oklch(0.62 0.18 255 / 0)",
  borderOuter: "oklch(1 0 0 / 0.12)",
  pillFill: "oklch(0.62 0.18 255 / 0.20)",
  pillStroke: "oklch(0.72 0.14 252 / 0.40)",
  pillText: "oklch(0.82 0.10 250)",
  textPrimary: "oklch(1 0 0)",
  textSecondary: "oklch(0.92 0.01 255)",
  textMuted: "oklch(0.70 0.025 255)",
  textFaint: "oklch(0.56 0.03 257)",
  cardFill: "oklch(0.26 0.03 255 / 0.70)",
  cardFillSoft: "oklch(0.26 0.03 255 / 0.45)",
  cardFillTransfer: "oklch(0.26 0.03 255 / 0.60)",
  cardStroke: "oklch(1 0 0 / 0.08)",
  cardStrokeSoft: "oklch(1 0 0 / 0.05)",
  cardStrokeTransfer: "oklch(1 0 0 / 0.06)",
  metricSpend: "oklch(0.76 0.14 233)",
  metricCount: "oklch(0.74 0.16 293)",
  metricMembers: "oklch(0.76 0.15 155)",
  settledFill: "oklch(0.68 0.16 155 / 0.15)",
  settledStroke: "oklch(0.76 0.15 155 / 0.30)",
  settledText: "oklch(0.85 0.13 155)",
  payerOwe: "oklch(0.72 0.18 24)",
  payeeOwed: "oklch(0.76 0.15 155)",
} as const

function categoryColorFor(cat: SummaryCategory, idx: number): string {
  const id = cat.category ?? CATEGORY_IDS[idx % CATEGORY_IDS.length]
  return resolveCategoryColor(id)
}

export function prepareSummaryCardData(opts: SummaryCardOptions) {
  const { tripName, currency, totalMinor, expenseCount, memberCount, transfers, categories = [] } = opts
  const formattedTotal = formatMinor(totalMinor, currency)
  const isSettled = transfers.length === 0

  return {
    tripTitle: tripName,
    currency,
    formattedTotal,
    expenseCountLabel: `${expenseCount} ${expenseCount === 1 ? "transaction" : "transactions"}`,
    memberCountLabel: `${memberCount} ${memberCount === 1 ? "traveler" : "travelers"}`,
    isSettled,
    transfers,
    categories: categories.filter((c) => c.totalMinor > 0),
  }
}

export function renderSummaryCardCanvas(opts: SummaryCardOptions): HTMLCanvasElement {
  const data = prepareSummaryCardData(opts)
  const width = 1000

  // Calculate height dynamically
  const baseHeight = 620
  const categoryHeight = data.categories.length > 0 ? 180 + Math.ceil(data.categories.length / 2) * 55 : 0
  const transferItemHeight = 65
  const transfersCount = Math.max(1, data.transfers.length)
  const transferHeight = 120 + transfersCount * transferItemHeight
  const height = baseHeight + categoryHeight + transferHeight

  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return canvas

  // 1. Background Gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height)
  bgGrad.addColorStop(0, CANVAS_TOKENS.bgStart)
  bgGrad.addColorStop(0.5, CANVAS_TOKENS.bgMid)
  bgGrad.addColorStop(1, CANVAS_TOKENS.bgEnd)
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, width, height)

  // Subtle decorative ambient glow
  const glowGrad = ctx.createRadialGradient(width - 150, 150, 10, width - 150, 150, 400)
  glowGrad.addColorStop(0, CANVAS_TOKENS.glowStart)
  glowGrad.addColorStop(1, CANVAS_TOKENS.glowEnd)
  ctx.fillStyle = glowGrad
  ctx.fillRect(0, 0, width, height)

  // Outer border with rounded corners
  ctx.strokeStyle = CANVAS_TOKENS.borderOuter
  ctx.lineWidth = 4
  roundRect(ctx, 20, 20, width - 40, height - 40, 24)
  ctx.stroke()

  let y = 80

  // 2. Brand Tag / Header Pill
  ctx.fillStyle = CANVAS_TOKENS.pillFill
  roundRect(ctx, 60, y, 220, 36, 18)
  ctx.fill()
  ctx.strokeStyle = CANVAS_TOKENS.pillStroke
  ctx.lineWidth = 1.5
  roundRect(ctx, 60, y, 220, 36, 18)
  ctx.stroke()

  ctx.fillStyle = CANVAS_TOKENS.pillText
  ctx.font = "bold 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  ctx.fillText("✨ HISSAAB STATEMENT", 80, y + 23)

  y += 75

  // 3. Trip Title
  ctx.fillStyle = CANVAS_TOKENS.textPrimary
  ctx.font = "bold 38px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  const title = data.tripTitle.length > 35 ? data.tripTitle.slice(0, 33) + "…" : data.tripTitle
  ctx.fillText(title, 60, y)

  y += 32

  // Destination / Dates Subtitle
  const subParts = []
  if (opts.destination) subParts.push(`📍 ${opts.destination}`)
  if (opts.dates) subParts.push(`🗓️ ${opts.dates}`)
  if (subParts.length > 0) {
    ctx.fillStyle = CANVAS_TOKENS.textMuted
    ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    ctx.fillText(subParts.join("  ·  "), 60, y)
    y += 40
  } else {
    y += 20
  }

  // 4. Metric Stat Cards Row (3 Cards)
  const cardWidth = (width - 120 - 32) / 3
  const cardHeight = 115
  const metrics = [
    { label: "TOTAL SPENDING", val: data.formattedTotal, sub: `In ${data.currency}`, color: CANVAS_TOKENS.metricSpend },
    { label: "TRANSACTIONS", val: String(opts.expenseCount), sub: "Recorded entries", color: CANVAS_TOKENS.metricCount },
    { label: "TRAVELERS", val: String(opts.memberCount), sub: "Trip participants", color: CANVAS_TOKENS.metricMembers },
  ]

  metrics.forEach((m, idx) => {
    const cardX = 60 + idx * (cardWidth + 16)
    ctx.fillStyle = CANVAS_TOKENS.cardFill
    roundRect(ctx, cardX, y, cardWidth, cardHeight, 16)
    ctx.fill()
    ctx.strokeStyle = CANVAS_TOKENS.cardStroke
    ctx.lineWidth = 1.5
    roundRect(ctx, cardX, y, cardWidth, cardHeight, 16)
    ctx.stroke()

    ctx.fillStyle = CANVAS_TOKENS.textMuted
    ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    ctx.fillText(m.label, cardX + 20, y + 32)

    ctx.fillStyle = m.color
    ctx.font = "bold 26px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    ctx.fillText(m.val, cardX + 20, y + 70)

    ctx.fillStyle = CANVAS_TOKENS.textFaint
    ctx.font = "500 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    ctx.fillText(m.sub, cardX + 20, y + 95)
  })

  y += cardHeight + 45

  // 5. Category Breakdown Section
  if (data.categories.length > 0) {
    ctx.fillStyle = CANVAS_TOKENS.textSecondary
    ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    ctx.fillText("📊 SPENDING BY CATEGORY", 60, y)
    y += 20

    // Multi-color distribution bar
    const barWidth = width - 120
    const barHeight = 14
    let currentX = 60

    ctx.save()
    roundRect(ctx, 60, y, barWidth, barHeight, 7)
    ctx.clip()

    data.categories.forEach((cat, idx) => {
      const segWidth = Math.max(4, (cat.percentage / 100) * barWidth)
      ctx.fillStyle = categoryColorFor(cat, idx)
      ctx.fillRect(currentX, y, segWidth, barHeight)
      currentX += segWidth
    })
    ctx.restore()

    y += 35

    // Category Grid Pills (2 columns)
    const catColWidth = (width - 120 - 16) / 2
    data.categories.forEach((cat, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const px = 60 + col * (catColWidth + 16)
      const py = y + row * 52

      ctx.fillStyle = CANVAS_TOKENS.cardFillSoft
      roundRect(ctx, px, py, catColWidth, 42, 10)
      ctx.fill()
      ctx.strokeStyle = CANVAS_TOKENS.cardStrokeSoft
      ctx.lineWidth = 1
      roundRect(ctx, px, py, catColWidth, 42, 10)
      ctx.stroke()

      // Color indicator dot
      ctx.fillStyle = categoryColorFor(cat, idx)
      ctx.beginPath()
      ctx.arc(px + 18, py + 21, 5, 0, Math.PI * 2)
      ctx.fill()

      // Category Name
      ctx.fillStyle = CANVAS_TOKENS.textSecondary
      ctx.font = "600 14px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      ctx.fillText(`${cat.emoji} ${cat.label}`, px + 32, py + 26)

      // Amount & Percentage
      const amtStr = `${formatMinor(cat.totalMinor, opts.currency)} (${cat.percentage.toFixed(0)}%)`
      ctx.fillStyle = CANVAS_TOKENS.textMuted
      ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      const amtMetrics = ctx.measureText(amtStr)
      ctx.fillText(amtStr, px + catColWidth - amtMetrics.width - 16, py + 26)
    })

    y += Math.ceil(data.categories.length / 2) * 52 + 35
  }

  // 6. Settlement Transfers Section
  ctx.fillStyle = CANVAS_TOKENS.textSecondary
  ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  ctx.fillText("💰 SETTLEMENT PLAN (MINIMUM TRANSFERS)", 60, y)
  y += 22

  if (data.isSettled) {
    ctx.fillStyle = CANVAS_TOKENS.settledFill
    roundRect(ctx, 60, y, width - 120, 80, 16)
    ctx.fill()
    ctx.strokeStyle = CANVAS_TOKENS.settledStroke
    ctx.lineWidth = 1.5
    roundRect(ctx, 60, y, width - 120, 80, 16)
    ctx.stroke()

    ctx.fillStyle = CANVAS_TOKENS.settledText
    ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    ctx.fillText("🎉 All Balances Settled Up!", 90, y + 48)
    y += 105
  } else {
    data.transfers.forEach((t) => {
      ctx.fillStyle = CANVAS_TOKENS.cardFillTransfer
      roundRect(ctx, 60, y, width - 120, 54, 12)
      ctx.fill()
      ctx.strokeStyle = CANVAS_TOKENS.cardStrokeTransfer
      ctx.lineWidth = 1
      roundRect(ctx, 60, y, width - 120, 54, 12)
      ctx.stroke()

      // Payer -> Payee
      ctx.fillStyle = CANVAS_TOKENS.payerOwe
      ctx.font = "bold 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      ctx.fillText(t.fromName, 80, y + 33)

      const fromW = ctx.measureText(t.fromName).width
      ctx.fillStyle = CANVAS_TOKENS.textMuted
      ctx.font = "500 14px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      ctx.fillText(" pays ", 80 + fromW, y + 33)

      const paysW = ctx.measureText(" pays ").width
      ctx.fillStyle = CANVAS_TOKENS.payeeOwed
      ctx.font = "bold 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      ctx.fillText(t.toName, 80 + fromW + paysW, y + 33)

      // Amount
      const amtStr = formatMinor(t.amountMinor, opts.currency)
      ctx.fillStyle = CANVAS_TOKENS.textPrimary
      ctx.font = "bold 17px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      const amtMetrics = ctx.measureText(amtStr)
      ctx.fillText(amtStr, width - 60 - amtMetrics.width - 24, y + 33)

      y += transferItemHeight
    })
    y += 20
  }

  // 7. Footer
  ctx.strokeStyle = CANVAS_TOKENS.cardStroke
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(60, height - 70)
  ctx.lineTo(width - 60, height - 70)
  ctx.stroke()

  ctx.fillStyle = CANVAS_TOKENS.textFaint
  ctx.font = "500 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  ctx.fillText("Generated with Hissaab · Fair splits & easy settlements", 60, height - 42)

  ctx.fillStyle = CANVAS_TOKENS.textMuted
  ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  const urlStr = "hissaab.app"
  const urlMetrics = ctx.measureText(urlStr)
  ctx.fillText(urlStr, width - 60 - urlMetrics.width, height - 42)

  return canvas
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

export function generateSummaryImageDataUrl(opts: SummaryCardOptions): string {
  const canvas = renderSummaryCardCanvas(opts)
  return canvas.toDataURL("image/png")
}

export async function generateSummaryImageBlob(opts: SummaryCardOptions): Promise<Blob | null> {
  const canvas = renderSummaryCardCanvas(opts)
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png")
  })
}

export function downloadSummaryImage(opts: SummaryCardOptions) {
  const dataUrl = generateSummaryImageDataUrl(opts)
  const a = document.createElement("a")
  const slug = opts.tripName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
  a.href = dataUrl
  a.download = `hissaab-${slug}-summary.png`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

export async function shareSummaryImageCard(
  opts: SummaryCardOptions,
  tripUrl: string
): Promise<"shared_image" | "downloaded_image" | "copied_text"> {
  const blob = await generateSummaryImageBlob(opts)

  if (blob && typeof navigator !== "undefined" && navigator.share && navigator.canShare) {
    const slug = opts.tripName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
    const file = new File([blob], `hissaab-${slug}-summary.png`, { type: "image/png" })

    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `${opts.tripName} — Settlement Summary`,
          text: `Trip summary for ${opts.tripName} on Hissaab: ${tripUrl}`,
          files: [file],
        })
        return "shared_image"
      } catch (err: any) {
        if (err.name === "AbortError") return "shared_image"
      }
    }
  }

  // Fallback on desktop: Download image
  downloadSummaryImage(opts)
  return "downloaded_image"
}
