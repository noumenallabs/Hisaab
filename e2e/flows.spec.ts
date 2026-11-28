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
