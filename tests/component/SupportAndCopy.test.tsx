import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  MemoryRouter,
  Route,
  Routes,
  createMemoryRouter,
  RouterProvider,
} from "react-router"
import { getSupportConfig, getSupportLink } from "@/lib/env"
import {
  ErrorBoundary,
  RouteErrorBoundary,
  formatErrorDiagnostics,
} from "@/app/errors/ErrorBoundary"
import { ProfilePage } from "@/features/profile/ProfilePage"
import { InviteTravelerModal } from "@/features/trips/InviteTravelerModal"
import { ExpensesPage } from "@/features/expenses/ExpensesPage"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { ThemeProvider } from "@/lib/theme"

const mockListInvites = vi.fn()
const mockCreateInvite = vi.fn()
vi.mock("@/features/trips/api", () => ({
  listInvites: (...args: unknown[]) => mockListInvites(...args),
  createInvite: (...args: unknown[]) => mockCreateInvite(...args),
}))

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Asha", email: "asha@example.com" },
    signOut: vi.fn(),
  }),
}))

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => null,
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({
    data: [
      {
        id: "e1",
        description: "Airport taxi",
        notes: "Shared cab from terminal",
        category: "transport",
        amount_minor: 120000,
        expense_date: "2026-08-20",
        expense_payers: [{ user_id: "u1" }],
        expense_splits: [{ user_id: "u1" }],
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({
    data: { id: "t1", name: "Goa Getaway", status: "active", base_currency: "INR" },
  }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [{ user_id: "u1", name: "Asha", role: "owner" }],
  }),
}))

function freshClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function ThrowingChild({ error }: { error: Error }): never {
  throw error
}

describe("Support config helpers (src/lib/env.ts)", () => {
  it("validates HTTPS support URL and mailto fallback", () => {
    expect(
      getSupportLink({ VITE_SUPPORT_URL: "https://help.hissaab.app/support" }),
    ).toBe("https://help.hissaab.app/support")

    expect(
      getSupportLink({ VITE_SUPPORT_EMAIL: "support@hissaab.app" }),
    ).toBe("mailto:support@hissaab.app")

    expect(
      getSupportLink({
        VITE_SUPPORT_URL: "https://help.hissaab.app",
        VITE_SUPPORT_EMAIL: "support@hissaab.app",
      }),
    ).toBe("https://help.hissaab.app")
  })

  it("rejects non-HTTPS URLs and invalid emails", () => {
    expect(
      getSupportConfig({
        VITE_SUPPORT_URL: "http://insecure.example.com",
        VITE_SUPPORT_EMAIL: "not-an-email",
      }),
    ).toEqual({ url: null, email: null, href: null })

    expect(
      getSupportLink({
        VITE_SUPPORT_URL: "javascript:alert(1)",
      }),
    ).toBeNull()

    expect(
      getSupportLink({
        VITE_SUPPORT_URL: "   ",
        VITE_SUPPORT_EMAIL: "",
      }),
    ).toBeNull()
  })
})

describe("ErrorBoundary and RouteErrorBoundary support actions", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.unstubAllEnvs()
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
    vi.unstubAllEnvs()
  })

  it("omits external support link when unconfigured and copies sanitized diagnostics", async () => {
    vi.stubEnv("VITE_SUPPORT_URL", "")
    vi.stubEnv("VITE_SUPPORT_EMAIL", "")

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      writable: true,
      configurable: true,
    })
    window.history.pushState({}, "", "/trips/t1/expenses?access_token=secret123#hash_secret")

    const err = new TypeError(
      "Request failed with Bearer supersecrettoken123 and token=abc999\n    at secretStack (/app/src/foo.ts:10:2)",
    )

    render(
      <MemoryRouter>
        <ErrorBoundary>
          <ThrowingChild error={err} />
        </ErrorBoundary>
      </MemoryRouter>,
    )

    expect(screen.getByRole("alert")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Contact support/i })).not.toBeInTheDocument()

    const user = userEvent.setup()
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      writable: true,
      configurable: true,
    })
    await user.click(screen.getByRole("button", { name: /Copy error details/i }))

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const copied = writeText.mock.calls[0][0] as string
    expect(copied).toContain("Error: TypeError")
    expect(copied).toContain("Route: /trips/t1/expenses")
    expect(copied).toContain("Timestamp: ")
    expect(copied).not.toContain("supersecrettoken123")
    expect(copied).not.toContain("abc999")
    expect(copied).not.toContain("secret123")
    expect(copied).not.toContain("hash_secret")
    expect(copied).not.toContain("secretStack")
    expect(screen.getByRole("button", { name: /Copied error details/i })).toBeInTheDocument()
  })

  it("renders HTTPS support link in ErrorBoundary when VITE_SUPPORT_URL is configured", () => {
    vi.stubEnv("VITE_SUPPORT_URL", "https://support.hissaab.app")

    render(
      <MemoryRouter>
        <ErrorBoundary>
          <ThrowingChild error={new Error("Boom")} />
        </ErrorBoundary>
      </MemoryRouter>,
    )

    const link = screen.getByRole("link", { name: /Contact support/i })
    expect(link).toHaveAttribute("href", "https://support.hissaab.app")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer")
  })

  it("renders mailto support link in RouteErrorBoundary and falls back to textarea copy when clipboard is unavailable", async () => {
    vi.stubEnv("VITE_SUPPORT_URL", "")
    vi.stubEnv("VITE_SUPPORT_EMAIL", "help@hissaab.app")

    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      writable: true,
      configurable: true,
    })
    const execCommandSpy = vi.fn().mockReturnValue(true)
    document.execCommand = execCommandSpy

    const router = createMemoryRouter(
      [
        {
          path: "/boom",
          element: <ThrowingChild error={new Error("Route exploded")} />,
          errorElement: <RouteErrorBoundary />,
        },
        { path: "/trips", element: <div>Trips</div> },
      ],
      { initialEntries: ["/boom"] },
    )

    render(<RouterProvider router={router} />)

    const supportLink = await screen.findByRole("link", { name: /Contact support/i })
    expect(supportLink).toHaveAttribute("href", "mailto:help@hissaab.app")
    expect(supportLink).not.toHaveAttribute("target")

    const user = userEvent.setup()
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      writable: true,
      configurable: true,
    })
    await user.click(screen.getByRole("button", { name: /Copy error details/i }))

    await waitFor(() => expect(execCommandSpy).toHaveBeenCalledWith("copy"))
    expect(screen.getByRole("button", { name: /Copied error details/i })).toBeInTheDocument()
  })

  it("redacts JWT tokens in formatErrorDiagnostics", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123signature"
    const formatted = formatErrorDiagnostics(new Error(`Invalid session ${jwt}`))
    expect(formatted).not.toContain(jwt)
    expect(formatted).toContain("[redacted]")
  })
})

describe("ProfilePage Help & Support card", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("renders configured support URL and email", () => {
    vi.stubEnv("VITE_SUPPORT_URL", "https://help.hissaab.app")
    vi.stubEnv("VITE_SUPPORT_EMAIL", "support@hissaab.app")

    render(
      <ThemeProvider>
        <QueryClientProvider client={freshClient()}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>,
    )

    expect(screen.getByRole("heading", { name: /Help & Support/i })).toBeInTheDocument()
    const urlLink = screen.getByRole("link", { name: /Contact support/i })
    expect(urlLink).toHaveAttribute("href", "https://help.hissaab.app")
    const emailLink = screen.getByRole("link", { name: /support@hissaab\.app/i })
    expect(emailLink).toHaveAttribute("href", "mailto:support@hissaab.app")
  })

  it("omits external support links when neither env var is configured", () => {
    vi.stubEnv("VITE_SUPPORT_URL", "")
    vi.stubEnv("VITE_SUPPORT_EMAIL", "")

    render(
      <ThemeProvider>
        <QueryClientProvider client={freshClient()}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>,
    )

    expect(screen.getByRole("heading", { name: /Help & Support/i })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Contact support/i })).not.toBeInTheDocument()
  })
})

describe("InviteTravelerModal WhatsApp branding", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("uses Hissaab instead of SplitPurse in WhatsApp invite message", async () => {
    mockListInvites.mockResolvedValue([
      {
        id: "inv1",
        code: "GOA2026XYZ",
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ])
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null)

    render(
      <ToastProvider>
        <QueryClientProvider client={freshClient()}>
          <InviteTravelerModal
            open
            onClose={vi.fn()}
            tripId="t1"
            tripName="Goa Getaway"
          />
        </QueryClientProvider>
      </ToastProvider>,
    )

    const shareBtn = await screen.findByRole("button", { name: /Share via WhatsApp/i })
    const user = userEvent.setup()
    await user.click(shareBtn)

    expect(openSpy).toHaveBeenCalledTimes(1)
    const waUrl = openSpy.mock.calls[0][0] as string
    const decoded = decodeURIComponent(waUrl)
    expect(decoded).toContain("Hissaab")
    expect(decoded).not.toContain("SplitPurse")
    expect(decoded).toContain("GOA2026XYZ")

    openSpy.mockRestore()
  })
})

describe("ExpensesPage search placeholder", () => {
  it("matches searched fields (description and notes) without mentioning items", () => {
    render(
      <QueryClientProvider client={freshClient()}>
        <MemoryRouter initialEntries={["/trips/t1/expenses"]}>
          <Routes>
            <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const input = screen.getByPlaceholderText("Search description or notes...")
    expect(input).toBeInTheDocument()
    expect(input).not.toHaveAttribute(
      "placeholder",
      expect.stringContaining("items"),
    )
  })
})
