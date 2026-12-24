import { test, expect, type Page } from "@playwright/test"

test.use({ video: "off" })

const DESIGN_LAB_ENABLED = process.env.VITE_ENABLE_DESIGN_LAB === "true"

async function setThemeMode(page: Page, theme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
  await page.addInitScript((mode) => {
    window.localStorage.setItem("hissaab-theme", mode)
  }, theme)
}

test.describe("Visual regression gate (light & OLED dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`sign-in surface matches baseline (${theme})`, async ({ page }) => {
      await setThemeMode(page, theme)
      await page.goto("/sign-in", { waitUntil: "networkidle" })
      await page.evaluate(() => document.fonts.ready)

      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
      await expect(page).toHaveScreenshot(`sign-in-${theme}.png`, {
        fullPage: true,
        animations: "disabled",
        maxDiffPixelRatio: 0.02,
      })
    })
  }

  test("design-lab route is 404 in production builds and renders visual baselines when enabled", async ({ page }) => {
    if (!DESIGN_LAB_ENABLED) {
      await page.goto("/design-lab", { waitUntil: "networkidle" })
      await expect(page.getByRole("heading", { name: /404/i })).toBeVisible()
      return
    }

    const consoleErrors: string[] = []
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text())
    })
    page.on("pageerror", (err) => consoleErrors.push(err.message))

    for (const theme of ["light", "dark"] as const) {
      await setThemeMode(page, theme)
      await page.goto("/design-lab", { waitUntil: "networkidle" })
      await page.evaluate(() => document.fonts.ready)

      await expect(page.getByRole("heading", { name: /Light & OLED Dark Token Matrices/i })).toBeVisible()
      await expect(page.getByText("₹1,48,250.00")).toBeVisible()
      await expect(page.getByText("$1,840.50")).toBeVisible()
      await expect(page.getByText("￥125,400").or(page.getByText("¥125,400"))).toBeVisible()

      await expect(page).toHaveScreenshot(`design-lab-${theme}.png`, {
        fullPage: true,
        animations: "disabled",
        maxDiffPixelRatio: 0.02,
      })
    }

    expect(consoleErrors, "console errors on /design-lab").toEqual([])
  })
})
