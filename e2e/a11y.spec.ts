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

test("ShareSummaryModal traps keyboard focus inside native dialog and restores focus on Escape", async ({ page }) => {
  await openSample(page)
  await page.getByRole("navigation", { name: "Trip sections" }).getByRole("link", { name: "Balances" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)

  const trigger = page.getByRole("button", { name: /share trip settlement summary/i })
  await trigger.focus()
  await expect(trigger).toBeFocused()
  await trigger.click()

  const dialog = page.getByRole("dialog", { name: "Share Trip Summary" })
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((el) => el.tagName)).toBe("DIALOG")
  expect(await page.locator("#root").evaluate((el) => el.hasAttribute("inert"))).toBe(true)

  // Initial focus is inside the dialog
  const activeInsideOnOpen = await dialog.evaluate((el) => el.contains(document.activeElement))
  expect(activeInsideOnOpen).toBe(true)

  // Tab forward multiple times — focus must never escape the dialog
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab")
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement))
    expect(inside).toBe(true)
  }

  // Shift+Tab backward — focus must never escape the dialog
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Shift+Tab")
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement))
    expect(inside).toBe(true)
  }

  // Zero serious/critical dialog ARIA/keyboard/structure axe violations
  const axeResults = await new AxeBuilder({ page })
    .include("dialog")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .disableRules(["color-contrast"])
    .analyze()
  const serious = axeResults.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
  expect(serious, serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join("\n")}`).join("\n\n")).toEqual([])

  // Escape closes the dialog, clears inert, and restores focus to trigger
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  expect(await page.locator("#root").evaluate((el) => el.hasAttribute("inert"))).toBe(false)
  await expect(trigger).toBeFocused()
})

test("PairwiseBreakdownDialog traps keyboard focus inside native dialog and restores focus on Escape", async ({ page }) => {
  await openSample(page)
  await page.getByRole("navigation", { name: "Trip sections" }).getByRole("link", { name: "Balances" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)

  const trigger = page.getByRole("button", { name: /why this amount\?/i }).first()
  await trigger.focus()
  await expect(trigger).toBeFocused()
  await trigger.click()

  const dialog = page.getByRole("dialog", { name: "Pairwise Expense Ledger" })
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((el) => el.tagName)).toBe("DIALOG")
  expect(await page.locator("#root").evaluate((el) => el.hasAttribute("inert"))).toBe(true)

  // Initial focus is inside the dialog
  const activeInsideOnOpen = await dialog.evaluate((el) => el.contains(document.activeElement))
  expect(activeInsideOnOpen).toBe(true)

  // Tab forward and backward strictly inside the dialog
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab")
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Shift+Tab")
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }

  // Zero serious/critical dialog ARIA/keyboard/structure axe violations
  const axeResults = await new AxeBuilder({ page })
    .include("dialog")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .disableRules(["color-contrast"])
    .analyze()
  const serious = axeResults.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
  expect(serious, serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join("\n")}`).join("\n\n")).toEqual([])

  // Escape closes the dialog and restores focus to trigger
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  expect(await page.locator("#root").evaluate((el) => el.hasAttribute("inert"))).toBe(false)
  await expect(trigger).toBeFocused()
})
