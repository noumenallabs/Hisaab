import { test, expect, type Page } from "@playwright/test"

async function stabilizePage(page: Page, theme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
  await page.addInitScript((mode: string) => {
    try {
      window.localStorage.setItem("hissaab-theme", mode)
    } catch {
      // Storage unavailable
    }
  }, theme)
}

async function waitForVisualStability(page: Page) {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
        caret-color: transparent !important;
      }
    `,
  })
  await page.evaluate(() => document.fonts.ready)
}

async function openSample(page: Page) {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("LISBON24")
  await page.getByRole("button", { name: "Open sample trip" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip$/)
  await expect(page.getByText("Lisbon Long Weekend").first()).toBeVisible()
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`visual snapshots (${theme})`, () => {
    test(`sign-in (${theme})`, async ({ page }) => {
      await stabilizePage(page, theme)
      await page.goto("/sign-in")
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
      await expect(page.locator("html")).toHaveClass(new RegExp(theme))
      await waitForVisualStability(page)
      await expect(page).toHaveScreenshot(`sign-in-${theme}.png`, { fullPage: true })
    })

    test(`demo trip overview (${theme})`, async ({ page }) => {
      await stabilizePage(page, theme)
      await openSample(page)
      await expect(page.locator("html")).toHaveClass(new RegExp(theme))
      await waitForVisualStability(page)
      await expect(page).toHaveScreenshot(`demo-overview-${theme}.png`, { fullPage: true })
    })

    test(`demo trip balances (${theme})`, async ({ page }) => {
      await stabilizePage(page, theme)
      await openSample(page)
      await page.getByRole("navigation", { name: "Trip sections" }).getByRole("link", { name: "Balances" }).click()
      await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)
      await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()
      await expect(page.locator("html")).toHaveClass(new RegExp(theme))
      await waitForVisualStability(page)
      await expect(page).toHaveScreenshot(`demo-balances-${theme}.png`, { fullPage: true })
    })
  })
}
