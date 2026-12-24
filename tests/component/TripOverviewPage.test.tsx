import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TripLayout } from "@/layouts/TripLayout"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"

const mockChannel = () => ({
  on() {
    return this
  },
  subscribe: vi.fn(),
})

let mockSupabaseClient: any = {
  channel: mockChannel,
  removeChannel: vi.fn(),
  auth: { getSession: vi.fn() },
}

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockSupabaseClient,
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

const mockAuthUser = {
  id: "u_arun",
  name: "Arun Menon",
  email: "arun@example.com",
}
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mockAuthUser }),
}))

let mockTripData: any = {
  id: "t_goa",
  name: "Goa Vacation",
  destination: "Goa, India",
  start_date: "2026-08-20",
  end_date: "2026-08-25",
  base_currency: "INR",
  status: "active",
  created_by: "u_arun",
}

const mockMembers = [
  {
    user_id: "u_arun",
    name: "Arun Menon",
    email: "arun@example.com",
    role: "owner",
  },
  {
    user_id: "u_sneha",
    name: "Sneha Rao",
    email: "sneha@example.com",
    role: "member",
  },
  {
    user_id: "u_dev",
    name: "Dev Patel",
    email: "dev@example.com",
    role: "member",
  },
]

const mockExpenses = [
  {
    id: "e1",
    description: "Beach Villa Stay",
    amount_minor: 1500000,
    category: "accommodation",
    expense_date: "2026-08-20",
    expense_payers: [{ user_id: "u_arun", amount_paid_minor: 1500000 }],
    expense_splits: [
      { user_id: "u_arun", amount_owed_minor: 500000 },
      { user_id: "u_sneha", amount_owed_minor: 500000 },
      { user_id: "u_dev", amount_owed_minor: 500000 },
    ],
  },
  {
    id: "e2",
    description: "Seafood Shack",
    amount_minor: 600000,
    category: "food",
    expense_date: "2026-08-21",
    expense_payers: [{ user_id: "u_sneha", amount_paid_minor: 600000 }],
    expense_splits: [
      { user_id: "u_arun", amount_owed_minor: 200000 },
      { user_id: "u_sneha", amount_owed_minor: 200000 },
      { user_id: "u_dev", amount_owed_minor: 200000 },
    ],
  },
]

const mockBalances = [
  {
    user_id: "u_arun",
    paid_minor: 1500000,
    owed_minor: 700000,
    net_minor: 800000,
  },
  {
    user_id: "u_sneha",
    paid_minor: 600000,
    owed_minor: 700000,
    net_minor: -100000,
  },
  { user_id: "u_dev", paid_minor: 0, owed_minor: 700000, net_minor: -700000 },
]

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trips", "detail", id], all: ["trips"] },
  useTrip: vi.fn(() => ({ data: mockTripData, isLoading: false })),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: vi.fn(() => ({ data: mockMembers, isLoading: false })),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: vi.fn(() => ({ data: mockExpenses, isLoading: false })),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: vi.fn(() => ({ data: mockBalances, isLoading: false })),
}))

vi.mock("@/features/trips/api", () => ({
  listInvites: vi.fn().mockResolvedValue([
    {
      id: "inv-1",
      code: "GOA2026",
      is_active: true,
      expires_at: "2026-09-20T00:00:00Z",
      use_count: 0,
      max_uses: null,
    },
  ]),
  createInvite: vi.fn().mockResolvedValue({ id: "inv-2", code: "NEW123" }),
}))

function renderTripOverview(tripId = "t_goa") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[`/trips/${tripId}`]}>
          <Routes>
            <Route path="/trips/:tripId" element={<TripLayout />}>
              <Route index element={<TripOverviewPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe("TripOverviewPage + TripLayout - Consolidated Header & Spending Charts", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabaseClient = {
      channel: mockChannel,
      removeChannel: vi.fn(),
      auth: { getSession: vi.fn() },
    }
    mockTripData = {
      id: "t_goa",
      name: "Goa Vacation",
      destination: "Goa, India",
      start_date: "2026-08-20",
      end_date: "2026-08-25",
      base_currency: "INR",
      status: "active",
      created_by: "u_arun",
    }
  })

  it("renders a single h1, single semantic ACTIVE badge, and live active-trip actions in TripLayout", () => {
    renderTripOverview()
    const headings = screen.getAllByRole("heading", { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent("Goa Vacation")
    expect(screen.getByText(/Goa, India · 2026-08-20 → 2026-08-25/)).toBeInTheDocument()
    expect(screen.getAllByText(/^active$/i)).toHaveLength(1)
    expect(screen.getByText("INR")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: /Add new expense/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Invite traveler/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Share trip summary/i }),
    ).toBeInTheDocument()
  })

  it("hides mutation actions and shows read-only notice in demo mode", () => {
    mockSupabaseClient = null
    renderTripOverview()
    expect(screen.getByText("Demo mode")).toBeInTheDocument()
    expect(screen.getByText("Read-only sample")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Add new expense/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Invite traveler/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Share trip summary/i })).not.toBeInTheDocument()
  })

  it("renders a single archived banner and hides actions for archived trips", () => {
    mockTripData = { ...mockTripData, status: "archived" }
    renderTripOverview()
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toHaveTextContent(/Archived — read-only/i)
    expect(screen.queryByRole("link", { name: /Add new expense/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Invite traveler/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Share trip summary/i })).not.toBeInTheDocument()
  })

  it("renders compact 2x2 KPI strip without repeated count subtitles", () => {
    renderTripOverview()
    expect(screen.getByRole("heading", { name: "Total Spending" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Avg / Person" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Expenses" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Members" })).toBeInTheDocument()
    expect(screen.queryByText(/Across 2 recorded transactions/i)).not.toBeInTheDocument()
  })

  it("renders personal standing hero card when user is owed money", () => {
    renderTripOverview()
    expect(
      screen.getByText(/Personal Balance · You are owed/i),
    ).toBeInTheDocument()
    expect(screen.getByText("₹8,000.00")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Balances matrix/i })).toHaveAttribute(
      "href",
      "/trips/t_goa/balances",
    )
  })

  it("renders Spending Breakdown charts visibly without a collapsed details wrapper", () => {
    const { container } = renderTripOverview()
    expect(container.querySelector("details")).toBeNull()
    expect(screen.getByText("Spending Breakdown")).toBeInTheDocument()
    expect(screen.getByText("Spending Trajectory")).toBeInTheDocument()
    expect(screen.getByText("Spending by Category")).toBeInTheDocument()
    expect(screen.getByText(/Peak:/)).toBeInTheDocument()
    expect(screen.getByText(/Avg:/)).toBeInTheDocument()
    expect(screen.getAllByText(/Stay/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Food/).length).toBeGreaterThan(0)
    expect(screen.getByRole("link", { name: /Detailed breakdown/i })).toHaveAttribute(
      "href",
      "/trips/t_goa/balances",
    )
  })

  it("replaces duplicated Member Breakdown and Quick Settlements with a compact Balances summary link and keeps Recent Expenses", () => {
    renderTripOverview()
    expect(screen.queryByText(/Member Breakdown/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Quick Settlements/i)).not.toBeInTheDocument()
    expect(screen.getByText("Balances & Settlements")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: /Open member balances & settlements/i }),
    ).toHaveAttribute("href", "/trips/t_goa/balances")
    expect(screen.getByText("Recent Expenses")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Beach Villa Stay/i })).toBeInTheDocument()
  })

  it("opens invite traveler modal when Invite button is clicked", async () => {
    const user = userEvent.setup()
    renderTripOverview()
    const inviteBtn = screen.getByRole("button", { name: /Invite traveler/i })
    await user.click(inviteBtn)
    expect(
      await screen.findByRole("dialog", { name: /Invite Travelers/i }),
    ).toBeInTheDocument()
    expect(screen.getByText("Active Trip Invite Code")).toBeInTheDocument()
  })

  it("opens share trip summary modal when Share button is clicked", async () => {
    const user = userEvent.setup()
    renderTripOverview()
    const shareBtn = screen.getByRole("button", { name: /Share trip summary/i })
    await user.click(shareBtn)
    expect(
      await screen.findByRole("dialog", { name: /Share Trip Summary/i }),
    ).toBeInTheDocument()
  })

  it("renders onboarding checklist empty state when trip has 0 expenses", async () => {
    const { useExpenses } = await import("@/features/expenses/hooks")
    vi.mocked(useExpenses).mockReturnValueOnce({
      data: [],
      isLoading: false,
    } as any)
    const { useBalances } = await import("@/features/balances/hooks")
    vi.mocked(useBalances).mockReturnValueOnce({
      data: [],
      isLoading: false,
    } as any)

    renderTripOverview()
    expect(
      screen.getByText("Welcome to your Travel Finance Hub!"),
    ).toBeInTheDocument()
    expect(screen.getByText("Invite your crew")).toBeInTheDocument()
    expect(screen.getByText("Add your first expense")).toBeInTheDocument()
    expect(screen.getByText("Track & Settle with 0 math")).toBeInTheDocument()
  })
})
