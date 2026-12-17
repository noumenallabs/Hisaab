import { useQuery } from "@tanstack/react-query"
import { getSupabase } from "@/lib/supabase"
import type { TripRole } from "@/types/database"

export type TripMember = { user_id: string; role: TripRole; name: string; email: string; avatar_path: string | null; joined_at: string; is_pending: boolean | null }

export const tripMembersKeys = {
  all: ["trip_members"] as const,
  list: (tripId: string) => [...tripMembersKeys.all, tripId] as const,
}

export async function fetchTripMembers(tripId: string): Promise<TripMember[]> {
  if (!tripId) return []
  const supabase = getSupabase()
  if (!supabase) {
    const { demoMembers, demoTripId } = await import("@/lib/demo")
    return tripId === demoTripId ? demoMembers.map((member) => ({ ...member, is_pending: false })) : []
  }
  const { data, error } = await supabase.rpc("get_trip_members_list", { p_trip_id: tripId })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error("Invalid member list response")
  return data as unknown as TripMember[]
}

export function useTripMembers(tripId: string) {
  return useQuery({
    queryKey: tripMembersKeys.list(tripId),
    queryFn: () => fetchTripMembers(tripId),
    enabled: !!tripId,
  })
}
