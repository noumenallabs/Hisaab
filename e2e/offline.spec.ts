import { test, expect, type Page, type BrowserContext } from "@playwright/test"

const MOCK_SUPABASE_URL = process.env.VITE_SUPABASE_URL || ""
const TRIP_ID = "11111111-1111-1111-1111-111111111111"
const USER_ID = "22222222-2222-2222-2222-222222222222"
const MEMBER2_ID = "33333333-3333-3333-3333-333333333333"

async function waitForServiceWorkerReady(page: Page) {
  await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 4000)
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => {
            clearTimeout(timeout)
            resolve()
          },
          { once: true },
        )
      })
    }
  })
}

async function openSampleTrip(page: Page) {
  await page.goto("/join")
  await page.getByLabel("Invite code").fill("LISBON24")
  await page.getByRole("button", { name: "Open sample trip" }).click()
  await expect(page).toHaveURL(/\/trips\/demo-trip$/)
  await expect(page.getByText("Lisbon Long Weekend").first()).toBeVisible()
}

test.describe("PWA shell and offline cold reload", () => {
  test("serves valid Web App Manifest, icons, and active service worker", async ({
    page,
    request,
    browserName,
  }) => {
    await page.goto("/join")
    if (browserName === "chromium") {
      await waitForServiceWorkerReady(page)
    }

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href")
    expect(manifestHref).toBe("/manifest.webmanifest")

    const manifestRes = await request.get("/manifest.webmanifest")
    expect(manifestRes.status()).toBe(200)
    const manifest = await manifestRes.json()
    expect(manifest.name).toBe("Hissaab")
    expect(manifest.display).toBe("standalone")
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2)

    for (const icon of manifest.icons) {
      const iconRes = await request.get(icon.src)
      expect(iconRes.status()).toBe(200)
    }

    if (browserName === "chromium") {
      const swControlled = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration()
        return Boolean(reg?.active)
      })
      expect(swControlled).toBe(true)
    }
  })

  test("reloads /trips/:tripId/expenses while offline and renders cached trip data", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Service worker offline reload is tested in Chromium")
    test.skip(Boolean(MOCK_SUPABASE_URL), "Demo sample trip only runs when VITE_SUPABASE_URL is unset")
    await openSampleTrip(page)
    await waitForServiceWorkerReady(page)

    // Visit expenses and balances while online so queries persist to IndexedDB
    const nav = page.getByRole("navigation", { name: "Trip sections" })
    await nav.getByRole("link", { name: "Expenses" }).click()
    await expect(page).toHaveURL(/\/trips\/demo-trip\/expenses$/)
    await expect(page.getByRole("link", { name: /Apartment stay/ })).toBeVisible()

    await nav.getByRole("link", { name: "Balances" }).click()
    await expect(page).toHaveURL(/\/trips\/demo-trip\/balances$/)
    await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()

    await nav.getByRole("link", { name: "Expenses" }).click()
    await expect(page).toHaveURL(/\/trips\/demo-trip\/expenses$/)
    await expect(page.getByRole("link", { name: /Apartment stay/ })).toBeVisible()

    // Go offline and perform a cold browser reload
    await context.setOffline(true)
    await page.reload({ waitUntil: "domcontentloaded" })

    await expect(page.getByText(/You're offline — cached trips remain available/i)).toBeVisible()
    await expect(page.getByRole("heading", { name: "Expenses" })).toBeVisible()
    await expect(page.getByRole("link", { name: /Apartment stay/ })).toBeVisible()

    await context.setOffline(false)
  })
})

/**
 * Full authenticated offline flow using intercepted Supabase HTTP endpoints,
 * real Service Worker, and real IndexedDB storage.
 * Runs when VITE_SUPABASE_URL is configured for the build.
 */
test.describe("Offline multi-expense queue, reconnect sync, and conflict handling", () => {
  async function setupMockSupabase(
    context: BrowserContext,
    opts?: { rejectDescription?: string; rejectError?: string },
  ) {
    const serverExpenses: any[] = [
      {
        id: "44444444-4444-4444-4444-444444444444",
        trip_id: TRIP_ID,
        description: "Airport taxi",
        amount_minor: 50000,
        currency: "INR",
        category: "transport",
        expense_date: "2026-08-27",
        notes: "Initial online expense",
        receipt_path: null,
        deleted_at: null,
        updated_at: "2026-08-27T10:00:00.000Z",
        expense_payers: [{ user_id: USER_ID, amount_paid_minor: 50000 }],
        expense_splits: [
          { user_id: USER_ID, amount_owed_minor: 25000 },
          { user_id: MEMBER2_ID, amount_owed_minor: 25000 },
        ],
      },
    ]

    const receivedRequestIds: string[] = []
    const seenByRequestId = new Map<string, string>()

    const fakeJwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." +
      Buffer.from(
        JSON.stringify({
          sub: USER_ID,
          email: "traveler@example.com",
          role: "authenticated",
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
      ).toString("base64url") +
      ".signature"

    const sessionPayload = {
      access_token: fakeJwt,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: "mock-refresh-token",
      user: {
        id: USER_ID,
        aud: "authenticated",
        role: "authenticated",
        email: "traveler@example.com",
        user_metadata: { name: "Alice" },
      },
    }

    await context.route(`${MOCK_SUPABASE_URL}/**`, async (route) => {
      const url = route.request().url()
      const method = route.request().method()

      if (url.includes("/auth/v1/token")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(sessionPayload),
        })
      }
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(sessionPayload.user),
        })
      }
      if (url.includes("/rest/v1/rpc/get_trip_detail") || url.includes("/rest/v1/trips")) {
        const trip = {
          id: TRIP_ID,
          name: "Goa Flight Trip",
          destination: "Goa",
          start_date: "2026-08-26",
          end_date: "2026-08-30",
          base_currency: "INR",
          status: "active",
          created_by: USER_ID,
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(url.includes("get_trip_detail") ? trip : [trip]),
        })
      }
      if (url.includes("/rest/v1/rpc/get_trip_members_list")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { user_id: USER_ID, role: "owner", name: "Alice", email: "traveler@example.com", avatar_path: null, joined_at: "2026-08-25T00:00:00Z", is_pending: false },
            { user_id: MEMBER2_ID, role: "member", name: "Bob", email: "bob@example.com", avatar_path: null, joined_at: "2026-08-25T00:00:00Z", is_pending: false },
          ]),
        })
      }
      if (url.includes("/rest/v1/rpc/get_trip_expenses_list")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(serverExpenses),
        })
      }
      if (url.includes("/rest/v1/rpc/get_trip_balances")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { user_id: USER_ID, name: "Alice", paid_minor: 50000, owed_minor: 25000, settled_in_minor: 0, settled_out_minor: 0, net_minor: 25000 },
            { user_id: MEMBER2_ID, name: "Bob", paid_minor: 0, owed_minor: 25000, settled_in_minor: 0, settled_out_minor: 0, net_minor: -25000 },
          ]),
        })
      }
      if (url.includes("/rest/v1/rpc/save_expense") && method === "POST") {
        const body = route.request().postDataJSON()
        const payload = body?.p_payload
        receivedRequestIds.push(payload.requestId)

        if (opts?.rejectDescription && payload.description === opts.rejectDescription) {
          return route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({
              code: "P0001",
              message: opts.rejectError || "CONFLICT stale_expense",
            }),
          })
        }

        // Idempotent replay check: reuse existing expense if same requestId seen
        if (!seenByRequestId.has(payload.requestId)) {
          const newId = payload.expenseId || payload.newExpenseId
          seenByRequestId.set(payload.requestId, newId)
          serverExpenses.unshift({
            id: newId,
            trip_id: payload.tripId,
            description: payload.description,
            amount_minor: payload.amountMinor,
            currency: payload.currency,
            category: payload.category,
            expense_date: payload.expenseDate,
            notes: payload.notes ?? "",
            receipt_path: payload.receiptPath ?? null,
            deleted_at: null,
            updated_at: new Date().toISOString(),
            expense_payers: payload.payers.map((p: any) => ({
              user_id: p.userId,
              amount_paid_minor: p.amountPaidMinor,
            })),
            expense_splits: payload.splits.map((s: any) => ({
              user_id: s.userId,
              amount_owed_minor: s.amountOwedMinor,
            })),
          })
        }

        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ id: seenByRequestId.get(payload.requestId) }),
        })
      }
      if (url.includes("/rest/v1/settlements") || url.includes("/rest/v1/audit_logs")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
    })

    return { serverExpenses, receivedRequestIds }
  }

  test("queues 5 expenses offline, survives offline reload, and syncs sequentially on reconnect without duplicates", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Service worker offline queue sync is tested in Chromium")
    test.skip(!MOCK_SUPABASE_URL, "Requires VITE_SUPABASE_URL configured for authenticated offline E2E")

    const { serverExpenses, receivedRequestIds } = await setupMockSupabase(context)

    // Sign in online
    await page.goto("/sign-in")
    await waitForServiceWorkerReady(page)
    await page.getByLabel("Email Address").fill("traveler@example.com")
    await page.getByLabel("Password").fill("Password123!")
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(page).toHaveURL(/\/trips$/)

    // Visit trip expenses & balances online to warm persisted IndexedDB cache
    await page.goto(`/trips/${TRIP_ID}/expenses`)
    await expect(page.getByText("Airport taxi")).toBeVisible()
    await page.goto(`/trips/${TRIP_ID}/balances`)
    await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()
    await page.goto(`/trips/${TRIP_ID}/expenses`)
    await expect(page.getByText("Airport taxi")).toBeVisible()

    // Go offline
    await context.setOffline(true)
    await expect(page.getByText(/You're offline — cached trips remain available/i)).toBeVisible()

    // Navigate to add expense form offline and queue 5 expenses consecutively
    await page.getByRole("link", { name: /Add expense/i }).click()
    await expect(page.getByText(/Receipt uploads require an internet connection/i)).toBeVisible()

    const offlineExpenses = [
      { desc: "In-flight coffee", amount: "250" },
      { desc: "Train lunch box", amount: "420" },
      { desc: "Shuttle bus", amount: "180" },
      { desc: "Museum tickets", amount: "600" },
      { desc: "Gelato stop", amount: "310" },
    ]

    for (let i = 0; i < offlineExpenses.length; i++) {
      const item = offlineExpenses[i]
      await page.getByLabel("Description").fill(item.desc)
      await page.getByLabel(/Amount \(INR\)/i).fill(item.amount)
      await page.getByRole("button", { name: /Queue expense offline/i }).click()
      await expect(page.getByText(`Queued offline: ${item.desc}`)).toBeVisible()
    }

    // View expenses offline: all 5 queued expenses appear inline with pending sync badges
    await page.getByRole("link", { name: "View expenses" }).click()
    await expect(page).toHaveURL(new RegExp(`/trips/${TRIP_ID}/expenses$`))
    await expect(page.getByText(/5 expenses queued for sync/i)).toBeVisible()
    await expect(page.getByText("Offline · 5 pending")).toBeVisible()
    for (const item of offlineExpenses) {
      await expect(page.getByText(item.desc)).toBeVisible()
    }
    await expect(page.getByTestId("pending-sync-badge")).toHaveCount(5)

    // Capture screenshot of offline expenses list with pending badges
    if (process.env.CAPTURE_OFFLINE_SCREENSHOTS === "1") {
      await page.screenshot({ path: "/tmp/offline-expenses-queued.png", fullPage: true })
    }

    // Cold reload while STILL offline: cached trip + all 5 queued items persist!
    await page.reload({ waitUntil: "domcontentloaded" })
    await expect(page.getByText(/5 expenses queued for sync/i)).toBeVisible()
    await expect(page.getByText("Airport taxi")).toBeVisible()
    await expect(page.getByTestId("pending-sync-badge")).toHaveCount(5)

    // Restore connectivity -> automatic sequential sync clears badges and creates zero duplicates
    await context.setOffline(false)
    await expect(page.getByTestId("pending-sync-badge")).toHaveCount(0, { timeout: 10000 })
    await expect(page.getByTestId("syncing-badge")).toHaveCount(0, { timeout: 10000 })
    expect(receivedRequestIds).toHaveLength(5)
    expect(new Set(receivedRequestIds).size).toBe(5)
    expect(serverExpenses).toHaveLength(6) // 1 initial + 5 synced
    for (const item of offlineExpenses) {
      await expect(page.getByText(item.desc)).toBeVisible()
    }
  })

  test("isolates a definitive server rejection during reconnect sync while continuing to sync valid items", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Service worker offline queue sync is tested in Chromium")
    test.skip(!MOCK_SUPABASE_URL, "Requires VITE_SUPABASE_URL configured for authenticated offline E2E")

    const { serverExpenses } = await setupMockSupabase(context, {
      rejectDescription: "Rejected dinner",
      rejectError: "TRIP_ARCHIVED",
    })

    await page.goto("/sign-in")
    await waitForServiceWorkerReady(page)
    await page.getByLabel("Email Address").fill("traveler@example.com")
    await page.getByLabel("Password").fill("Password123!")
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(page).toHaveURL(/\/trips$/)

    await page.goto(`/trips/${TRIP_ID}/expenses`)
    await expect(page.getByText("Airport taxi")).toBeVisible()

    // Go offline and queue 3 expenses where the 2nd will be definitively rejected
    await context.setOffline(true)
    await page.getByRole("link", { name: /Add expense/i }).click()

    for (const item of [
      { desc: "Valid ferry", amount: "300" },
      { desc: "Rejected dinner", amount: "900" },
      { desc: "Valid snacks", amount: "150" },
    ]) {
      await page.getByLabel("Description").fill(item.desc)
      await page.getByLabel(/Amount \(INR\)/i).fill(item.amount)
      await page.getByRole("button", { name: /Queue expense offline/i }).click()
      await expect(page.getByText(`Queued offline: ${item.desc}`)).toBeVisible()
    }

    await page.getByRole("link", { name: "View expenses" }).click()
    await expect(page.getByTestId("pending-sync-badge")).toHaveCount(3)

    // Reconnect: items 1 and 3 sync cleanly; only item 2 is marked as needing attention
    await context.setOffline(false)
    await expect(page.getByTestId("pending-sync-badge")).toHaveCount(0, { timeout: 10000 })
    await expect(page.getByTestId("syncing-badge")).toHaveCount(0, { timeout: 10000 })
    await expect(page.getByTestId("sync-failed-badge")).toHaveCount(1)
    await expect(page.getByText(/This trip is archived and can't be changed/i)).toBeVisible()
    await expect(page.getByText("Valid ferry")).toBeVisible()
    await expect(page.getByText("Valid snacks")).toBeVisible()
    expect(serverExpenses.map((e) => e.description)).toContain("Valid ferry")
    expect(serverExpenses.map((e) => e.description)).toContain("Valid snacks")
    expect(serverExpenses.map((e) => e.description)).not.toContain("Rejected dinner")

    // Capture screenshot of conflict/rejection recovery UI
    if (process.env.CAPTURE_OFFLINE_SCREENSHOTS === "1") {
      await page.screenshot({ path: "/tmp/offline-sync-rejection.png", fullPage: true })
    }

    // Dismiss the failed item
    await page.getByRole("button", { name: "Dismiss", exact: true }).click()
    await expect(page.getByTestId("sync-failed-badge")).toHaveCount(0)
  })
})
