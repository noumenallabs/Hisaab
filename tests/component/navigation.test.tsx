import { describe, it, expect, vi, beforeEach } from "vitest"
import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AppHeader } from "@/components/navigation/AppHeader"
import { AuthShell } from "@/components/navigation/AuthShell"
import { TripNavigation } from "@/components/navigation/TripNavigation"
import { TripLayout } from "@/layouts/TripLayout"
import { ThemeProvider } from "@/lib/theme"

const mockSignOut = vi.fn()
const mockUseAuth = vi.fn()

vi.mock("@/lib/auth", () => ({
  useAuth: () => mockUseAuth(),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => null,
}))

vi.mock("@/lib/network", () => ({
  useOnline: () => true,
}))

vi.mock("@/features/trips/hooks", () => ({
  tripKeys: { all: ["trips"], detail: (id: string) => ["trips", id] },
  useTrip: () => ({
    data: {
      id: "demo-trip",
      name: "Lisbon Long Weekend",
      destination: "Lisbon, Portugal",
      status: "active",
      start_date: "2026-06-12",
      end_date: "2026-06-15",
      base_currency: "EUR",
      created_by: "u_1",
    },
    isError: false,
  }),
}))

describe("navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSignOut.mockResolvedValue(undefined)
    mockUseAuth.mockReturnValue({
      user: { id: "u_1", name: "Arun", email: "a@b.com" },
      signOut: mockSignOut,
      loading: false,
      isDemo: true,
    })
  })

  it("AppHeader renders Hissaab and user", () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <AppHeader />
        </MemoryRouter>
      </ThemeProvider>
    )
    expect(screen.getByText("Hissaab")).toBeInTheDocument()
    expect(screen.getByText("Arun")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "View profile" })).toHaveAttribute("href", "/profile")
    expect(screen.getByRole("button", { name: /switch to (dark|light) theme/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument()
  })

  it("TripNavigation renders tabs and active", () => {
    render(
      <MemoryRouter initialEntries={["/trips/t1"]}>
        <TripNavigation tripId="t1" base="/trips/t1" />
      </MemoryRouter>
    )
    expect(screen.getByText("Overview")).toBeInTheDocument()
    expect(screen.getByText("Expenses")).toBeInTheDocument()
    expect(screen.getByText("Balances")).toBeInTheDocument()
    expect(screen.getByText("Activity")).toBeInTheDocument()
    expect(screen.getByText("Settings")).toBeInTheDocument()
  })

  it("AuthShell hides All trips and links logo to /sign-in when signed out", () => {
    mockUseAuth.mockReturnValue({ user: null, signOut: mockSignOut, loading: false, isDemo: true })
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/sign-in"]}>
          <AuthShell title="Sign in">
            <div>Form body</div>
          </AuthShell>
        </MemoryRouter>
      </ThemeProvider>
    )

    expect(screen.queryByRole("link", { name: /all trips/i })).not.toBeInTheDocument()
    const logoLink = screen.getByRole("link", { name: "Hissaab home" })
    expect(logoLink).toHaveAttribute("href", "/sign-in")
    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Sign Up" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Join by Code" })).toBeInTheDocument()
    const linksToTrips = screen.getAllByRole("link").filter((el) => el.getAttribute("href") === "/trips")
    expect(linksToTrips).toHaveLength(0)
  })

  it("AuthShell shows All trips and links logo to /trips when signed in", () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/reset-password"]}>
          <AuthShell title="Reset password" showTabs={false}>
            <div>Reset form</div>
          </AuthShell>
        </MemoryRouter>
      </ThemeProvider>
    )

    expect(screen.getByRole("link", { name: /all trips/i })).toHaveAttribute("href", "/trips")
    expect(screen.getByRole("link", { name: "Hissaab home" })).toHaveAttribute("href", "/trips")
  })

  it("TripLayout renders theme toggle, profile link, and sign-out button alongside sync status", async () => {
    const user = userEvent.setup()
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <MemoryRouter initialEntries={["/trips/demo-trip"]}>
            <Routes>
              <Route path="/trips/:tripId" element={<TripLayout />}>
                <Route index element={<div>Trip overview</div>} />
              </Route>
              <Route path="/sign-in" element={<div>Signed out page</div>} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>
    )

    expect(screen.getByText("Demo mode")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /switch to (dark|light) theme/i })).toBeInTheDocument()
    const profileLink = screen.getByRole("link", { name: "View profile" })
    expect(profileLink).toHaveAttribute("href", "/profile")
    expect(profileLink).toHaveTextContent("Arun")

    const signOutBtn = screen.getByRole("button", { name: "Sign out" })
    await user.click(signOutBtn)
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(await screen.findByText("Signed out page")).toBeInTheDocument()
  })
})
