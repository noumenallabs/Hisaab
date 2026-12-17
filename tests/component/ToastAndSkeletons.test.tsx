import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, act, fireEvent } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Routes, Route } from "react-router"
import { ToastProvider, useToast } from "@/components/feedback/ToastProvider"
import {
  OverviewSkeleton,
  OverviewStatGridSkeleton,
  OverviewLowerSectionSkeleton,
  ActivityListSkeleton,
} from "@/components/feedback/Skeleton"
import { ERROR_MESSAGES } from "@/lib/errors"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { ActivityPage } from "@/features/activity/ActivityPage"

const mockUseTrip = vi.fn()
const mockUseTripMembers = vi.fn()
const mockUseExpenses = vi.fn()
const mockUseBalances = vi.fn()
const mockUseActivity = vi.fn()

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { detail: (id: string) => ["trips", "detail", id], all: ["trips"] },
  useTrip: () => mockUseTrip(),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => mockUseTripMembers(),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => mockUseExpenses(),
}))

vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => mockUseBalances(),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => mockUseActivity(),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Arun", email: "arun@example.com" } }),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ rpc: vi.fn(), from: vi.fn() }),
}))

function ToastHarness() {
  const { toast } = useToast()
  return (
    <div>
      <button type="button" onClick={() => toast(ERROR_MESSAGES.CONFLICT, "error")}>
        Trigger conflict
      </button>
      <button type="button" onClick={() => toast(ERROR_MESSAGES.INVITE_EXHAUSTED, "error")}>
        Trigger invite exhausted
      </button>
      <button type="button" onClick={() => toast("Saved changes", "success")}>
        Trigger success
      </button>
      <button type="button" onClick={() => toast("Syncing trip", "info")}>
        Trigger info
      </button>
    </div>
  )
}

function wrap(ui: React.ReactElement, initialEntry: string, routePath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path={routePath} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe("ToastProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("keeps error toasts visible past 6000ms until dismissed and wraps multi-line messages", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Trigger conflict" }))

    const alert = screen.getByRole("alert")
    expect(alert).toHaveAttribute("aria-live", "assertive")
    expect(alert).toHaveTextContent(ERROR_MESSAGES.CONFLICT)

    const messageEl = screen.getByText(ERROR_MESSAGES.CONFLICT)
    expect(messageEl.className).not.toContain("truncate")
    expect(messageEl.className).toContain("break-words")

    const dismissBtn = screen.getByRole("button", { name: "Dismiss toast" })
    expect(dismissBtn.className).toContain("min-h-11")
    expect(dismissBtn.className).toContain("min-w-11")

    // Must remain visible well past the previous 6000ms timeout
    act(() => {
      vi.advanceTimersByTime(15000)
    })
    expect(screen.getByRole("alert")).toHaveTextContent(ERROR_MESSAGES.CONFLICT)

    // Dismissing removes the toast
    fireEvent.click(dismissBtn)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("renders INVITE_EXHAUSTED error toast without truncation and preserves viewport max-width", () => {
    const { container } = render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Trigger invite exhausted" }))

    const messageEl = screen.getByText(ERROR_MESSAGES.INVITE_EXHAUSTED)
    expect(messageEl.className).not.toContain("truncate")

    const stackContainer = container.querySelector('[aria-atomic="false"]')
    expect(stackContainer?.className).toContain("max-w-[min(92vw,440px)]")
  })

  it("auto-dismisses info and success toasts after 2800ms with polite status semantics", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Trigger success" }))
    fireEvent.click(screen.getByRole("button", { name: "Trigger info" }))

    const successText = screen.getByText("Saved changes")
    const infoText = screen.getByText("Syncing trip")
    const successToast = successText.closest('[role="status"]')
    const infoToast = infoText.closest('[role="status"]')

    expect(successToast).toHaveAttribute("aria-live", "polite")
    expect(infoToast).toHaveAttribute("aria-live", "polite")

    act(() => {
      vi.advanceTimersByTime(2799)
    })
    expect(screen.getByText("Saved changes")).toBeInTheDocument()
    expect(screen.getByText("Syncing trip")).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.queryByText("Saved changes")).not.toBeInTheDocument()
    expect(screen.queryByText("Syncing trip")).not.toBeInTheDocument()
  })
})

describe("Geometry-matched page skeletons", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseTrip.mockReturnValue({
      data: { id: "t1", name: "Goa Trip", status: "active", base_currency: "INR" },
      isLoading: false,
    })
    mockUseTripMembers.mockReturnValue({
      data: [{ user_id: "u1", name: "Arun", role: "owner" }],
      isLoading: false,
      isError: false,
    })
    mockUseExpenses.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseBalances.mockReturnValue({
      data: [{ user_id: "u1", paid_minor: 0, owed_minor: 0, net_minor: 0 }],
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    })
    mockUseActivity.mockReturnValue({
      data: { pages: [[]] },
      isLoading: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    })
  })

  it("renders OverviewSkeleton and ActivityListSkeleton with accessible status roles", () => {
    const { unmount } = render(<OverviewSkeleton />)
    expect(screen.getByRole("status", { name: /Loading trip overview/i })).toBeInTheDocument()
    unmount()

    render(<ActivityListSkeleton />)
    expect(screen.getByRole("status", { name: /Loading activity/i })).toBeInTheDocument()
  })

  it("renders OverviewStatGridSkeleton and OverviewLowerSectionSkeleton with status roles by default", () => {
    render(
      <>
        <OverviewStatGridSkeleton />
        <OverviewLowerSectionSkeleton />
      </>
    )
    expect(screen.getByRole("status", { name: /Loading trip stats/i })).toBeInTheDocument()
    expect(screen.getByRole("status", { name: /Loading trip breakdown/i })).toBeInTheDocument()
  })

  it("ExpensesPage renders ExpenseListSkeleton while loading", () => {
    mockUseExpenses.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    wrap(<ExpensesPage />, "/trips/t1/expenses", "/trips/:tripId/expenses")
    expect(screen.getByRole("status", { name: /Loading expenses/i })).toBeInTheDocument()
  })

  it("TripOverviewPage renders OverviewSkeleton while trip metadata loads", () => {
    mockUseTrip.mockReturnValue({ data: undefined, isLoading: true })
    wrap(<TripOverviewPage />, "/trips/t1", "/trips/:tripId")
    expect(screen.getByRole("status", { name: /Loading trip overview/i })).toBeInTheDocument()
  })

  it("TripOverviewPage renders stat-grid and lower-section skeletons while expensesLoading is true", () => {
    mockUseExpenses.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    wrap(<TripOverviewPage />, "/trips/t1", "/trips/:tripId")

    // Header is visible while expenses load
    expect(screen.getByRole("heading", { name: "Goa Trip" })).toBeInTheDocument()
    // Stat-grid and lower-section skeletons hold layout geometry
    expect(screen.getByRole("status", { name: /Loading trip stats/i })).toBeInTheDocument()
    expect(screen.getByRole("status", { name: /Loading trip breakdown/i })).toBeInTheDocument()
  })

  it("ActivityPage renders ActivityListSkeleton while loading", () => {
    mockUseActivity.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    })
    wrap(<ActivityPage />, "/trips/t1/activity", "/trips/:tripId/activity")
    expect(screen.getByRole("status", { name: /Loading activity/i })).toBeInTheDocument()
  })
})
