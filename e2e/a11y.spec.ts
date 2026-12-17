import { test, expect, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"

async function assertAccessible(page: Page, include?: string) {
  const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
  if (include) builder.include(include)
  const results = await builder.analyze()
  const serious = results.violations.filter(v => v.impact === "serious" || v.impact === "critical")
  expect(serious, serious.map(v => `${v.id}: ${v.nodes.map(n => n.html).join("\n")}`).join("\n\n")).toEqual([])
}

async function applyTheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" })
  await page.addInitScript((m: string) => {
    try {
      window.localStorage.setItem("hissaab-theme", m)
    } catch {
      // Storage unavailable
    }
  }, mode)
}

async function setThemeLive(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" })
  await page.evaluate((m: string) => {
    window.localStorage.setItem("hissaab-theme", m)
    const root = document.documentElement
    if (m === "dark") {
      root.classList.add("dark")
      root.classList.remove("light")
    } else {
      root.classList.add("light")
      root.classList.remove("dark")
    }
  }, mode)
}

async function openSample(page: Page) {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("LISBON24")
  await page.getByRole("button", { name: "Open sample trip" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip$/)
  await expect(page.getByText("Lisbon Long Weekend").first()).toBeVisible()
}

test("sign-in page is reachable and accessible", async ({ page }) => {
  await applyTheme(page, "light")
  await page.goto("/sign-in")
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  await assertAccessible(page)
})

test("sign-in page is accessible in dark mode", async ({ page }) => {
  await applyTheme(page, "dark")
  await page.goto("/sign-in")
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await assertAccessible(page)
})

test("signed-in sample overview is accessible", async ({ page }) => {
  await applyTheme(page, "light")
  await openSample(page)
  await assertAccessible(page)
})

test("signed-in sample overview is accessible in dark mode", async ({ page }) => {
  await applyTheme(page, "dark")
  await openSample(page)
  await expect(page.locator("html")).toHaveClass(/dark/)
  await assertAccessible(page)
})

test("sample balances page and open modal dialogs are accessible in light and dark modes", async ({ page }) => {
  await applyTheme(page, "light")
  await openSample(page)

  const navigation = page.getByRole("navigation", { name: "Trip sections" })
  await navigation.getByRole("link", { name: "Balances" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)
  await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()

  for (const mode of ["light", "dark"] as const) {
    await setThemeLive(page, mode)
    await assertAccessible(page)

    // Open ShareSummaryModal
    await page.getByRole("button", { name: "Share trip settlement summary" }).click()
    const shareDialog = page.getByRole("dialog")
    await expect(shareDialog).toBeVisible()
    await assertAccessible(page)
    await page.keyboard.press("Escape")
    await expect(shareDialog).toHaveCount(0)

    // Open PairwiseBreakdownDialog
    const whyBtn = page.getByRole("button", { name: /Why this amount\?/i }).first()
    if (await whyBtn.isVisible()) {
      await whyBtn.click()
      const pairwiseDialog = page.getByRole("dialog")
      await expect(pairwiseDialog).toBeVisible()
      await assertAccessible(page)
      await page.keyboard.press("Escape")
      await expect(pairwiseDialog).toHaveCount(0)
    }
  }
})

for (const mode of ["light", "dark"] as const) {
  test(`design-lab dialogs (ConfirmDialog, SettlementDialog, InviteTravelerModal) are accessible in ${mode} mode`, async ({ page }) => {
    test.setTimeout(60_000)
    await applyTheme(page, mode)
    await page.goto("/design-lab")
    await expect(page.getByRole("heading", { name: /Design Lab|404/i })).toBeVisible()
    const labHeading = page.getByRole("heading", { name: /Design Lab/i })
    const isDevLab = await labHeading.isVisible()
    test.skip(!isDevLab, "/design-lab is excluded from production builds")

    const dialogTriggers = [
      "Open ConfirmDialog",
      "Open Danger ConfirmDialog",
      "Open SettlementDialog",
      "Open InviteTravelerModal",
    ]

    await assertAccessible(page)

    for (const label of dialogTriggers) {
      await page.getByRole("button", { name: label, exact: true }).click()
      const dialog = page.getByRole("dialog")
      await expect(dialog).toBeVisible()
      await assertAccessible(page, '[role="dialog"]')
      await page.keyboard.press("Escape")
      await expect(dialog).toHaveCount(0)
    }
  })
}

test("keyboard navigation reaches the trip navigation", async ({ page }) => {
  await openSample(page)
  const overview = page.getByRole("navigation", { name: "Trip sections" }).getByRole("link", { name: "Overview" })
  await overview.focus()
  await expect(overview).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(page.getByRole("navigation", { name: "Trip sections" }).getByRole("link", { name: "Expenses" })).toBeFocused()
})

test("sample overview reflows at 200% zoom with reduced motion", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CSS zoom is tested in Chromium")
  await page.setViewportSize({ width: 720, height: 900 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await openSample(page)
  await page.evaluate(() => { document.documentElement.style.zoom = "200%" })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
  expect(overflow).toBe(false)
  await assertAccessible(page)
})
