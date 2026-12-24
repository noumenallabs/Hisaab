import { describe, it, expect, vi } from "vitest"
import {
  prepareSummaryCardData,
  renderSummaryCardCanvas,
  SUMMARY_MONO_FONT_STACK,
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

  it("draws currency figures on summary canvas using the monospace font stack", () => {
    const drawnCalls: { text: string; font: string }[] = []
    const fakeGrad = { addColorStop: vi.fn() }
    const fakeCtx: Record<string, any> = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      createLinearGradient: vi.fn(() => fakeGrad),
      createRadialGradient: vi.fn(() => fakeGrad),
      fillRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arcTo: vi.fn(),
      arc: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      clip: vi.fn(),
      measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
      fillText: vi.fn(function (this: any, text: string) {
        drawnCalls.push({ text, font: this.font })
      }),
    }

    const origCreateElement = document.createElement.bind(document)
    const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreateElement(tag)
      if (tag === "canvas") {
        ;(el as any).getContext = vi.fn(() => fakeCtx)
      }
      return el
    })

    try {
      renderSummaryCardCanvas(sampleOpts)
    } finally {
      spy.mockRestore()
    }

    const currencyDraws = drawnCalls.filter((c) => c.text.includes("₹"))
    expect(currencyDraws.length).toBeGreaterThanOrEqual(6)
    for (const draw of currencyDraws) {
      expect(draw.font).toContain(SUMMARY_MONO_FONT_STACK)
    }
  })
})
