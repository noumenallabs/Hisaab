import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ProfilePage } from "@/features/profile/ProfilePage"
import { SettlementDialog } from "@/features/balances/SettlementDialog"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { ThemeProvider } from "@/lib/theme"

const mockRpc = vi.fn()
const mockMaybeSingle = vi.fn()
let mockSupabaseEnabled = true
let mockCurrentUser = { id: "u_creditor", name: "Arun Menon", email: "arun@example.com" }
let mockTripStatus: "active" | "settled" | "archived" = "active"
let mockTripCurrency = "INR"
let mockMembers = [
  {
    user_id: "u_creditor",
    role: "owner",
    name: "Arun Menon",
    email: "arun@example.com",
    avatar_path: null,
    joined_at: "2026-01-01T00:00:00Z",
    is_pending: false,
    upi_vpa: "arun@okaxis",
    venmo_handle: "arun-menon",
    paypal_handle: "arunmenon",
  },
  {
    user_id: "u_debtor",
    role: "member",
    name: "Sneha Nair",
    email: "sneha@example.com",
    avatar_path: null,
    joined_at: "2026-01-02T00:00:00Z",
    is_pending: false,
    upi_vpa: null,
    venmo_handle: null,
    paypal_handle: null,
  },
]

vi.mock("@/lib/env", () => ({
  get isSupabaseConfigured() {
    return mockSupabaseEnabled
  },
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () =>
    mockSupabaseEnabled
      ? {
          rpc: mockRpc,
          auth: { getUser: vi.fn().mockResolvedValue({ data: { user: mockCurrentUser } }) },
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: mockMaybeSingle,
              }),
            }),
          }),
        }
      : null,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mockCurrentUser, isDemo: !mockSupabaseEnabled }),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => ({
    data: [
      { user_id: "u_creditor", paid_minor: 10000, owed_minor: 5000, sent_minor: 0, received_minor: 0, net_minor: 5000 },
      { user_id: "u_debtor", paid_minor: 0, owed_minor: 5000, sent_minor: 0, received_minor: 0, net_minor: -5000 },
    ],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useSettlements: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: mockMembers,
    isLoading: false,
    isError: false,
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trip", id] },
  useTrip: () => ({
    data: {
      id: "trip-1",
      name: "Goa Weekend",
      base_currency: mockTripCurrency,
      status: mockTripStatus,
    },
  }),
}))

function wrap(ui: React.ReactNode, initialEntry = "/profile") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

describe("ProfilePage payout methods", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseEnabled = true
    mockCurrentUser = { id: "u_creditor", name: "Arun Menon", email: "arun@example.com" }
    mockRpc.mockResolvedValue({ data: null, error: null })
    mockMaybeSingle.mockResolvedValue({
      data: {
        name: "Arun Menon",
        upi_vpa: "arun@okaxis",
        venmo_handle: "arun-menon",
        paypal_handle: "arunmenon",
      },
      error: null,
    })
  })

  it("loads, updates, and clears payout handles via update_profile RPC", async () => {
    const user = userEvent.setup()
    wrap(<ProfilePage />)

    const upiInput = await screen.findByLabelText(/UPI ID \(VPA\)/i)
    await waitFor(() => expect(upiInput).toHaveValue("arun@okaxis"))

    const venmoInput = screen.getByLabelText(/Venmo Username/i)
    const paypalInput = screen.getByLabelText(/PayPal\.me Handle/i)

    await user.clear(upiInput)
    await user.type(upiInput, "arun.new@ybl")
    await user.clear(venmoInput)
    await user.type(venmoInput, "@arun_new")
    await user.clear(paypalInput)

    await user.click(screen.getByRole("button", { name: /Save changes/i }))

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith("update_profile", {
        p_name: "Arun Menon",
        p_upi_vpa: "arun.new@ybl",
        p_venmo_handle: "arun_new",
        p_paypal_handle: null,
      })
    })
    expect(await screen.findByText(/Profile updated successfully/i)).toBeInTheDocument()
  })

  it("shows inline validation errors for invalid payout handles", async () => {
    const user = userEvent.setup()
    mockMaybeSingle.mockResolvedValue({ data: { name: "Arun Menon", upi_vpa: null, venmo_handle: null, paypal_handle: null }, error: null })
    wrap(<ProfilePage />)

    await user.type(screen.getByLabelText(/UPI ID \(VPA\)/i), "not-a-vpa")
    await user.type(screen.getByLabelText(/Venmo Username/i), "bad handle!")
    await user.type(screen.getByLabelText(/PayPal\.me Handle/i), "../bad")
    await user.click(screen.getByRole("button", { name: /Save changes/i }))

    expect(await screen.findByText(/Enter a valid UPI ID/i)).toBeInTheDocument()
    expect(screen.getByText(/Venmo username must be/i)).toBeInTheDocument()
    expect(screen.getByText(/Enter a valid PayPal\.me handle/i)).toBeInTheDocument()
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it("blocks edits in demo mode and displays the read-only notice", async () => {
    mockSupabaseEnabled = false
    const user = userEvent.setup()
    wrap(<ProfilePage />)

    await user.click(screen.getByRole("button", { name: /Save changes/i }))
    expect(await screen.findByText(/Profile editing is unavailable in demo mode/i)).toBeInTheDocument()
    expect(mockRpc).not.toHaveBeenCalled()
  })
})

describe("SettlementDialog deep links and live UPI QR code", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseEnabled = true
  })

  it("renders a upi://pay link and local QR code that update live when amount changes", async () => {
    const user = userEvent.setup()
    render(
      <SettlementDialog
        open
        onClose={vi.fn()}
        tripId="t1"
        actorId="u_debtor"
        fromId="u_debtor"
        toId="u_creditor"
        fromName="Sneha"
        toName="Arun"
        outstandingMinor={5000}
        currency="INR"
        tripName="Goa Weekend"
        creditorHandles={{ upi_vpa: "arun@okaxis" }}
      />
    )

    const payLink = screen.getByRole("link", { name: /Pay now with UPI/i })
    expect(payLink).toHaveAttribute("href", expect.stringContaining("upi://pay?pa=arun%40okaxis"))
    expect(payLink).toHaveAttribute("href", expect.stringContaining("am=50.00"))
    expect(payLink).toHaveAttribute("href", expect.stringContaining("cu=INR"))

    const qr = screen.getByRole("img", { name: /UPI QR code/i })
    expect(qr.getAttribute("data-qr-value")).toContain("am=50.00")

    // Edit amount for a partial payment
    const amountInput = screen.getByLabelText(/Amount \(INR\)/i)
    await user.clear(amountInput)
    await user.type(amountInput, "20")

    expect(screen.getByRole("link", { name: /Pay now with UPI/i })).toHaveAttribute(
      "href",
      expect.stringContaining("am=20.00")
    )
    expect(screen.getByRole("img", { name: /UPI QR code/i }).getAttribute("data-qr-value")).toContain("am=20.00")
  })

  it("renders Venmo and PayPal.me links for USD trips", () => {
    render(
      <SettlementDialog
        open
        onClose={vi.fn()}
        tripId="t2"
        actorId="u_debtor"
        fromId="u_debtor"
        toId="u_creditor"
        fromName="Sneha"
        toName="Arun"
        outstandingMinor={4500}
        currency="USD"
        tripName="NYC Trip"
        creditorHandles={{ venmo_handle: "arun-menon", paypal_handle: "arunmenon" }}
      />
    )

    const venmoLink = screen.getByRole("link", { name: /Pay now with Venmo/i })
    expect(venmoLink).toHaveAttribute(
      "href",
      expect.stringContaining("https://venmo.com/?txn=pay&recipients=arun-menon&amount=45.00")
    )
    const paypalLink = screen.getByRole("link", { name: /Pay now with PayPal\.me/i })
    expect(paypalLink).toHaveAttribute("href", "https://paypal.me/arunmenon/45.00USD")
    expect(screen.queryByRole("img", { name: /UPI QR code/i })).not.toBeInTheDocument()
  })

  it("keeps manual flow and links to Profile when creditor has no saved payout handle", () => {
    render(
      <SettlementDialog
        open
        onClose={vi.fn()}
        tripId="t1"
        actorId="u_debtor"
        fromId="u_debtor"
        toId="u_creditor"
        fromName="Sneha"
        toName="Arun"
        outstandingMinor={5000}
        currency="INR"
        creditorHandles={{ upi_vpa: null, venmo_handle: null, paypal_handle: null }}
      />
    )

    expect(screen.queryByRole("link", { name: /Pay now/i })).not.toBeInTheDocument()
    const profileLink = screen.getByRole("link", { name: /Add payout handles in Profile/i })
    expect(profileLink).toHaveAttribute("href", "/profile")
  })
})

describe("BalancesPage per-debtor Remind action", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseEnabled = true
    mockTripStatus = "active"
    mockTripCurrency = "INR"
    mockCurrentUser = { id: "u_creditor", name: "Arun Menon", email: "arun@example.com" }
  })

  it("shows Remind button to creditor on active trip and opens ReminderModal with payment link", async () => {
    const user = userEvent.setup()
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null)
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    wrap(
      <Routes>
        <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
      </Routes>,
      "/trips/trip-1/balances"
    )

    const remindBtn = screen.getByRole("button", { name: /Remind Sneha Nair/i })
    await user.click(remindBtn)

    expect(screen.getByRole("dialog", { name: /Remind Sneha Nair/i })).toBeInTheDocument()
    expect(screen.getByText(/upi:\/\/pay\?pa=arun%40okaxis/i)).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Send via WhatsApp/i }))
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/wa\.me\/\?text=/),
      "_blank",
      "noopener,noreferrer"
    )

    await user.click(screen.getByRole("button", { name: /Copy message/i }))
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining("Sneha Nair")))
    openSpy.mockRestore()
  })

  it("hides Remind button on archived and settled trips and for non-owner debtors", () => {
    mockTripStatus = "archived"
    const { unmount } = wrap(
      <Routes>
        <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
      </Routes>,
      "/trips/trip-1/balances"
    )
    expect(screen.queryByRole("button", { name: /Remind/i })).not.toBeInTheDocument()
    unmount()

    mockTripStatus = "settled"
    const { unmount: unmount2 } = wrap(
      <Routes>
        <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
      </Routes>,
      "/trips/trip-1/balances"
    )
    expect(screen.queryByRole("button", { name: /Remind/i })).not.toBeInTheDocument()
    unmount2()

    mockTripStatus = "active"
    mockCurrentUser = { id: "u_debtor", name: "Sneha Nair", email: "sneha@example.com" }
    wrap(
      <Routes>
        <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
      </Routes>,
      "/trips/trip-1/balances"
    )
    expect(screen.queryByRole("button", { name: /Remind/i })).not.toBeInTheDocument()
  })
})
