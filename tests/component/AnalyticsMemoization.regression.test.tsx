import { memo, useState } from "react"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import * as balanceMath from "@/features/balances/balanceMath"
import * as categoryMath from "@/features/balances/categoryMath"
import * as dayMath from "@/features/balances/dayMath"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { BalancesPage } from "@/features/balances/BalancesPage"
import { ToastProvider, useToast } from "@/components/feedback/ToastProvider"
import { AuthProvider, useAuth } from "@/lib/auth"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    auth: { getSession: vi.fn() },
  }),
  isSupabaseEnabled: () => false,
}))

const mockAuthUser = {
  id: "u_arun",
  name: "Arun Menon",
  email: "arun@example.com",
}

const mockTripData = {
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
  { user_id: "u_arun", name: "Arun Menon", email: "arun@example.com", role: "owner" },
  { user_id: "u_sneha", name: "Sneha Rao", email: "sneha@example.com", role: "member" },
  { user_id: "u_dev", name: "Dev Patel", email: "dev@example.com", role: "member" },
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
  { user_id: "u_arun", paid_minor: 1500000, owed_minor: 700000, net_minor: 800000 },
  { user_id: "u_sneha", paid_minor: 600000, owed_minor: 700000, net_minor: -100000 },
  { user_id: "u_dev", paid_minor: 0, owed_minor: 700000, net_minor: -700000 },
]

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trips", "detail", id], all: ["trips"] },
  useTrip: vi.fn(() => ({ data: mockTripData, isLoading: false })),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: vi.fn(() => ({ data: mockMembers, isLoading: false, isError: false })),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: vi.fn(() => ({ data: mockExpenses, isLoading: false, isError: false, refetch: vi.fn() })),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: vi.fn(() => ({
    data: mockBalances,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  })),
  useSettlements: vi.fn(() => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  })),
}))

function seedDemoUser() {
  localStorage.setItem("tripsplit:demo-user", JSON.stringify(mockAuthUser))
}

describe("Analytics memoization, lazy details, and context stability regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    seedDemoUser()
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as any
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:image/png;base64,mock")
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe("TripOverviewPage", () => {
    it("skips computeDayTimeline and computeGroupCategorySummary while Spending breakdown is collapsed, and does not re-run analytics on category hover", async () => {
      const user = userEvent.setup()
      const simplifySpy = vi.spyOn(balanceMath, "simplifyDebts")
      const categorySpy = vi.spyOn(categoryMath, "computeGroupCategorySummary")
      const timelineSpy = vi.spyOn(dayMath, "computeDayTimeline")

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={qc}>
          <AuthProvider>
            <ToastProvider>
              <MemoryRouter initialEntries={["/trips/t_goa"]}>
                <Routes>
                  <Route path="/trips/:tripId" element={<TripOverviewPage />} />
                </Routes>
              </MemoryRouter>
            </ToastProvider>
          </AuthProvider>
        </QueryClientProvider>
      )

      expect(screen.getByRole("heading", { name: "Goa Vacation", level: 1 })).toBeInTheDocument()

      // Collapsed <details> skips day timeline and group category summary
      expect(timelineSpy).toHaveBeenCalledTimes(0)
      expect(categorySpy).toHaveBeenCalledTimes(0)
      const simplifyCallsAfterMount = simplifySpy.mock.calls.length
      expect(simplifyCallsAfterMount).toBe(1)

      // Expand Spending breakdown <details>
      await user.click(screen.getByText("Spending breakdown"))
      expect(await screen.findByText(/Peak:/)).toBeInTheDocument()

      expect(timelineSpy).toHaveBeenCalledTimes(1)
      expect(categorySpy).toHaveBeenCalledTimes(1)
      const simplifyCallsAfterOpen = simplifySpy.mock.calls.length

      // Hovering a category legend item should not re-run simplifyDebts, computeGroupCategorySummary, or computeDayTimeline
      const foodLabel = screen.getByText("Food & Dining")
      await user.hover(foodLabel)
      await user.unhover(foodLabel)

      expect(simplifySpy).toHaveBeenCalledTimes(simplifyCallsAfterOpen)
      expect(categorySpy).toHaveBeenCalledTimes(1)
      expect(timelineSpy).toHaveBeenCalledTimes(1)
    })

    it("computes groupCategorySummary when Share modal opens even while Spending breakdown stays collapsed", async () => {
      const user = userEvent.setup()
      const categorySpy = vi.spyOn(categoryMath, "computeGroupCategorySummary")
      const timelineSpy = vi.spyOn(dayMath, "computeDayTimeline")

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={qc}>
          <AuthProvider>
            <ToastProvider>
              <MemoryRouter initialEntries={["/trips/t_goa"]}>
                <Routes>
                  <Route path="/trips/:tripId" element={<TripOverviewPage />} />
                </Routes>
              </MemoryRouter>
            </ToastProvider>
          </AuthProvider>
        </QueryClientProvider>
      )

      expect(categorySpy).toHaveBeenCalledTimes(0)
      expect(timelineSpy).toHaveBeenCalledTimes(0)

      await user.click(screen.getByRole("button", { name: /Share trip summary/i }))
      expect(await screen.findByRole("dialog", { name: /Share Trip Summary/i })).toBeInTheDocument()

      expect(categorySpy).toHaveBeenCalledTimes(1)
      expect(timelineSpy).toHaveBeenCalledTimes(0)
    })
  })

  describe("BalancesPage", () => {
    it("does not re-run simplifyDebts when toggling debtFilter or firing a toast", async () => {
      const user = userEvent.setup()
      const simplifySpy = vi.spyOn(balanceMath, "simplifyDebts")

      function ToastTrigger() {
        const { toast } = useToast()
        return (
          <button type="button" onClick={() => toast("Saved settlement", "success")}>
            Trigger toast
          </button>
        )
      }

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={qc}>
          <AuthProvider>
            <ToastProvider>
              <ToastTrigger />
              <MemoryRouter initialEntries={["/trips/t_goa/balances"]}>
                <Routes>
                  <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
                </Routes>
              </MemoryRouter>
            </ToastProvider>
          </AuthProvider>
        </QueryClientProvider>
      )

      expect(screen.getByText("Balances & Settlements")).toBeInTheDocument()
      const initialSimplifyCalls = simplifySpy.mock.calls.length
      expect(initialSimplifyCalls).toBeGreaterThan(0)

      // Toggle debtFilter between "My debts" and "All"
      await user.click(screen.getByRole("button", { name: "My debts" }))
      await user.click(screen.getByRole("button", { name: "All" }))
      expect(simplifySpy).toHaveBeenCalledTimes(initialSimplifyCalls)

      // Firing a toast should not re-run simplifyDebts in BalancesPage
      await user.click(screen.getByRole("button", { name: "Trigger toast" }))
      expect(await screen.findByText("Saved settlement")).toBeInTheDocument()
      expect(simplifySpy).toHaveBeenCalledTimes(initialSimplifyCalls)
    })
  })

  describe("ToastProvider context stability", () => {
    it("does not re-render a memoized useToast consumer when showing a toast", async () => {
      const user = userEvent.setup()
      let consumerRenders = 0

      const MemoToastConsumer = memo(function MemoToastConsumer() {
        useToast()
        consumerRenders += 1
        return <div data-testid="toast-consumer">ready</div>
      })

      function TriggerButton() {
        const { toast } = useToast()
        return (
          <button type="button" onClick={() => toast("Hello world", "info")}>
            Show toast
          </button>
        )
      }

      render(
        <ToastProvider>
          <MemoToastConsumer />
          <TriggerButton />
        </ToastProvider>
      )

      expect(consumerRenders).toBe(1)
      await user.click(screen.getByRole("button", { name: "Show toast" }))
      expect(await screen.findByText("Hello world")).toBeInTheDocument()
      expect(consumerRenders).toBe(1)
    })
  })

  describe("AuthProvider context stability", () => {
    it("preserves context value reference and avoids re-rendering memoized useAuth consumers on unrelated provider re-renders", async () => {
      const user = userEvent.setup()
      let consumerRenders = 0
      const observedValues: unknown[] = []

      const MemoAuthConsumer = memo(function MemoAuthConsumer() {
        const auth = useAuth()
        consumerRenders += 1
        observedValues.push(auth)
        return <div data-testid="auth-consumer">{auth.user?.name ?? "guest"}</div>
      })

      function ParentShell() {
        const [tick, setTick] = useState(0)
        return (
          <div>
            <button type="button" onClick={() => setTick((t) => t + 1)}>
              Rerender parent ({tick})
            </button>
            <AuthProvider>
              <MemoAuthConsumer />
            </AuthProvider>
          </div>
        )
      }

      render(<ParentShell />)
      expect(await screen.findByText("Arun Menon")).toBeInTheDocument()

      const rendersAfterLoad = consumerRenders
      await user.click(screen.getByRole("button", { name: /Rerender parent/i }))
      expect(screen.getByRole("button", { name: "Rerender parent (1)" })).toBeInTheDocument()

      expect(consumerRenders).toBe(rendersAfterLoad)
      expect(observedValues[observedValues.length - 1]).toBe(observedValues[rendersAfterLoad - 1])
    })
  })
})
