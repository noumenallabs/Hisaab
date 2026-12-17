import { test, expect, type Page, type Locator } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"

async function openSample(page: Page) {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("LISBON24")
  await page.getByRole("button", { name: "Open sample trip" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip$/)
  await expect(page.getByText("Lisbon Long Weekend").first()).toBeVisible()
}

async function assertPillAlignmentAndNoOverlap(tablist: Locator) {
  const pill = tablist.getByTestId("segmented-control-pill")
  await expect(pill).toBeVisible()

  // Wait for spring transition (200ms) to settle before measuring
  await tablist.page().waitForTimeout(260)

  const metrics = await tablist.evaluate((el) => {
    const pillEl = el.querySelector<HTMLElement>('[data-testid="segmented-control-pill"]')
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'))
    const activeTab = tabs.find((t) => t.getAttribute("aria-selected") === "true")
    if (!pillEl || !activeTab) return null

    const pillRect = pillEl.getBoundingClientRect()
    const activeRect = activeTab.getBoundingClientRect()
    const siblingOverlaps = tabs
      .filter((t) => t !== activeTab)
      .map((t) => {
        const r = t.getBoundingClientRect()
        const overlapX = Math.min(pillRect.right, r.right) - Math.max(pillRect.left, r.left)
        return { label: t.textContent?.trim() ?? "", overlapX }
      })
      .filter((o) => o.overlapX > 1)

    return {
      leftDiff: Math.abs(pillRect.left - activeRect.left),
      widthDiff: Math.abs(pillRect.width - activeRect.width),
      activeHeight: activeRect.height,
      scrollOverflow: el.scrollWidth - el.clientWidth,
      siblingOverlaps,
    }
  })

  expect(metrics).not.toBeNull()
  expect(metrics!.leftDiff).toBeLessThanOrEqual(2)
  expect(metrics!.widthDiff).toBeLessThanOrEqual(2)
  expect(metrics!.siblingOverlaps).toEqual([])
  expect(metrics!.scrollOverflow).toBeLessThanOrEqual(1)
  return metrics!
}

for (const vp of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`ActivityPage and BalancesPage segmented controls align accurately on ${vp.name} (${vp.width}x${vp.height})`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Run geometry assertions in Chromium")
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await openSample(page)

    // 1. ActivityPage segmented control
    await page.goto("/trips/demo-trip/activity")
    const activityTablist = page.getByRole("tablist", { name: "Activity filter" })
    await expect(activityTablist).toBeVisible()

    for (const label of ["All", "Expenses", "Settlements", "Members"]) {
      const tab = activityTablist.getByRole("tab", { name: label })
      await tab.click()
      await expect(tab).toHaveAttribute("aria-selected", "true")
      const m = await assertPillAlignmentAndNoOverlap(activityTablist)
      if (vp.name === "mobile") {
        expect(m.activeHeight).toBeGreaterThanOrEqual(44)
      }
    }

    // Keyboard navigation on ActivityPage
    const allTab = activityTablist.getByRole("tab", { name: "All" })
    await allTab.click()
    await allTab.focus()
    await page.keyboard.press("ArrowRight")
    await expect(activityTablist.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
      "aria-selected",
      "true"
    )
    await assertPillAlignmentAndNoOverlap(activityTablist)

    await page.keyboard.press("End")
    await expect(activityTablist.getByRole("tab", { name: "Members" })).toHaveAttribute(
      "aria-selected",
      "true"
    )
    await assertPillAlignmentAndNoOverlap(activityTablist)

    await page.keyboard.press("Home")
    await expect(allTab).toHaveAttribute("aria-selected", "true")

    // Axe ARIA check on ActivityPage SegmentedControl
    const activityAxe = await new AxeBuilder({ page })
      .include('[role="tablist"]')
      .disableRules(["color-contrast"])
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze()
    expect(
      activityAxe.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical"
      )
    ).toEqual([])

    // 2. BalancesPage segmented controls
    await page.goto("/trips/demo-trip/balances")
    const breakdownTablist = page.getByRole("tablist", {
      name: "Balance breakdown view",
    })
    await expect(breakdownTablist).toBeVisible()

    const breakdownTabs = breakdownTablist.getByRole("tab")
    const count = await breakdownTabs.count()
    expect(count).toBe(3)
    for (let i = 0; i < count; i++) {
      const tab = breakdownTabs.nth(i)
      await tab.click()
      await expect(tab).toHaveAttribute("aria-selected", "true")
      const m = await assertPillAlignmentAndNoOverlap(breakdownTablist)
      if (vp.name === "mobile") {
        expect(m.activeHeight).toBeGreaterThanOrEqual(44)
      }
    }

    // Switch back to Overall so All / My debts toggle is visible
    await breakdownTabs.nth(0).click()
    const debtFilterTablist = page.getByRole("tablist", {
      name: "Filter suggested payments",
    })
    if (await debtFilterTablist.isVisible()) {
      for (const label of ["All", "My debts"]) {
        const tab = debtFilterTablist.getByRole("tab", { name: label })
        await tab.click()
        await expect(tab).toHaveAttribute("aria-selected", "true")
        const m = await assertPillAlignmentAndNoOverlap(debtFilterTablist)
        if (vp.name === "mobile") {
          expect(m.activeHeight).toBeGreaterThanOrEqual(44)
        }
      }
    }

    // Axe ARIA check on BalancesPage SegmentedControls
    const balancesAxe = await new AxeBuilder({ page })
      .include('[role="tablist"]')
      .disableRules(["color-contrast"])
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze()
    expect(
      balancesAxe.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical"
      )
    ).toEqual([])
  })
}
