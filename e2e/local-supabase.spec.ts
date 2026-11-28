import { test, expect } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { randomUUID } from "node:crypto"

// This suite creates users and data only in the disposable local CLI stack.
test("verified member joins an organizer's invite and sees expense, settlement and archive", async ({ page }) => {
  test.skip(process.env.LOCAL_SUPABASE_E2E !== "1", "Requires disposable local Supabase")
  const url = process.env.VITE_SUPABASE_URL!
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY!
  const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY!
  const parsed = new URL(url)
  if (parsed.hostname !== "127.0.0.1" || parsed.port !== "54321" || parsed.protocol !== "http:") {
    throw new Error("Fixture setup is restricted to the local Supabase CLI API")
  }
  const opts = { auth: { persistSession: false, autoRefreshToken: false } }
  const admin = createClient(url, serviceKey, opts)
  const owner = createClient(url, anonKey, opts)
  const password = `Test-${randomUUID()}!`
  const suffix = randomUUID()
  const ownerEmail = `organizer-${suffix}@example.test`
  const memberEmail = `member-${suffix}@example.test`
  const ownerResult = await admin.auth.admin.createUser({ email: ownerEmail, password, email_confirm: true, user_metadata: { name: "Organizer" } })
  if (ownerResult.error || !ownerResult.data.user) throw ownerResult.error ?? new Error("Missing organizer")
  const memberResult = await admin.auth.admin.createUser({ email: memberEmail, password, email_confirm: true, user_metadata: { name: "Member" } })
  if (memberResult.error || !memberResult.data.user) throw memberResult.error ?? new Error("Missing member")
  const ownerId = ownerResult.data.user.id
  const memberId = memberResult.data.user.id
  const signedIn = await owner.auth.signInWithPassword({ email: ownerEmail, password })
  if (signedIn.error) throw signedIn.error

  async function rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await owner.rpc(name, args)
    if (error) throw new Error(`${name}: ${error.message}`)
    return data
  }
  const tripArgs = { p_destination: "Goa", p_start_date: "2026-06-12", p_end_date: "2026-06-15", p_base_currency: "INR", p_invitee_emails: [] }
  const tripId = await rpc("create_trip", { ...tripArgs, p_name: "Authenticated trip" }) as string
  const invites = await rpc("create_trip_invite", { p_trip_id: tripId, p_expires_in_days: 30, p_max_uses: 1 }) as { code: string }[]
  expect(invites).toHaveLength(1)

  await page.goto("/sign-in")
  await page.getByLabel("Email Address").fill(memberEmail)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(/\/trips$/)
  await page.goto(`/join/${invites[0].code}`)
  await page.getByRole("button", { name: "Join trip", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`))
  await expect(page.getByText("Authenticated trip").first()).toBeVisible()

  await rpc("save_expense", { p_payload: {
    requestId: randomUUID(), tripId, description: "Unequal dinner", amountMinor: 10000,
    currency: "INR", category: "food", expenseDate: "2026-06-12",
    payers: [{ userId: ownerId, amountPaidMinor: 10000 }],
    splits: [{ userId: ownerId, amountOwedMinor: 3000 }, { userId: memberId, amountOwedMinor: 7000 }],
  } })
  await rpc("record_settlement", { p_payload: {
    requestId: randomUUID(), tripId, fromUserId: memberId, toUserId: ownerId,
    amountMinor: 2000, paymentMethod: "cash",
  } })
  await page.goto(`/trips/${tripId}/expenses`)
  await expect(page.getByRole("heading", { name: "Expenses" })).toBeVisible()
  await expect(page.getByText("Unequal dinner")).toBeVisible()
  await page.goto(`/trips/${tripId}/balances`)
  await expect(page.getByRole("heading", { name: "Balances & Settlements" })).toBeVisible()
  await expect(page.getByText(/50[.,]00/).first()).toBeVisible()
  await expect(page.getByText(/₹/).first()).toBeVisible()

  const archived = await rpc("create_trip", { ...tripArgs, p_name: "Archived trip fixture" }) as string
  await rpc("mark_trip_settled", { p_trip_id: archived, p_request_id: randomUUID() })
  await rpc("archive_trip", { p_trip_id: archived, p_request_id: randomUUID() })
  await page.goto("/trips")
  await page.getByLabel("Sign out").click()
  await page.goto("/sign-in")
  await page.getByLabel("Email Address").fill(ownerEmail)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(/\/trips$/)
  await page.goto(`/trips/${archived}/settings`)
  await expect(page.getByText("Archived trips are read-only.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Archive trip" })).toHaveCount(0)
})
