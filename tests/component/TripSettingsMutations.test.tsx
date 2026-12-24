import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, within, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"

const mockGetSupabase = vi.fn()
vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockGetSupabase(),
}))

const mockUseTrip = vi.fn()
vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { all: ["trips"], detail: (id: string) => ["trips", id] },
  useTrip: (...args: unknown[]) => mockUseTrip(...args),
}))

const mockUseTripMembers = vi.fn()
vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: { list: (id: string) => ["trip_members", id] },
  useTripMembers: (...args: unknown[]) => mockUseTripMembers(...args),
}))

const mockToast = vi.fn()
vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: mockToast }),
}))

const mockUseIsAdmin = vi.fn()
vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => mockUseIsAdmin(),
}))

const mockUseAuth = vi.fn()
vi.mock("@/lib/auth", () => ({
  useAuth: () => mockUseAuth(),
}))

const mockUseOnline = vi.fn()
vi.mock("@/lib/network", () => ({
  useOnline: () => mockUseOnline(),
}))

vi.mock("@/features/trips/InviteManager", () => ({
  InviteManager: () => <div data-testid="invite-manager">Invites</div>,
}))

const mockArchiveTrip = vi.fn()
const mockDeleteTrip = vi.fn()
const mockMarkSettled = vi.fn()
const mockReopenTrip = vi.fn()
const mockRemoveMember = vi.fn()
const mockChangeMemberRole = vi.fn()
const mockAddTripMember = vi.fn()

vi.mock("@/features/settings/api", () => ({
  archiveTrip: (...args: unknown[]) => mockArchiveTrip(...args),
  deleteTrip: (...args: unknown[]) => mockDeleteTrip(...args),
  markSettled: (...args: unknown[]) => mockMarkSettled(...args),
  reopenTrip: (...args: unknown[]) => mockReopenTrip(...args),
  removeMember: (...args: unknown[]) => mockRemoveMember(...args),
  changeMemberRole: (...args: unknown[]) => mockChangeMemberRole(...args),
  addTripMember: (...args: unknown[]) => mockAddTripMember(...args),
}))

function createDeferred<T = void>() {
  let resolve!: (val: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const defaultMembers = [
  { user_id: "u_owner", name: "Alex Morgan", email: "alex@example.com", role: "owner" },
  { user_id: "u_member", name: "Sam Rivera", email: "sam@example.com", role: "member" },
]

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/trips/t_lisbon/settings"]}>
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
          <Route path="/trips" element={<div>Trips Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("TripSettingsPage lifecycle mutation guards and error states", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSupabase.mockReturnValue({ rpc: vi.fn() })
    mockUseTrip.mockReturnValue({
      data: {
        id: "t_lisbon",
        name: "Lisbon Long Weekend",
        destination: "Lisbon, Portugal",
        base_currency: "EUR",
        status: "active",
      },
    })
    mockUseTripMembers.mockReturnValue({
      data: defaultMembers,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    mockUseIsAdmin.mockReturnValue({ data: true })
    mockUseAuth.mockReturnValue({ user: { id: "u_owner", email: "alex@example.com" } })
    mockUseOnline.mockReturnValue(true)
    mockArchiveTrip.mockResolvedValue(undefined)
    mockDeleteTrip.mockResolvedValue(undefined)
    mockMarkSettled.mockResolvedValue(undefined)
    mockReopenTrip.mockResolvedValue(undefined)
    mockChangeMemberRole.mockResolvedValue(undefined)
  })

  it("opens ConfirmDialog before archiving and does not call archiveTrip until confirmed", async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole("button", { name: "Archive trip" }))
    expect(mockArchiveTrip).not.toHaveBeenCalled()

    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText("Archive trip?")).toBeInTheDocument()
    expect(within(dialog).getByText(/read-only mode/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/cannot be undone/i)).toBeInTheDocument()

    // Canceling closes without calling archiveTrip
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(mockArchiveTrip).not.toHaveBeenCalled()

    // Re-open and confirm
    await user.click(screen.getByRole("button", { name: "Archive trip" }))
    const dialog2 = screen.getByRole("dialog")
    await user.click(within(dialog2).getByRole("button", { name: "Archive trip" }))

    await waitFor(() => {
      expect(mockArchiveTrip).toHaveBeenCalledTimes(1)
      expect(mockArchiveTrip).toHaveBeenCalledWith("t_lisbon")
    })
  })

  it("keeps Archive trip dialog open with inline error on failure", async () => {
    const user = userEvent.setup()
    mockArchiveTrip.mockRejectedValueOnce(new Error("PGRST301 permission denied"))
    renderPage()

    await user.click(screen.getByRole("button", { name: "Archive trip" }))
    const dialog = screen.getByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Archive trip" }))

    await waitFor(() => {
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Something went wrong. Please try again.",
      )
    })
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(mockToast).toHaveBeenCalledWith("Something went wrong. Please try again.", "error")
  })

  it("fires only one RPC when Mark settled is double-clicked while pending", async () => {
    const user = userEvent.setup()
    const deferred = createDeferred()
    mockMarkSettled.mockReturnValueOnce(deferred.promise)
    renderPage()

    const btn = screen.getByRole("button", { name: "Mark settled" })
    await user.dblClick(btn)

    expect(mockMarkSettled).toHaveBeenCalledTimes(1)
    expect(btn).toBeDisabled()
    expect(screen.getByRole("button", { name: "Archive trip" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Promote to owner" })).toBeDisabled()

    deferred.resolve()
    await waitFor(() => {
      expect(btn).toBeEnabled()
    })
  })

  it("fires only one RPC when Reopen trip is double-clicked while pending", async () => {
    const user = userEvent.setup()
    const deferred = createDeferred()
    mockUseTrip.mockReturnValue({
      data: {
        id: "t_lisbon",
        name: "Lisbon Long Weekend",
        destination: "Lisbon, Portugal",
        base_currency: "EUR",
        status: "settled",
      },
    })
    mockReopenTrip.mockReturnValueOnce(deferred.promise)
    renderPage()

    const btn = screen.getByRole("button", { name: "Reopen trip" })
    await user.dblClick(btn)

    expect(mockReopenTrip).toHaveBeenCalledTimes(1)
    expect(btn).toBeDisabled()

    deferred.resolve()
    await waitFor(() => {
      expect(btn).toBeEnabled()
    })
  })

  it("fires only one RPC when member role toggle is double-clicked while pending", async () => {
    const user = userEvent.setup()
    const deferred = createDeferred()
    mockChangeMemberRole.mockReturnValueOnce(deferred.promise)
    renderPage()

    const btn = screen.getByRole("button", { name: "Promote to owner" })
    await user.dblClick(btn)

    expect(mockChangeMemberRole).toHaveBeenCalledTimes(1)
    expect(btn).toBeDisabled()

    deferred.resolve()
    await waitFor(() => {
      expect(btn).toBeEnabled()
    })
  })

  it("disables all trip lifecycle and member buttons when offline", () => {
    mockUseOnline.mockReturnValue(false)
    renderPage()

    expect(screen.getByRole("button", { name: "Mark settled" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Archive trip" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Delete trip" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Promote to owner" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Change to member" })).toBeDisabled()
  })

  it("renders ErrorState with Retry calling refetchMembers when useTripMembers errors", async () => {
    const user = userEvent.setup()
    const refetchMembers = vi.fn()
    mockUseTripMembers.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: refetchMembers,
    })
    renderPage()

    expect(screen.queryByText(/Loading members/i)).not.toBeInTheDocument()
    const alert = screen.getByRole("alert")
    expect(within(alert).getByText(/Could not load trip members/i)).toBeInTheDocument()

    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    expect(refetchMembers).toHaveBeenCalledTimes(1)
  })

  it("keeps delete ConfirmDialog open with toUserMessage alert and error toast when deleteTrip fails", async () => {
    const user = userEvent.setup()
    mockDeleteTrip.mockRejectedValueOnce(new Error("PERMISSION_DENIED: not admin"))
    renderPage()

    await user.click(screen.getByRole("button", { name: "Delete trip" }))
    const dialog = screen.getByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }))

    await waitFor(() => {
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "You don't have permission for that action.",
      )
    })
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(mockToast).toHaveBeenCalledWith(
      "You don't have permission for that action.",
      "error",
    )
  })

  it("preserves demo mode notice when getSupabase returns null", () => {
    mockGetSupabase.mockReturnValue(null)
    renderPage()

    expect(screen.getByText(/Demo mode — membership controls are disabled/i)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Archive trip" })).not.toBeInTheDocument()
  })
})
