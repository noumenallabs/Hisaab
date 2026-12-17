import { getSupabase } from "@/lib/supabase"
import { demoTrip, demoTripId, demoInviteCode } from "@/lib/demo"
export type Trip = {
  id: string; name: string; destination: string; start_date: string; end_date: string; base_currency: string; status: "active" | "settled" | "archived"
  created_by: string; memberCount?: number; role?: string; total?: number
}
export async function fetchTrips(): Promise<Trip[]> {
  const supabase = getSupabase()
  if (!supabase) return [demoTrip]
  const { data, error } = await supabase.from("trips").select("*").order("created_at", { ascending: false })
  if (error) throw error
  return (data ?? []) as Trip[]
}
export async function fetchTrip(id: string): Promise<Trip | null> {
  const supabase = getSupabase()
  if (!supabase) return id === demoTripId ? demoTrip : null
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const { data, error } = await supabase.rpc("get_trip_details", { p_trip_id: id })
  if (error) throw error
  return (Array.isArray(data) ? data[0] : data) as unknown as Trip | null
}
export type TripParticipantPayload = { name: string; email?: string }
export type InvitePlaceholder = { user_id: string; name: string }

export async function createTrip(input: {
  name: string
  destination: string
  start_date: string
  end_date: string
  base_currency: string
  invitee_emails?: string[]
  participants?: TripParticipantPayload[]
}): Promise<string> {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Creating trips is unavailable in the read-only sample.")
  const participants = (input.participants ?? []).map((p) => ({
    name: p.name.trim(),
    ...(p.email && p.email.trim() ? { email: p.email.trim().toLowerCase() } : {}),
  }))
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: input.name,
    p_destination: input.destination,
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_base_currency: input.base_currency,
    p_invitee_emails: input.invitee_emails ?? [],
    ...(participants.length > 0 ? { p_participants: participants } : {}),
  })
  if (error) throw error
  return data as string
}
export async function joinByCode(code: string): Promise<string> {
  const supabase = getSupabase()
  if (!supabase) {
    if (code.trim().toUpperCase() === demoInviteCode) return demoTripId
    throw new Error("Invalid sample invite code.")
  }
  const { data, error } = await supabase.rpc("join_trip_by_code", { p_code: code.trim().toUpperCase() })
  if (error) throw error
  return data as string
}
export async function listInvitePlaceholders(code: string): Promise<InvitePlaceholder[]> {
  const supabase = getSupabase()
  if (!supabase) return []
  const { data, error } = await supabase.rpc("list_invite_placeholders", { p_code: code.trim().toUpperCase() })
  if (error) throw error
  return (Array.isArray(data) ? data : []) as InvitePlaceholder[]
}
export async function claimPlaceholderByCode(code: string, placeholderUserId: string): Promise<string> {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Claiming placeholders is unavailable in the read-only sample.")
  const { data, error } = await supabase.rpc("claim_placeholder_by_code", {
    p_code: code.trim().toUpperCase(),
    p_placeholder_user_id: placeholderUserId,
  })
  if (error) throw error
  return data as string
}
export type TripInvite = { id: string; code: string; created_at: string; expires_at: string; max_uses: number | null; use_count: number; revoked_at: string | null; is_active: boolean }
export async function listInvites(tripId: string): Promise<TripInvite[]> {
  const supabase = getSupabase()
  if (!supabase) return []
  const { data, error } = await supabase.rpc("list_trip_invites", { p_trip_id: tripId })
  if (error) throw error
  return (data as TripInvite[]) ?? []
}
export async function createInvite(tripId: string, expiresInDays = 30, maxUses: number | null = null) {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Invites are unavailable in the read-only sample.")
  const { data, error } = await supabase.rpc("create_trip_invite", { p_trip_id: tripId, p_expires_in_days: expiresInDays, p_max_uses: maxUses })
  if (error) throw error
  return data
}
export async function revokeInvite(inviteId: string) {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Invites are unavailable in the read-only sample.")
  const { error } = await supabase.rpc("revoke_trip_invite", { p_invite_id: inviteId })
  if (error) throw error
}
export async function resolveInvite(code: string): Promise<{ trip_name: string; destination: string } | null> {
  const supabase = getSupabase()
  if (!supabase) return code.trim().toUpperCase() === demoInviteCode ? { trip_name: demoTrip.name, destination: demoTrip.destination } : null
  const { data, error } = await supabase.rpc("resolve_invite_code", { p_code: code.trim().toUpperCase() })
  if (error) throw error
  return (Array.isArray(data) ? data[0] : data) ?? null
}
