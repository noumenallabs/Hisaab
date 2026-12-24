import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, waitFor, act, renderHook } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { InviteManager } from "@/features/trips/InviteManager"
import { TripOverviewPage } from "@/features/trips/TripOverviewPage"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"
import { JoinTripPage } from "@/features/trips/JoinTripPage"
import { CreateTripPage } from "@/features/trips/CreateTripPage"
import { AppHeader } from "@/components/navigation/AppHeader"
import { useCreateTrip, useJoinTrip } from "@/features/trips/hooks"
import { useSaveExpense, useSoftDelete } from "@/features/expenses/hooks"
import { toUserMessage } from "@/lib/errors"

const mockSignOut = vi.fn()
const mockAuthState: { user: any; session: any; signOut: typeof mockSignOut } = {
  user: { id: "u_owner", name: "Arun Menon", email: "arun@example.com" },
  session: { user: { id: "u_owner" } },
  signOut: mockSignOut,
}

vi.mock("@/lib/auth", () => ({
  useAuth: () => mockAuthState,
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ rpc: vi.fn(), auth: { getSession: vi.fn() } }),
}))

const mockIsAdmin = vi.fn(() => ({ data: true }))
vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => mockIsAdmin(),
}))

const mockListInvites = vi.fn()
const mockCreateInvite = vi.fn()
const mockRevokeInvite = vi.fn()
const mockCreateTrip = vi.fn()
const mockJoinByCode = vi.fn()
const mockFetchTrip = vi.fn()

vi.mock("@/features/trips/api", () => ({
  fetchTrips: vi.fn().mockResolvedValue([]),
  fetchTrip: (...a: any[]) => mockFetchTrip(...a),
  createTrip: (...a: any[]) => mockCreateTrip(...a),
  joinByCode: (...a: any[]) => mockJoinByCode(...a),
  listInvites: (...a: any[]) => mockListInvites(...a),
  createInvite: (...a: any[]) => mockCreateInvite(...a),
  revokeInvite: (...a: any[]) => mockRevokeInvite(...a),
}))

const mockSaveExpense = vi.fn()
const mockSoftDeleteExpense = vi.fn()
const mockFetchExpenses = vi.fn()

vi.mock("@/features/expenses/api", () => ({
  fetchExpenses: (...a: any[]) => mockFetchExpenses(...a),
  fetchExpense: vi.fn().mockResolvedValue(null),
  saveExpense: (...a: any[]) => mockSaveExpense(...a),
  softDeleteExpense: (...a: any[]) => mockSoftDeleteExpense(...a),
  restoreExpense: vi.fn(),
}))

const mockMembers = vi.fn()
vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: { list: (id: string) => ["tripMembers", id] },
  useTripMembers: () => mockMembers(),
}))

const mockBalances = vi.fn()
vi.mock("@/features/balances/hooks", () => ({
  useBalances: () => mockBalances(),
}))

const mockArchiveTrip = vi.fn()
const mockDeleteTrip = vi.fn()
const mockMarkSettled = vi.fn()
const mockReopenTrip = vi.fn()
const mockRemoveMember = vi.fn()
const mockChangeMemberRole = vi.fn()
const mockAddTripMember = vi.fn()

vi.mock("@/features/settings/api", () => ({
  archiveTrip: (...a: any[]) => mockArchiveTrip(...a),
  deleteTrip: (...a: any[]) => mockDeleteTrip(...a),
  markSettled: (...a: any[]) => mockMarkSettled(...a),
  reopenTrip: (...a: any[]) => mockReopenTrip(...a),
  removeMember: (...a: any[]) => mockRemoveMember(...a),
  changeMemberRole: (...a: any[]) => mockChangeMemberRole(...a),
  addTripMember: (...a: any[]) => mockAddTripMember(...a),
}))

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    value: online,
    configurable: true,
    writable: true,
  })
  act(() => {
    window.dispatchEvent(new Event(online ? "online" : "offline"))
  })
}

function makeWrapper(initialEntries = ["/"]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )
  }
}

function deferred<T = void>() {
  let resolve!: (v: T | PromiseLike<T>) => void
  let reject!: (reason?: any) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe("Offline guards, invite fixes, settings confirmation & pending states", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setOnline(true)
    mockAuthState.user = { id: "u_owner", name: "Arun Menon", email: "arun@example.com" }
    mockAuthState.session = { user: { id: "u_owner" } }
    mockSignOut.mockResolvedValue(undefined)
    mockIsAdmin.mockReturnValue({ data: true })
    mockListInvites.mockResolvedValue([])
    mockCreateInvite.mockResolvedValue([{ id: "i1", code: "CODE1234" }])
    mockRevokeInvite.mockResolvedValue(undefined)
    mockFetchTrip.mockResolvedValue({
      id: "t1",
      name: "Goa Trip",
      destination: "Goa",
      start_date: "2026-08-20",
      end_date: "2026-08-25",
      base_currency: "INR",
      status: "active",
      created_by: "u_owner",
    })
    mockFetchExpenses.mockResolvedValue([])
    mockMembers.mockReturnValue({
      data: [
        { user_id: "u_owner", name: "Arun Menon", email: "arun@example.com", role: "owner" },
        { user_id: "u_member", name: "Sneha Rao", email: "sneha@example.com", role: "member" },
      ],
      isLoading: false,
      isError: false,
    })
    mockBalances.mockReturnValue({ data: [], isLoading: false, isError: false, isFetching: false, refetch: vi.fn() })
  })

  afterEach(() => {
    setOnline(true)
  })

  describe("InviteTravelerModal", () => {
    it("does not auto-create invite on open and never loops when createInvite fails", async () => {
      mockListInvites.mockResolvedValue([])
      mockCreateInvite.mockRejectedValue(new Error("PERMISSION_DENIED"))
      const user = userEvent.setup()

      render(
        <InviteTravelerModal open onClose={vi.fn()} tripId="t1" tripName="Goa Trip" />,
        { wrapper: makeWrapper() },
      )

      const generateBtn = await screen.findByRole("button", { name: /Generate Invite Code/i })
      expect(mockCreateInvite).not.toHaveBeenCalled()

      await user.click(generateBtn)

      await waitFor(() => expect(mockCreateInvite).toHaveBeenCalledTimes(1))
      const alerts = await screen.findAllByRole("alert")
      expect(alerts.some((el) => /permission/i.test(el.textContent ?? ""))).toBe(true)
      expect(screen.getByRole("button", { name: /^Retry$/i })).toBeInTheDocument()

      // Wait briefly to ensure no retry loop occurs
      await new Promise((r) => setTimeout(r, 80))
      expect(mockCreateInvite).toHaveBeenCalledTimes(1)
    })

    it("shows inline error and manual retry when listInvites fails", async () => {
      mockListInvites.mockRejectedValueOnce(new Error("Network error"))
      mockListInvites.mockResolvedValueOnce([
        { id: "inv1", code: "GOA2026", is_active: true, expires_at: "2027-01-01T00:00:00Z", use_count: 0, max_uses: null },
      ])
      const user = userEvent.setup()

      render(
        <InviteTravelerModal open onClose={vi.fn()} tripId="t1" tripName="Goa Trip" />,
        { wrapper: makeWrapper() },
      )

      expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load invites/i)
      expect(mockCreateInvite).not.toHaveBeenCalled()

      await user.click(screen.getByRole("button", { name: /^Retry$/i }))
      expect(await screen.findByText("GOA2026")).toBeInTheDocument()
    })

    it("disables Generate Invite Code and explains writes are paused when offline", async () => {
      setOnline(false)
      mockListInvites.mockResolvedValue([])

      render(
        <InviteTravelerModal open onClose={vi.fn()} tripId="t1" tripName="Goa Trip" />,
        { wrapper: makeWrapper() },
      )

      const generateBtn = await screen.findByRole("button", { name: /Generate Invite Code/i })
      expect(generateBtn).toBeDisabled()
      expect(screen.getByText(/offline — writes are paused/i)).toBeInTheDocument()
    })
  })

  describe("TripOverviewPage owner-only invite visibility", () => {
    it("hides header Invite and empty-state Invite travelers buttons for non-owners", async () => {
      mockAuthState.user = { id: "u_member", name: "Sneha Rao", email: "sneha@example.com" }
      render(
        <Routes>
          <Route path="/trips/:tripId" element={<TripOverviewPage />} />
        </Routes>,
        { wrapper: makeWrapper(["/trips/t1"]) },
      )

      expect(await screen.findByRole("heading", { name: "Goa Trip" })).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Invite traveler/i })).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Invite travelers/i })).not.toBeInTheDocument()
    })

    it("shows header Invite and empty-state Invite travelers buttons for owners", async () => {
      mockAuthState.user = { id: "u_owner", name: "Arun Menon", email: "arun@example.com" }
      render(
        <Routes>
          <Route path="/trips/:tripId" element={<TripOverviewPage />} />
        </Routes>,
        { wrapper: makeWrapper(["/trips/t1"]) },
      )

      expect(await screen.findByRole("heading", { name: "Goa Trip" })).toBeInTheDocument()
      expect(screen.getByRole("button", { name: /^Invite traveler$/i })).toBeInTheDocument()
      expect(screen.getByRole("button", { name: /Invite travelers/i })).toBeInTheDocument()
    })
  })

  describe("TripSettingsPage confirmation, pending states, and offline guards", () => {
    it("opens ConfirmDialog before archiving and handles pending and error state", async () => {
      const d = deferred<void>()
      mockArchiveTrip.mockReturnValueOnce(d.promise)
      const user = userEvent.setup()

      render(
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
        </Routes>,
        { wrapper: makeWrapper(["/trips/t1/settings"]) },
      )

      const archiveBtn = await screen.findByRole("button", { name: /Archive trip/i })
      await user.click(archiveBtn)

      expect(mockArchiveTrip).not.toHaveBeenCalled()
      expect(await screen.findByRole("dialog")).toBeInTheDocument()
      expect(screen.getByText(/permanent and makes this trip read-only/i)).toBeInTheDocument()

      const confirmBtns = screen.getAllByRole("button", { name: /Archive trip/i })
      const dialogConfirmBtn = confirmBtns[confirmBtns.length - 1]
      await user.click(dialogConfirmBtn)

      expect(mockArchiveTrip).toHaveBeenCalledWith("t1")
      const archivingBtns = screen.getAllByRole("button", { name: /Archiving…/i })
      expect(archivingBtns.length).toBeGreaterThanOrEqual(1)
      for (const btn of archivingBtns) {
        expect(btn).toBeDisabled()
      }
      expect(screen.getByRole("button", { name: /Cancel/i })).toBeDisabled()

      await act(async () => {
        d.reject(new Error("TRIP_NOT_ACTIVE"))
      })

      expect(await screen.findByRole("dialog")).toBeInTheDocument()
      expect(screen.getAllByRole("alert").some((el) => /isn't active/i.test(el.textContent ?? ""))).toBe(true)
    })

    it("tracks pending state for changeMemberRole, markSettled, reopenTrip, and deleteTrip ConfirmDialog", async () => {
      const roleDeferred = deferred<void>()
      const settleDeferred = deferred<void>()
      const deleteDeferred = deferred<void>()
      mockChangeMemberRole.mockReturnValueOnce(roleDeferred.promise)
      mockMarkSettled.mockReturnValueOnce(settleDeferred.promise)
      mockDeleteTrip.mockReturnValueOnce(deleteDeferred.promise)
      const user = userEvent.setup()

      render(
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
          <Route path="/trips" element={<div>Trips Home</div>} />
        </Routes>,
        { wrapper: makeWrapper(["/trips/t1/settings"]) },
      )

      const promoteBtn = await screen.findByRole("button", { name: /Promote to owner/i })
      await user.click(promoteBtn)
      expect(promoteBtn).toBeDisabled()
      expect(promoteBtn).toHaveTextContent(/Updating…/i)

      await act(async () => {
        roleDeferred.resolve()
      })
      await waitFor(() => expect(promoteBtn).not.toBeDisabled())

      const settleBtn = screen.getByRole("button", { name: /Mark settled/i })
      await user.click(settleBtn)
      expect(settleBtn).toBeDisabled()
      expect(settleBtn).toHaveTextContent(/Marking settled…/i)

      await act(async () => {
        settleDeferred.resolve()
      })
      await waitFor(() => expect(settleBtn).not.toBeDisabled())

      await user.click(screen.getByRole("button", { name: /Delete trip/i }))
      expect(await screen.findByRole("dialog")).toBeInTheDocument()

      const confirmDeleteBtn = screen.getByRole("button", { name: /^Confirm$/i })
      await user.click(confirmDeleteBtn)
      expect(screen.getByRole("button", { name: /Deleting…/i })).toBeDisabled()
      expect(screen.getByRole("button", { name: /Cancel/i })).toBeDisabled()

      await act(async () => {
        deleteDeferred.resolve()
      })
      expect(await screen.findByText("Trips Home")).toBeInTheDocument()
    })

    it("tracks pending state for reopenTrip on settled trips", async () => {
      mockFetchTrip.mockResolvedValue({
        id: "t1",
        name: "Goa Trip",
        destination: "Goa",
        start_date: "2026-08-20",
        end_date: "2026-08-25",
        base_currency: "INR",
        status: "settled",
        created_by: "u_owner",
      })
      const reopenDeferred = deferred<void>()
      mockReopenTrip.mockReturnValueOnce(reopenDeferred.promise)
      const user = userEvent.setup()

      render(
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
        </Routes>,
        { wrapper: makeWrapper(["/trips/t1/settings"]) },
      )

      const reopenBtn = await screen.findByRole("button", { name: /Reopen trip/i })
      await user.click(reopenBtn)
      expect(reopenBtn).toBeDisabled()
      expect(reopenBtn).toHaveTextContent(/Reopening…/i)

      await act(async () => {
        reopenDeferred.resolve()
      })
      await waitFor(() => expect(reopenBtn).not.toBeDisabled())
    })

    it("disables settings write controls when offline", async () => {
      setOnline(false)

      render(
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
        </Routes>,
        { wrapper: makeWrapper(["/trips/t1/settings"]) },
      )

      expect(await screen.findByRole("button", { name: /Mark settled/i })).toBeDisabled()
      expect(screen.getByRole("button", { name: /Archive trip/i })).toBeDisabled()
      expect(screen.getByRole("button", { name: /Delete trip/i })).toBeDisabled()
      expect(screen.getByRole("button", { name: /Promote to owner/i })).toBeDisabled()
    })
  })

  describe("JoinTripPage", () => {
    it("disables submit button with pending label during submission", async () => {
      const d = deferred<string>()
      mockJoinByCode.mockReturnValueOnce(d.promise)
      const user = userEvent.setup()

      render(
        <Routes>
          <Route path="/join/:code" element={<JoinTripPage />} />
          <Route path="/trips/:tripId" element={<div>Joined Trip</div>} />
        </Routes>,
        { wrapper: makeWrapper(["/join/GOA2026"]) },
      )

      const submitBtn = screen.getByRole("button", { name: /Join trip/i })
      await user.click(submitBtn)

      expect(submitBtn).toBeDisabled()
      expect(submitBtn).toHaveTextContent(/Joining…/i)

      await act(async () => {
        d.resolve("t1")
      })
      expect(await screen.findByText("Joined Trip")).toBeInTheDocument()
    })

    it("disables submit button when offline", () => {
      setOnline(false)
      render(
        <Routes>
          <Route path="/join/:code" element={<JoinTripPage />} />
        </Routes>,
        { wrapper: makeWrapper(["/join/GOA2026"]) },
      )

      expect(screen.getByRole("button", { name: /Join trip/i })).toBeDisabled()
    })
  })

  describe("AppHeader sign-out", () => {
    it("disables sign-out while running and shows error toast without navigating on failure", async () => {
      const d = deferred<void>()
      mockSignOut.mockReturnValueOnce(d.promise)
      const user = userEvent.setup()

      render(
        <Routes>
          <Route path="/trips" element={<AppHeader />} />
          <Route path="/sign-in" element={<div>Sign In Page</div>} />
        </Routes>,
        { wrapper: makeWrapper(["/trips"]) },
      )

      const signOutBtn = screen.getByRole("button", { name: /Sign out/i })
      await user.click(signOutBtn)
      expect(signOutBtn).toBeDisabled()

      await act(async () => {
        d.reject(new Error("Network down"))
      })

      expect(await screen.findByRole("alert")).toHaveTextContent(/Network down/i)
      expect(screen.queryByText("Sign In Page")).not.toBeInTheDocument()
      expect(signOutBtn).not.toBeDisabled()
    })
  })

  describe("Centralized offline mutation hooks & forms", () => {
    it("blocks useCreateTrip, useJoinTrip, useSaveExpense, and useSoftDelete when offline", async () => {
      setOnline(false)
      const wrapper = makeWrapper()

      const { result: createTripHook } = renderHook(() => useCreateTrip(), { wrapper })
      await expect(
        createTripHook.current.mutateAsync({
          name: "Test",
          destination: "Goa",
          start_date: "2026-08-20",
          end_date: "2026-08-25",
          base_currency: "INR",
        }),
      ).rejects.toThrow(/OFFLINE:/)
      expect(mockCreateTrip).not.toHaveBeenCalled()

      const { result: joinHook } = renderHook(() => useJoinTrip(), { wrapper })
      let caughtJoin: unknown
      try {
        await joinHook.current.mutateAsync("GOA2026")
      } catch (e) {
        caughtJoin = e
      }
      expect(toUserMessage(caughtJoin)).toBe("You're offline — that action isn't available right now.")
      expect(mockJoinByCode).not.toHaveBeenCalled()

      const { result: saveHook } = renderHook(() => useSaveExpense("t1"), { wrapper })
      await expect(saveHook.current.mutateAsync({} as any)).rejects.toThrow(/OFFLINE:/)
      expect(mockSaveExpense).not.toHaveBeenCalled()

      const { result: deleteHook } = renderHook(() => useSoftDelete("t1"), { wrapper })
      await expect(deleteHook.current.mutateAsync({ id: "e1", req: "r1" })).rejects.toThrow(/OFFLINE:/)
      expect(mockSoftDeleteExpense).not.toHaveBeenCalled()
    })

    it("disables InviteManager and CreateTripPage write buttons when offline", async () => {
      setOnline(false)
      mockListInvites.mockResolvedValue([
        { id: "i1", code: "ACTIVE12", is_active: true, expires_at: "2027-01-01T00:00:00Z", use_count: 0, max_uses: null, revoked_at: null },
      ])

      const { unmount } = render(<InviteManager tripId="t1" />, { wrapper: makeWrapper() })
      expect((await screen.findAllByText("ACTIVE12")).length).toBeGreaterThan(0)
      expect(screen.getByRole("button", { name: /Generate new/i })).toBeDisabled()
      expect(screen.getByRole("button", { name: /Revoke/i })).toBeDisabled()
      unmount()

      render(<CreateTripPage />, { wrapper: makeWrapper() })
      expect(screen.getByRole("button", { name: /Create trip/i })).toBeDisabled()
    })
  })
})
