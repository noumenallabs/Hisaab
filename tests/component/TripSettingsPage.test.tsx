import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TripSettingsPage } from "@/features/settings/TripSettingsPage"

const mockUpdateTrip = vi.fn()
const mockRemoveMember = vi.fn()
const mockToast = vi.fn()

let mockSupabase: unknown = { rpc: vi.fn() }
let mockOnline = true
let mockUser = { id: "u_owner", email: "owner@example.com", name: "Owner User" }
let mockTrip = {
  id: "t_1",
  name: "Goa Getaway",
  destination: "Goa, India",
  start_date: "2026-06-01",
  end_date: "2026-06-05",
  base_currency: "INR",
  status: "active" as "active" | "settled" | "archived",
}
let mockMembers = [
  {
    user_id: "u_owner",
    role: "owner" as const,
    name: "Owner User",
    email: "owner@example.com",
    avatar_path: null,
    joined_at: "2026-05-01T00:00:00Z",
    is_pending: false,
  },
  {
    user_id: "u_member",
    role: "member" as const,
    name: "Member User",
    email: "member@example.com",
    avatar_path: null,
    joined_at: "2026-05-02T00:00:00Z",
    is_pending: false,
  },
]
let mockExpenses: Array<{ id: string }> = []

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => mockSupabase,
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => mockOnline,
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mockUser }),
}))

vi.mock("@/lib/useAdmin", () => ({
  useIsAdmin: () => ({ data: false }),
}))

vi.mock("@/components/feedback/ToastProvider", () => ({
  useToast: () => ({ toast: mockToast }),
}))

vi.mock("@/features/trips/InviteManager", () => ({
  InviteManager: () => <div data-testid="invite-manager">Invites</div>,
}))

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { all: ["trips"] },
  useTrip: () => ({ data: mockTrip }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  tripMembersKeys: { list: (id: string) => ["trip_members", id] },
  useTripMembers: () => ({
    data: mockMembers,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({
    data: mockExpenses,
    isLoading: false,
  }),
}))

vi.mock("@/features/settings/api", () => ({
  updateTrip: (...args: unknown[]) => mockUpdateTrip(...args),
  removeMember: (...args: unknown[]) => mockRemoveMember(...args),
  archiveTrip: vi.fn(),
  deleteTrip: vi.fn(),
  markSettled: vi.fn(),
  reopenTrip: vi.fn(),
  changeMemberRole: vi.fn(),
  addTripMember: vi.fn(),
}))

function renderSettings(initialPath = "/trips/t_1/settings") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/trips/:tripId/settings" element={<TripSettingsPage />} />
          <Route path="/trips" element={<div data-testid="trips-page">All trips</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("TripSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabase = { rpc: vi.fn() }
    mockOnline = true
    mockUser = { id: "u_owner", email: "owner@example.com", name: "Owner User" }
    mockTrip = {
      id: "t_1",
      name: "Goa Getaway",
      destination: "Goa, India",
      start_date: "2026-06-01",
      end_date: "2026-06-05",
      base_currency: "INR",
      status: "active",
    }
    mockExpenses = []
    mockUpdateTrip.mockResolvedValue(undefined)
    mockRemoveMember.mockResolvedValue(undefined)
  })

  describe("Owner trip details editor", () => {
    it("allows owner to edit name, destination, dates, and base currency when zero expenses exist", async () => {
      const user = userEvent.setup()
      renderSettings()

      const nameInput = screen.getByLabelText("Trip name")
      const destInput = screen.getByLabelText("Destination")
      const startInput = screen.getByLabelText("Start date")
      const endInput = screen.getByLabelText("End date")
      const currencySelect = screen.getByLabelText("Base currency")
      const saveBtn = screen.getByRole("button", { name: "Save changes" })

      expect(nameInput).toHaveValue("Goa Getaway")
      expect(destInput).toHaveValue("Goa, India")
      expect(startInput).toHaveValue("2026-06-01")
      expect(endInput).toHaveValue("2026-06-05")
      expect(currencySelect).toHaveValue("INR")
      expect(currencySelect).not.toBeDisabled()
      expect(saveBtn).toBeDisabled()

      // All 7 currencies from CURRENCY_DECIMALS are available
      const options = within(currencySelect).getAllByRole("option")
      expect(options.map((o) => (o as HTMLOptionElement).value)).toEqual([
        "JPY",
        "INR",
        "USD",
        "EUR",
        "GBP",
        "AED",
        "SGD",
      ])

      await user.clear(nameInput)
      await user.type(nameInput, "Tokyo Autumn")
      await user.clear(destInput)
      await user.type(destInput, "Tokyo, Japan")
      await user.clear(startInput)
      await user.type(startInput, "2026-10-10")
      await user.clear(endInput)
      await user.type(endInput, "2026-10-18")
      await user.selectOptions(currencySelect, "JPY")

      expect(saveBtn).toBeEnabled()
      await user.click(saveBtn)

      await waitFor(() => {
        expect(mockUpdateTrip).toHaveBeenCalledWith("t_1", {
          name: "Tokyo Autumn",
          destination: "Tokyo, Japan",
          start_date: "2026-10-10",
          end_date: "2026-10-18",
          base_currency: "JPY",
        })
      })
      expect(mockToast).toHaveBeenCalledWith("Trip details updated", "success")
    })

    it("validates end date >= start date using tripSchema", async () => {
      const user = userEvent.setup()
      renderSettings()

      const endInput = screen.getByLabelText("End date")
      await user.clear(endInput)
      await user.type(endInput, "2026-05-01")

      expect(
        await screen.findByText("End date must be on or after start"),
      ).toBeInTheDocument()

      await user.click(screen.getByRole("button", { name: "Save changes" }))
      expect(mockUpdateTrip).not.toHaveBeenCalled()
    })

    it("locks base currency with helper text when expenses exist and omits base_currency from patch", async () => {
      const user = userEvent.setup()
      mockExpenses = [{ id: "exp_1" }]
      renderSettings()

      const currencySelect = screen.getByLabelText("Base currency")
      expect(currencySelect).toBeDisabled()
      expect(
        screen.getByText(/currency cannot be changed once expenses exist/i),
      ).toBeInTheDocument()

      const nameInput = screen.getByLabelText("Trip name")
      await user.clear(nameInput)
      await user.type(nameInput, "Goa Updated")
      await user.click(screen.getByRole("button", { name: "Save changes" }))

      await waitFor(() => {
        expect(mockUpdateTrip).toHaveBeenCalledWith("t_1", {
          name: "Goa Updated",
          destination: "Goa, India",
          start_date: "2026-06-01",
          end_date: "2026-06-05",
        })
      })
    })

    it("disables the edit form in demo mode, offline mode, and archived trips", () => {
      mockSupabase = null
      const { unmount } = renderSettings()
      expect(screen.getByLabelText("Trip name")).toBeDisabled()
      expect(screen.getByLabelText("Base currency")).toBeDisabled()
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
      unmount()

      mockSupabase = { rpc: vi.fn() }
      mockOnline = false
      const { unmount: unmountOffline } = renderSettings()
      expect(screen.getByLabelText("Trip name")).toBeDisabled()
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
      unmountOffline()

      mockOnline = true
      mockTrip = { ...mockTrip, status: "archived" }
      renderSettings()
      expect(screen.getByLabelText("Trip name")).toBeDisabled()
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
    })
  })

  describe("Non-owner self-leave", () => {
    beforeEach(() => {
      mockUser = { id: "u_member", email: "member@example.com", name: "Member User" }
    })

    it("hides the edit form and lets a non-owner leave an active trip and redirect to /trips", async () => {
      const user = userEvent.setup()
      renderSettings()

      expect(screen.queryByLabelText("Edit trip details")).not.toBeInTheDocument()
      const leaveBtn = screen.getByRole("button", { name: "Leave trip" })
      expect(leaveBtn).toBeEnabled()

      await user.click(leaveBtn)
      const dialog = screen.getByRole("dialog")
      expect(within(dialog).getByText("Leave trip?")).toBeInTheDocument()

      await user.click(within(dialog).getByRole("button", { name: "Leave trip" }))

      await waitFor(() => {
        expect(mockRemoveMember).toHaveBeenCalledWith("t_1", "u_member")
      })
      expect(await screen.findByTestId("trips-page")).toBeInTheDocument()
    })

    it("lets a non-owner leave a settled trip", async () => {
      const user = userEvent.setup()
      mockTrip = { ...mockTrip, status: "settled" }
      renderSettings()

      await user.click(screen.getByRole("button", { name: "Leave trip" }))
      const dialog = screen.getByRole("dialog")
      await user.click(within(dialog).getByRole("button", { name: "Leave trip" }))

      await waitFor(() => {
        expect(mockRemoveMember).toHaveBeenCalledWith("t_1", "u_member")
      })
      expect(await screen.findByTestId("trips-page")).toBeInTheDocument()
    })

    it("hides Leave trip on archived trips", () => {
      mockTrip = { ...mockTrip, status: "archived" }
      renderSettings()
      expect(screen.queryByRole("button", { name: "Leave trip" })).not.toBeInTheDocument()
    })

    it("displays MEMBER_HAS_BALANCE error in ConfirmDialog and stays on settings page", async () => {
      const user = userEvent.setup()
      mockRemoveMember.mockRejectedValueOnce(new Error("MEMBER_HAS_BALANCE"))
      renderSettings()

      await user.click(screen.getByRole("button", { name: "Leave trip" }))
      const dialog = screen.getByRole("dialog")
      await user.click(within(dialog).getByRole("button", { name: "Leave trip" }))

      expect(
        await within(dialog).findByText(
          "That member still has a balance and can't be removed.",
        ),
      ).toBeInTheDocument()
      expect(screen.queryByTestId("trips-page")).not.toBeInTheDocument()
    })
  })
})
