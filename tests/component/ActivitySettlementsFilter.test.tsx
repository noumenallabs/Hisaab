import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { MemoryRouter, Routes, Route } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ActivityPage } from "@/features/activity/ActivityPage"

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ from: vi.fn() }),
}))

vi.mock("@/features/trips/hooks", () => ({
  useTrip: () => ({ data: { id: "t_1", name: "Goa", base_currency: "INR" } }),
}))

vi.mock("@/features/trips/useMembers", () => ({
  useTripMembers: () => ({
    data: [
      { user_id: "u_1", name: "Alice" },
      { user_id: "u_2", name: "Bob" },
    ],
  }),
}))

vi.mock("@/features/expenses/hooks", () => ({
  useExpenses: () => ({ data: [] }),
}))

vi.mock("@/features/activity/hooks", () => ({
  useActivity: () => ({
    isLoading: false,
    isError: false,
    hasNextPage: false,
    data: {
      pages: [
        [
          {
            id: "act_settle",
            action: "settle",
            entity_type: "settlement",
            entity_id: "s_1",
            actor_user_id: "u_1",
            created_at: "2026-04-02T10:00:00Z",
            new_values: { fromUserId: "u_2", toUserId: "u_1", amountMinor: 50000 },
            changed_fields: ["amount_minor"],
          },
          {
            id: "act_void",
            action: "soft_delete",
            entity_type: "settlement",
            entity_id: "s_1",
            actor_user_id: "u_1",
            created_at: "2026-04-02T10:05:00Z",
            new_values: { from_user_id: "u_2", to_user_id: "u_1", amount_minor: 50000 },
            changed_fields: ["deleted_at"],
          },
          {
            id: "act_exp_del",
            action: "soft_delete",
            entity_type: "expense",
            entity_id: "e_1",
            actor_user_id: "u_2",
            created_at: "2026-04-02T10:10:00Z",
            new_values: { description: "Snacks" },
            changed_fields: ["deleted_at"],
          },
        ],
      ],
    },
  }),
}))

describe("ActivityPage settlements filter", () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })

  it("shows both recorded and voided settlements under Settlements and excludes voided settlements from Expenses", () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/trips/t_1/activity"]}>
          <Routes>
            <Route path="/trips/:tripId/activity" element={<ActivityPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "settlements" }))
    expect(screen.getByText(/Bob paid ₹500\.00 to Alice/)).toBeInTheDocument()
    expect(screen.getByText(/Alice voided ₹500\.00 payment from Bob to Alice/)).toBeInTheDocument()
    expect(screen.queryByText(/deleted "Snacks"/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "expenses" }))
    expect(screen.getByText(/Bob deleted "Snacks"/)).toBeInTheDocument()
    expect(screen.queryByText(/Alice voided ₹500\.00 payment from Bob to Alice/)).not.toBeInTheDocument()
  })
})
