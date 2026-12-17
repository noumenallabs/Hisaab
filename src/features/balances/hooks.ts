import { useQuery } from "@tanstack/react-query"
import { getSupabase } from "@/lib/supabase"
import { demoTripId } from "@/lib/demo"
import { demoBalances, demoSettlements } from "@/lib/demoBalances"

export async function fetchBalances(tripId: string) {
  const supabase = getSupabase()
  if (!supabase && tripId === demoTripId) return demoBalances
  if (!supabase) throw new Error("Balances are unavailable without a connection.")
  const { data, error } = await supabase.rpc("get_trip_balances", { p_trip_id: tripId })
  if (error) throw error
  return data ?? []
}

export async function fetchSettlements(tripId: string) {
  const supabase = getSupabase()
  if (!supabase && tripId === demoTripId) return demoSettlements
  if (!supabase) throw new Error("Payment history is unavailable without a connection.")
  const { data, error } = await supabase.from("settlements").select("*").eq("trip_id", tripId).is("deleted_at", null).order("settled_at", { ascending: false })
  if (error) throw error
  return data ?? []
}

export function useBalances(tripId: string) {
  return useQuery({
    queryKey: ["balances", tripId],
    queryFn: () => fetchBalances(tripId),
    enabled: !!tripId,
  })
}

export function useSettlements(tripId: string) {
  return useQuery({
    queryKey: ["settlements", tripId],
    queryFn: () => fetchSettlements(tripId),
    enabled: !!tripId,
  })
}
