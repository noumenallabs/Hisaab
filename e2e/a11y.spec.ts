import { test, expect, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"

async function assertAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze()
  const serious = results.violations.filter(v => v.impact === "serious" || v.impact === "critical")
  expect(serious, serious.map(v => `${v.id}: ${v.nodes.map(n => n.html).join("\n")}`).join("\n\n")).toEqual([])
}

async function openSample(page: Page) {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("LISBON24")
  await page.getByRole("button", { name: "Open sample trip" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip$/)
  await expect(page.getByText("Lisbon Long Weekend").first()).toBeVisible()
}

test("sign-in page is reachable and accessible", async ({ page }) => {
  await page.goto("/sign-in")
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  await assertAccessible(page)
})

test("signed-in sample overview is accessible", async ({ page }) => {
  await openSample(page)
  await assertAccessible(page)
})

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

test("dark mode overview and balances pass WCAG AA contrast and sync theme-color", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await openSample(page)
  const darkMeta = await page.locator('meta[name="theme-color"]').getAttribute("content")
  expect(darkMeta).toBe("#000000")
  await expect(page.locator("html")).toHaveClass(/dark/)
  await assertAccessible(page)

  // Navigate to Balances and verify dark mode contrast
  await page.getByRole("navigation", { name: "Trip sections" }).getByRole("link", { name: "Balances" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)
  await assertAccessible(page)

  // Switch OS preference back to light mode and verify theme-color updates to #f2f2f7
  await page.emulateMedia({ colorScheme: "light" })
  await expect(page.locator("html")).toHaveClass(/light/)
  const lightMeta = await page.locator('meta[name="theme-color"]').getAttribute("content")
  expect(lightMeta).toBe("#f2f2f7")
  await assertAccessible(page)
})
