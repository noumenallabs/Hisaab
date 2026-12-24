import { getSupabase } from "@/lib/supabase"
export type Trip = {
  id: string; name: string; destination: string; start_date: string; end_date: string; base_currency: string; status: "active" | "settled" | "archived"
  created_by: string; memberCount?: number; role?: string; total?: number
}
export async function fetchTrips(): Promise<Trip[]> {
  const supabase = getSupabase()
  if (!supabase) {
    const { demoTrip } = await import("@/lib/demo")
    return [demoTrip]
  }
  const { data, error } = await supabase.from("trips").select("*").order("created_at", { ascending: false })
  if (error) throw error
  return (data ?? []) as Trip[]
}
export async function fetchTrip(id: string): Promise<Trip | null> {
  const supabase = getSupabase()
  if (!supabase) {
    const { demoTrip, demoTripId } = await import("@/lib/demo")
    return id === demoTripId ? demoTrip : null
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const { data, error } = await supabase.rpc("get_trip_details", { p_trip_id: id })
  if (error) throw error
  return (Array.isArray(data) ? data[0] : data) as unknown as Trip | null
}
export async function createTrip(input: { name: string; destination: string; start_date: string; end_date: string; base_currency: string; invitee_emails?: string[] }): Promise<string> {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Creating trips is unavailable in the read-only sample.")
  const { data, error } = await supabase.rpc("create_trip", { p_name: input.name, p_destination: input.destination, p_start_date: input.start_date, p_end_date: input.end_date, p_base_currency: input.base_currency, p_invitee_emails: input.invitee_emails ?? [] })
  if (error) throw error
  return data as string
}
export async function joinByCode(code: string): Promise<string> {
  const supabase = getSupabase()
  if (!supabase) {
    const { demoInviteCode, demoTripId } = await import("@/lib/demo")
    if (code.trim().toUpperCase() === demoInviteCode) return demoTripId
    throw new Error("Invalid sample invite code.")
  }
  const { data, error } = await supabase.rpc("join_trip_by_code", { p_code: code.trim().toUpperCase() })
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
  if (!supabase) {
    const { demoInviteCode, demoTrip } = await import("@/lib/demo")
    return code.trim().toUpperCase() === demoInviteCode ? { trip_name: demoTrip.name, destination: demoTrip.destination } : null
  }
  const { data, error } = await supabase.rpc("resolve_invite_code", { p_code: code.trim().toUpperCase() })
  if (error) throw error
  return (Array.isArray(data) ? data[0] : data) ?? null
}
