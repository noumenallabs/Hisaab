import { describe, it, expect, vi, beforeEach } from "vitest"
import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { InviteJoinPage } from "@/features/auth/InviteJoinPage"
import { TripsPage } from "@/features/trips/TripsPage"
import { ThemeProvider } from "@/lib/theme"

const mockUseAuth = vi.fn()
const mockResolveInvite = vi.fn()
const mockJoinMutateAsync = vi.fn()
const mockUseTripsQuery = vi.fn()

vi.mock("@/lib/auth", () => ({
  useAuth: () => mockUseAuth(),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => null,
}))

vi.mock("@/features/trips/api", () => ({
  resolveInvite: (code: string) => mockResolveInvite(code),
}))

vi.mock("@/features/trips/hooks", () => ({
  useJoinTrip: () => ({ mutateAsync: mockJoinMutateAsync }),
  useTripsQuery: () => mockUseTripsQuery(),
}))

function renderWithProviders(ui: React.ReactElement, initialEntries = ["/join"]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

describe("InviteJoinPage and TripsPage join flow", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockResolveInvite.mockImplementation(async (code: string) =>
      code.trim().toUpperCase() === "LISBON24"
        ? { trip_name: "Lisbon Long Weekend", destination: "Lisbon, Portugal" }
        : null
    )
    mockJoinMutateAsync.mockResolvedValue("trip-123")
    mockUseTripsQuery.mockReturnValue({
      data: [
        {
          id: "demo-trip",
          name: "Lisbon Long Weekend",
          destination: "Lisbon, Portugal",
          status: "active",
          base_currency: "EUR",
          memberCount: 3,
          role: "owner",
        },
      ],
      isLoading: false,
      error: null,
    })
  })

  it("signed-out visit to /join renders AuthShell with guest tabs and no All trips link", () => {
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      isDemo: true,
      signIn: vi.fn(),
      signOut: vi.fn(),
    })

    renderWithProviders(
      <Routes>
        <Route path="/join" element={<InviteJoinPage />} />
      </Routes>,
      ["/join"]
    )

    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Sign Up" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Join by Code" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /all trips/i })).not.toBeInTheDocument()
    const linksToTrips = screen.getAllByRole("link").filter((el) => el.getAttribute("href") === "/trips")
    expect(linksToTrips).toHaveLength(0)
  })

  it("signed-in visit to /join/:code renders AppHeader, hides auth tabs, previews invite, and joins trip", async () => {
    const user = userEvent.setup()
    mockUseAuth.mockReturnValue({
      user: { id: "u_1", name: "Alex Morgan", email: "alex@example.com" },
      loading: false,
      isDemo: false,
      signIn: vi.fn(),
      signOut: vi.fn(),
    })

    renderWithProviders(
      <Routes>
        <Route path="/join/:code" element={<InviteJoinPage />} />
        <Route path="/trips/:tripId" element={<div>Joined trip view</div>} />
      </Routes>,
      ["/join/LISBON24"]
    )

    expect(screen.getByRole("link", { name: "Hissaab home" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "View profile" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /back to all trips/i })).toHaveAttribute("href", "/trips")
    expect(screen.queryByRole("link", { name: "Sign In" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Sign Up" })).not.toBeInTheDocument()

    expect(await screen.findByText("Lisbon Long Weekend")).toBeInTheDocument()
    expect(screen.getByText("Lisbon, Portugal")).toBeInTheDocument()

    const submitBtn = screen.getByRole("button", { name: "Join trip" })
    await waitFor(() => expect(submitBtn).toBeEnabled())
    await user.click(submitBtn)

    expect(mockJoinMutateAsync).toHaveBeenCalledWith("LISBON24")
    expect(await screen.findByText("Joined trip view")).toBeInTheDocument()
  })

  it("clicking Join trip on TripsPage opens Join Trip modal, previews valid code, and navigates on submit", async () => {
    const user = userEvent.setup()
    mockUseAuth.mockReturnValue({
      user: { id: "u_1", name: "Alex Morgan", email: "alex@example.com" },
      loading: false,
      isDemo: false,
      signIn: vi.fn(),
      signOut: vi.fn(),
    })

    renderWithProviders(
      <Routes>
        <Route path="/trips" element={<TripsPage />} />
        <Route path="/trips/:tripId" element={<div>Trip detail page</div>} />
      </Routes>,
      ["/trips"]
    )

    const joinTripButton = screen.getByRole("button", { name: /join trip/i })
    await user.click(joinTripButton)

    const dialog = screen.getByRole("dialog", { name: "Join a trip" })
    expect(dialog).toBeInTheDocument()

    const input = screen.getByLabelText("Invite code")
    await user.type(input, "LISBON24")

    await waitFor(() => {
      expect(mockResolveInvite).toHaveBeenCalledWith("LISBON24")
    })
    expect(await screen.findByText("Lisbon, Portugal")).toBeInTheDocument()

    const submitBtn = within(dialog).getByRole("button", { name: "Join trip" })
    await waitFor(() => expect(submitBtn).toBeEnabled())
    await user.click(submitBtn)

    expect(mockJoinMutateAsync).toHaveBeenCalledWith("LISBON24")
    expect(await screen.findByText("Trip detail page")).toBeInTheDocument()
  })

  it("closes Join Trip modal on Escape", async () => {
    const user = userEvent.setup()
    mockUseAuth.mockReturnValue({
      user: { id: "u_1", name: "Alex Morgan", email: "alex@example.com" },
      loading: false,
      isDemo: false,
      signIn: vi.fn(),
      signOut: vi.fn(),
    })

    renderWithProviders(
      <Routes>
        <Route path="/trips" element={<TripsPage />} />
      </Routes>,
      ["/trips"]
    )

    await user.click(screen.getByRole("button", { name: /join trip/i }))
    expect(screen.getByRole("dialog", { name: "Join a trip" })).toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog", { name: "Join a trip" })).not.toBeInTheDocument()
  })
})
