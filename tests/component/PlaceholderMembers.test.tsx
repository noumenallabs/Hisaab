import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { CreateTripPage } from "@/features/trips/CreateTripPage"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"
import { InviteJoinPage } from "@/features/auth/InviteJoinPage"

const mockNavigate = vi.fn()
vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router")
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

const mockCreateTrip = vi.fn()
const mockJoinByCode = vi.fn()
const mockResolveInvite = vi.fn()
const mockListInvitePlaceholders = vi.fn()
const mockClaimPlaceholderByCode = vi.fn()
const mockListInvites = vi.fn()

vi.mock("@/features/trips/api", () => ({
  fetchTrips: vi.fn().mockResolvedValue([]),
  fetchTrip: vi.fn().mockResolvedValue({
    id: "t_1",
    name: "Goa Trip",
    destination: "Goa",
    base_currency: "INR",
    status: "active",
  }),
  createTrip: (...a: any[]) => mockCreateTrip(...a),
  joinByCode: (...a: any[]) => mockJoinByCode(...a),
  resolveInvite: (...a: any[]) => mockResolveInvite(...a),
  listInvitePlaceholders: (...a: any[]) => mockListInvitePlaceholders(...a),
  claimPlaceholderByCode: (...a: any[]) => mockClaimPlaceholderByCode(...a),
  listInvites: (...a: any[]) => mockListInvites(...a),
  createInvite: vi.fn(),
  revokeInvite: vi.fn(),
}))

const mockAddTripMember = vi.fn()
const mockAttachPlaceholderEmail = vi.fn()
const mockChangeMemberRole = vi.fn()
const mockRemoveMember = vi.fn()

vi.mock("@/features/settings/api", () => ({
  archiveTrip: vi.fn(),
  deleteTrip: vi.fn(),
  markSettled: vi.fn(),
  reopenTrip: vi.fn(),
  removeMember: (...a: any[]) => mockRemoveMember(...a),
  changeMemberRole: (...a: any[]) => mockChangeMemberRole(...a),
  addTripMember: (...a: any[]) => mockAddTripMember(...a),
  attachPlaceholderEmail: (...a: any[]) => mockAttachPlaceholderEmail(...a),
}))

let mockMembersData: any[] = []
vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: {
    all: ["trip_members"],
    list: (id: string) => ["trip_members", id],
  },
  useTripMembers: () => ({
    data: mockMembersData,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

let mockAuthState: any = {
  user: { id: "u_owner", email: "owner@example.com", name: "Owner" },
  isDemo: false,
  signIn: vi.fn(),
  signOut: vi.fn(),
}

vi.mock("@/lib/auth", () => ({
  useAuth: () => mockAuthState,
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ rpc: vi.fn(), auth: { signInWithOtp: vi.fn() } }),
}))

vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => ({ data: false }),
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

function renderWithProviders(ui: React.ReactElement, initialRoute = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialRoute]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe("Name-only placeholder members & claim-on-join", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockListInvites.mockResolvedValue([])
    mockAuthState = {
      user: { id: "u_owner", email: "owner@example.com", name: "Owner" },
      isDemo: false,
      signIn: vi.fn(),
      signOut: vi.fn(),
    }
    mockMembersData = [
      {
        user_id: "u_owner",
        role: "owner",
        name: "Arun Menon",
        email: "owner@example.com",
        avatar_path: null,
        joined_at: "2026-08-01T00:00:00Z",
        is_pending: false,
        is_placeholder: false,
      },
      {
        user_id: "u_placeholder",
        role: "member",
        name: "Priya",
        email: "",
        avatar_path: null,
        joined_at: "2026-08-02T00:00:00Z",
        is_pending: true,
        is_placeholder: true,
      },
      {
        user_id: "u_invited",
        role: "member",
        name: "Dev",
        email: "dev@example.com",
        avatar_path: null,
        joined_at: "2026-08-03T00:00:00Z",
        is_pending: true,
        is_placeholder: false,
      },
    ]
  })

  describe("CreateTripPage inline participant chips", () => {
    it("allows adding multiple name-only chips and submitting without any email", async () => {
      const user = userEvent.setup()
      mockCreateTrip.mockResolvedValue("trip-new-1")

      renderWithProviders(<CreateTripPage />, "/trips/new")

      await user.type(screen.getByPlaceholderText(/Tokyo spring escape/i), "Weekend in Coorg")
      await user.type(screen.getByPlaceholderText(/Tokyo, Japan/i), "Coorg, India")

      const nameInput = screen.getByLabelText("Participant name")
      await user.type(nameInput, "Priya{enter}")
      await user.type(nameInput, "Rohan")
      await user.click(screen.getByRole("button", { name: /Add participant/i }))

      // Verify chips appear with "Name only" indicator
      expect(screen.getByText("Priya")).toBeInTheDocument()
      expect(screen.getByText("Rohan")).toBeInTheDocument()
      expect(screen.getAllByText("Name only")).toHaveLength(2)

      // Add a third participant with email and remove Rohan
      await user.type(nameInput, "Maya")
      await user.type(screen.getByLabelText("Participant email (optional)"), "maya@example.com")
      await user.click(screen.getByRole("button", { name: /Add participant/i }))
      expect(screen.getByText("maya@example.com")).toBeInTheDocument()

      await user.click(screen.getByRole("button", { name: "Remove Rohan" }))
      expect(screen.queryByText("Rohan")).not.toBeInTheDocument()

      await user.click(screen.getByRole("button", { name: /Create trip/i }))

      await waitFor(() => {
        expect(mockCreateTrip).toHaveBeenCalled()
      })
      expect(mockCreateTrip.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          name: "Weekend in Coorg",
          destination: "Coorg, India",
          participants: [
            { name: "Priya" },
            { name: "Maya", email: "maya@example.com" },
          ],
        }),
      )
      expect(mockNavigate).toHaveBeenCalledWith("/trips/trip-new-1")
    })
  })

  describe("TripSettingsPage placeholder management", () => {
    it("distinguishes placeholder, invited, and active members and allows adding name-only members", async () => {
      const user = userEvent.setup()
      mockAddTripMember.mockResolvedValue({ userId: "p_new", name: "Kabir", email: "", isPlaceholder: true })

      renderWithProviders(
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
        </Routes>,
        "/trips/t_1/settings",
      )

      // Distinct badges
      expect(screen.getByText("Placeholder")).toBeInTheDocument()
      expect(screen.getByText("Name-only placeholder")).toBeInTheDocument()
      expect(screen.getByText("Invited")).toBeInTheDocument()

      // Promote to owner is NOT shown for placeholder or invited members
      expect(screen.queryByRole("button", { name: /Promote to owner/i })).not.toBeInTheDocument()

      // Role select is disabled when email is empty
      const roleSelect = screen.getByLabelText(/Member role/i)
      expect(roleSelect).toBeDisabled()

      // Add a name-only placeholder
      await user.type(screen.getByLabelText(/Member name/i), "Kabir")
      await user.click(screen.getByRole("button", { name: /Add member/i }))

      await waitFor(() => {
        expect(mockAddTripMember).toHaveBeenCalledWith("t_1", "", "member", "Kabir")
      })
    })

    it("lets trip owner attach an email to an unclaimed placeholder", async () => {
      const user = userEvent.setup()
      mockAttachPlaceholderEmail.mockResolvedValue({ userId: "u_placeholder", email: "priya@example.com" })

      renderWithProviders(
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
        </Routes>,
        "/trips/t_1/settings",
      )

      await user.click(screen.getByRole("button", { name: "Add email for Priya" }))
      await user.type(screen.getByLabelText("Email address for Priya"), "priya@example.com")
      await user.click(screen.getByRole("button", { name: /Save email/i }))

      await waitFor(() => {
        expect(mockAttachPlaceholderEmail).toHaveBeenCalledWith(
          "t_1",
          "u_placeholder",
          "priya@example.com",
        )
      })
    })
  })

  describe("InviteJoinPage claim-on-join flow", () => {
    it("lists unclaimed placeholders and claims the selected placeholder", async () => {
      const user = userEvent.setup()
      mockResolveInvite.mockResolvedValue({ trip_name: "Goa Trip", destination: "Goa" })
      mockListInvitePlaceholders.mockResolvedValue([
        { user_id: "p_priya", name: "Priya" },
        { user_id: "p_rohan", name: "Rohan" },
      ])
      mockClaimPlaceholderByCode.mockResolvedValue("t_goa")

      renderWithProviders(
        <Routes>
          <Route path="/join/:code" element={<InviteJoinPage />} />
        </Routes>,
        "/join/GOA2026",
      )

      expect(await screen.findByText("Priya")).toBeInTheDocument()
      expect(screen.getByText("Rohan")).toBeInTheDocument()
      expect(screen.getByText("Join as a new member")).toBeInTheDocument()

      // Button disabled until user selects an option
      const submitBtn = screen.getByRole("button", { name: /Join trip/i })
      expect(submitBtn).toBeDisabled()

      await user.click(screen.getByLabelText(/Priya/i))
      const claimBtn = screen.getByRole("button", { name: /Claim & join trip/i })
      expect(claimBtn).toBeEnabled()
      await user.click(claimBtn)

      await waitFor(() => {
        expect(mockClaimPlaceholderByCode).toHaveBeenCalledWith("GOA2026", "p_priya")
      })
      expect(mockNavigate).toHaveBeenCalledWith("/trips/t_goa")
    })

    it("allows joining as a new member when unclaimed placeholders exist", async () => {
      const user = userEvent.setup()
      mockResolveInvite.mockResolvedValue({ trip_name: "Goa Trip", destination: "Goa" })
      mockListInvitePlaceholders.mockResolvedValue([{ user_id: "p_priya", name: "Priya" }])
      mockJoinByCode.mockResolvedValue("t_goa")

      renderWithProviders(
        <Routes>
          <Route path="/join/:code" element={<InviteJoinPage />} />
        </Routes>,
        "/join/GOA2026",
      )

      expect(await screen.findByText("Priya")).toBeInTheDocument()
      await user.click(screen.getByLabelText(/Join as a new member/i))
      await user.click(screen.getByRole("button", { name: /Join trip/i }))

      await waitFor(() => {
        expect(mockJoinByCode).toHaveBeenCalled()
      })
      expect(mockJoinByCode.mock.calls[0][0]).toBe("GOA2026")
      expect(mockClaimPlaceholderByCode).not.toHaveBeenCalled()
      expect(mockNavigate).toHaveBeenCalledWith("/trips/t_goa")
    })

    it("shows a clear error message when claiming fails due to a ledger conflict", async () => {
      const user = userEvent.setup()
      mockResolveInvite.mockResolvedValue({ trip_name: "Goa Trip", destination: "Goa" })
      mockListInvitePlaceholders.mockResolvedValue([{ user_id: "p_priya", name: "Priya" }])
      mockClaimPlaceholderByCode.mockRejectedValue(new Error("CLAIM_CONFLICT_LEDGER"))

      renderWithProviders(
        <Routes>
          <Route path="/join/:code" element={<InviteJoinPage />} />
        </Routes>,
        "/join/GOA2026",
      )

      expect(await screen.findByText("Priya")).toBeInTheDocument()
      await user.click(screen.getByLabelText(/Priya/i))
      await user.click(screen.getByRole("button", { name: /Claim & join trip/i }))

      expect(
        await screen.findByText(/already shares an expense or settlement/i),
      ).toBeInTheDocument()
    })
  })
})
