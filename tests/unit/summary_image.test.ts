import { describe, it, expect, vi, afterEach } from "vitest"
import {
  prepareSummaryCardData,
  renderSummaryCardCanvas,
  generateSummaryImageDataUrl,
  generateSummaryImageBlob,
  type SummaryCardOptions,
} from "@/features/balances/generateSummaryCanvas"

describe("prepareSummaryCardData", () => {
  const sampleOpts: SummaryCardOptions = {
    tripName: "Manali Roadtrip",
    currency: "INR",
    totalMinor: 4500000, // ₹45,000
    expenseCount: 18,
    memberCount: 5,
    transfers: [
      { fromName: "Rahul", toName: "Viru", amountMinor: 450000 },
      { fromName: "Akhil", toName: "Viru", amountMinor: 320000 },
    ],
    categories: [
      { label: "Stay & Lodging", emoji: "🏨", totalMinor: 2500000, percentage: 55.6 },
      { label: "Food & Dining", emoji: "🍕", totalMinor: 1500000, percentage: 33.3 },
      { label: "Transport & Fuel", emoji: "🚕", totalMinor: 500000, percentage: 11.1 },
    ],
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("formats title, formatted metrics, and category summaries", () => {
    const data = prepareSummaryCardData(sampleOpts)

    expect(data.tripTitle).toBe("Manali Roadtrip")
    expect(data.formattedTotal).toContain("45,000")
    expect(data.expenseCountLabel).toBe("18 transactions")
    expect(data.memberCountLabel).toBe("5 travelers")
    expect(data.transfers.length).toBe(2)
    expect(data.categories.length).toBe(3)
  })

  it("handles trips with zero transfers as settled", () => {
    const settledOpts: SummaryCardOptions = {
      ...sampleOpts,
      transfers: [],
    }
    const data = prepareSummaryCardData(settledOpts)
    expect(data.isSettled).toBe(true)
    expect(data.transfers.length).toBe(0)
  })

  it("uses Plus Jakarta Sans for labels and JetBrains Mono for amounts on canvas", () => {
    const recordedFonts: Array<{ font: string; text: string }> = []
    const mockGrad = { addColorStop: vi.fn() }
    const mockCtx = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      createLinearGradient: vi.fn(() => mockGrad),
      createRadialGradient: vi.fn(() => mockGrad),
      fillRect: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arcTo: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      clip: vi.fn(),
      measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
      fillText: vi.fn(function (this: { font: string }, text: string) {
        recordedFonts.push({ font: this.font, text })
      }),
    }

    const origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      if (tagName === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => mockCtx,
          toDataURL: () => "data:image/png;base64,mock",
          toBlob: (cb: (blob: Blob | null) => void) => cb(new Blob(["mock"], { type: "image/png" })),
        } as unknown as HTMLCanvasElement
      }
      return origCreateElement(tagName)
    })

    renderSummaryCardCanvas({
      ...sampleOpts,
      destination: "Manali, India",
      dates: "Aug 10 - Aug 14",
    })

    expect(recordedFonts.length).toBeGreaterThanOrEqual(15)
    // Every draw call must start with Plus Jakarta Sans or JetBrains Mono (never raw -apple-system)
    for (const entry of recordedFonts) {
      expect(
        entry.font.includes('"Plus Jakarta Sans"') || entry.font.includes('"JetBrains Mono"'),
        `Unexpected canvas font "${entry.font}" for text "${entry.text}"`
      ).toBe(true)
    }

    // Labels use Plus Jakarta Sans
    const titleDraw = recordedFonts.find((e) => e.text === "Manali Roadtrip")
    expect(titleDraw?.font).toContain('"Plus Jakarta Sans"')

    // Monetary figures use JetBrains Mono
    const totalDraw = recordedFonts.find((e) => e.text.includes("45,000"))
    expect(totalDraw?.font).toContain('"JetBrains Mono"')
    const transferAmtDraw = recordedFonts.find((e) => e.text.includes("4,500"))
    expect(transferAmtDraw?.font).toContain('"JetBrains Mono"')
  })

  it("waits for document.fonts.ready before drawing image exports", async () => {
    let fontsResolved = false
    let drewBeforeFontsReady = false
    let resolveFonts!: () => void
    const readyPromise = new Promise<void>((resolve) => {
      resolveFonts = () => {
        fontsResolved = true
        resolve()
      }
    })

    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: readyPromise },
    })

    const origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      if (tagName === "canvas") {
        if (!fontsResolved) drewBeforeFontsReady = true
        return {
          width: 0,
          height: 0,
          getContext: () => null,
          toDataURL: () => "data:image/png;base64,ready",
          toBlob: (cb: (blob: Blob | null) => void) => cb(new Blob(["ready"], { type: "image/png" })),
        } as unknown as HTMLCanvasElement
      }
      return origCreateElement(tagName)
    })

    const dataUrlPromise = generateSummaryImageDataUrl(sampleOpts)
    const blobPromise = generateSummaryImageBlob(sampleOpts)

    // Allow microtasks to settle; canvas should not have been drawn yet
    await Promise.resolve()
    expect(drewBeforeFontsReady).toBe(false)

    resolveFonts()
    const [dataUrl, blob] = await Promise.all([dataUrlPromise, blobPromise])
    expect(drewBeforeFontsReady).toBe(false)
    expect(dataUrl).toBe("data:image/png;base64,ready")
    expect(blob).toBeInstanceOf(Blob)
  })
})
