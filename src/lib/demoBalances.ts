// Read-only sample balances corresponding to demoExpenses.
export const demoBalances = [
  { user_id: "demo-user", paid_minor: 30000, owed_minor: 14000, sent_minor: 0, received_minor: 5000, net_minor: 11000 },
  { user_id: "demo-sam", paid_minor: 12000, owed_minor: 14000, sent_minor: 0, received_minor: 0, net_minor: -2000 },
  { user_id: "demo-jordan", paid_minor: 0, owed_minor: 14000, sent_minor: 5000, received_minor: 0, net_minor: -9000 },
]
export const demoActivity = [
  { id: 3, trip_id: "demo-trip", actor_user_id: "demo-jordan", action: "settle", entity_type: "settlement", entity_id: "demo-payment-1", created_at: "2026-06-14T10:00:00Z", new_values: { from_user_id: "demo-jordan", to_user_id: "demo-user", amount_minor: 5000 } },
  { id: 2, trip_id: "demo-trip", actor_user_id: "demo-sam", action: "create", entity_type: "expense", entity_id: "demo-expense-dinner", created_at: "2026-06-13T20:00:00Z" },
  { id: 1, trip_id: "demo-trip", actor_user_id: "demo-user", action: "create", entity_type: "expense", entity_id: "demo-expense-stay", created_at: "2026-06-12T12:00:00Z" },
]

export const demoSettlements = [
  { id: "demo-payment-1", trip_id: "demo-trip", from_user_id: "demo-jordan", to_user_id: "demo-user", amount_minor: 5000, payment_method: "Cash", reference: null, note: "Partial payment", settled_at: "2026-06-14T10:00:00Z", created_at: "2026-06-14T10:00:00Z", deleted_at: null },
]
