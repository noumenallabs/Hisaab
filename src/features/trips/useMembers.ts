import { useQuery } from "@tanstack/react-query"
import { getSupabase } from "@/lib/supabase"
import type { TripRole } from "@/types/database"

export type TripMember = {
  user_id: string
  role: TripRole
  name: string
  email: string
  avatar_path: string | null
  joined_at: string
  is_pending: boolean | null
  upi_vpa?: string | null
  venmo_handle?: string | null
  paypal_handle?: string | null
}

export const tripMembersKeys = {
  all: ["trip_members"] as const,
  list: (tripId: string) => [...tripMembersKeys.all, tripId] as const,
}

export function useTripMembers(tripId: string) {
  const supabase = getSupabase()
  return useQuery({
    queryKey: tripMembersKeys.list(tripId),
    queryFn: async () => {
      if (!tripId) return [] as TripMember[]
      if (!supabase) {
        const { demoMembers, demoTripId } = await import("@/lib/demo")
        return tripId === demoTripId ? demoMembers.map((member) => ({ ...member, is_pending: false })) : []
      }
      const { data, error } = await supabase.rpc("get_trip_members_list", { p_trip_id: tripId })
      if (error) throw error
      if (!Array.isArray(data)) throw new Error("Invalid member list response")
      return data as unknown as TripMember[]
    },
    enabled: !!tripId,
  })
}
