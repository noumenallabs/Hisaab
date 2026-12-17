export const demoInviteCode = "LISBON24"
export const demoTripId = "demo-trip"
export const demoTrip = { id: demoTripId, name: "Lisbon Long Weekend", destination: "Lisbon, Portugal", start_date: "2026-06-12", end_date: "2026-06-15", base_currency: "EUR", status: "active" as const, created_by: "demo-user", memberCount: 3, role: "owner", total: 42000 }
export const demoMembers = [
  { user_id: "demo-user", role: "owner" as const, name: "Alex Morgan", email: "alex@example.com", avatar_path: null, joined_at: "2026-05-01T00:00:00Z", upi_vpa: null, venmo_handle: "alex-morgan", paypal_handle: "alexmorgan" },
  { user_id: "demo-sam", role: "member" as const, name: "Sam Rivera", email: "sam@example.com", avatar_path: null, joined_at: "2026-05-02T00:00:00Z", upi_vpa: null, venmo_handle: null, paypal_handle: null },
  { user_id: "demo-jordan", role: "member" as const, name: "Jordan Lee", email: "jordan@example.com", avatar_path: null, joined_at: "2026-05-03T00:00:00Z", upi_vpa: null, venmo_handle: null, paypal_handle: null },
]
