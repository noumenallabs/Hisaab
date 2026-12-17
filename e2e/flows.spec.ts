import { test, expect, type Page } from "@playwright/test"

async function openSample(page: Page) {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("LISBON24")
  await page.getByRole("button", { name: "Open sample trip" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip$/)
  await expect(page.getByText("Lisbon Long Weekend").first()).toBeVisible()
}

test("sample trip opens through its invite and identifies itself as read-only", async ({ page }) => {
  await openSample(page)
  await expect(page.getByText(/read.only/i).first()).toBeVisible()
  await expect(page.getByRole("link", { name: /add expense/i })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /invite traveler/i })).toHaveCount(0)

  const navigation = page.getByRole("navigation", { name: "Trip sections" })
  await navigation.getByRole("link", { name: "Expenses" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/expenses$/)
  await expect(page.getByRole("heading", { name: "Expenses" })).toBeVisible()
  await page.getByRole("link", { name: /Apartment stay/ }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/expenses\/demo-expense-stay$/)
  await expect(page.getByRole("heading", { name: "Apartment stay" })).toBeVisible()
  await page.getByRole("link", { name: "Back to expenses" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/expenses$/)
  await expect(page.getByRole("link", { name: /Apartment stay/ })).toBeVisible()

  await navigation.getByRole("link", { name: "Balances" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)
  await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Payment history" })).toBeVisible()
  const history = page.getByRole("list", { name: "Settlement list" })
  await expect(history).toContainText("Jordan Lee")
  await expect(history).toContainText("Alex Morgan")
  await expect(history).toContainText("Partial payment")
})

test("invalid sample code does not open a trip", async ({ page }) => {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("INVALID")
  await expect(page.getByRole("alert")).toContainText(/invalid/i)
  await expect(page.getByRole("button", { name: "Open sample trip" })).toBeDisabled()
  await expect(page).toHaveURL(/\/join$/)
})

test("protected routes require authentication", async ({ page }) => {
  await page.goto("/trips/new")
  await expect(page).toHaveURL(/\/sign-in/)
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
})

for (const viewport of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`activity, balances, and expenses layouts stay aligned at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await openSample(page)

    const navigation = page.getByRole("navigation", { name: "Trip sections" })

    // 1. Activity page: filter tabs never overlap and stay single-line
    if (viewport.width < 768) {
      await navigation.getByRole("button", { name: /More/i }).click()
      await page.getByRole("link", { name: "Activity" }).click()
    } else {
      await navigation.getByRole("link", { name: "Activity" }).click()
    }
    await expect(page).toHaveURL(/\/trips\/demo-trip\/activity$/)
    await expect(page.getByRole("heading", { name: "Activity log" })).toBeVisible()

    const filterGroup = page.getByRole("group", { name: "Filter activity log" })
    const tabs = filterGroup.getByRole("button")
    await expect(tabs).toHaveCount(4)

    const tabBoxes = await Promise.all([0, 1, 2, 3].map((i) => tabs.nth(i).boundingBox()))
    for (let i = 0; i < tabBoxes.length; i++) {
      expect(tabBoxes[i]).not.toBeNull()
      expect(tabBoxes[i]!.height).toBeLessThan(40)
      if (i > 0) {
        expect(tabBoxes[i - 1]!.x + tabBoxes[i - 1]!.width).toBeLessThanOrEqual(tabBoxes[i]!.x + 1)
      }
    }

    // Verify clicking another tab keeps zero overlap
    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute("aria-pressed", "true")
    const activityOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    expect(activityOverflow).toBe(false)

    // 2. Balances page: My debts stays single-line and desktop member cards align
    await navigation.getByRole("link", { name: "Balances" }).click()
    await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)
    await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()

    const debtToggle = page.getByRole("group", { name: "Filter suggested payments" })
    const allDebtsBtn = debtToggle.getByRole("button", { name: "All" })
    const myDebtsBtn = debtToggle.getByRole("button", { name: "My debts" })
    await expect(myDebtsBtn).toBeVisible()

    const allBox = await allDebtsBtn.boundingBox()
    const myDebtsBox = await myDebtsBtn.boundingBox()
    expect(allBox).not.toBeNull()
    expect(myDebtsBox).not.toBeNull()
    expect(Math.abs(myDebtsBox!.height - allBox!.height)).toBeLessThanOrEqual(2)
    expect(myDebtsBox!.height).toBeLessThan(36)

    if (viewport.width >= 1280) {
      const summaries = page.getByTestId("member-position-summary")
      const count = await summaries.count()
      expect(count).toBeGreaterThanOrEqual(2)
      const firstSummary = await summaries.nth(0).boundingBox()
      const secondSummary = await summaries.nth(1).boundingBox()
      expect(firstSummary).not.toBeNull()
      expect(secondSummary).not.toBeNull()
      expect(Math.abs((firstSummary!.y + firstSummary!.height) - (secondSummary!.y + secondSummary!.height))).toBeLessThanOrEqual(1)
    }

    const balancesOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    expect(balancesOverflow).toBe(false)

    // 3. Expenses page: concise search placeholder and readable split-count subtitle
    await navigation.getByRole("link", { name: "Expenses" }).click()
    await expect(page).toHaveURL(/\/trips\/demo-trip\/expenses$/)
    await expect(page.getByRole("heading", { name: "Expenses" })).toBeVisible()

    const searchInput = page.getByLabel("Search expenses")
    await expect(searchInput).toHaveAttribute("placeholder", "Search expenses...")
    const searchBox = await searchInput.boundingBox()
    expect(searchBox).not.toBeNull()

    const splitLabel = page.getByText(/Split among \d+ people/).first()
    await expect(splitLabel).toBeVisible()
    const splitClipping = await splitLabel.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
    expect(splitClipping).toBe(false)

    if (viewport.width <= 390) {
      const filtersBtn = page.getByRole("button", { name: "Toggle filter controls" })
      const filtersBox = await filtersBtn.boundingBox()
      expect(filtersBox).not.toBeNull()
      expect(searchBox!.x + searchBox!.width).toBeLessThanOrEqual(filtersBox!.x + 1)

      const firstRow = page.getByRole("link", { name: /Dinner|Apartment stay/ }).first()
      const paidBySpan = firstRow.getByText(/Paid by/)
      const splitSpan = firstRow.getByText(/Split among \d+ people/)
      const paidByBox = await paidBySpan.boundingBox()
      const splitBox = await splitSpan.boundingBox()
      expect(paidByBox).not.toBeNull()
      expect(splitBox).not.toBeNull()
      expect(splitBox!.y).toBeGreaterThanOrEqual(paidByBox!.y + paidByBox!.height - 1)
    }

    const expensesOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    expect(expensesOverflow).toBe(false)
  })
}
