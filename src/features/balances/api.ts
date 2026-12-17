import { getSupabase } from "@/lib/supabase"

export async function voidSettlement(settlementId: string, requestId: string) {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Payments cannot be voided in demo mode.")
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("You're offline — that action isn't available right now.")
  }
  const { error } = await supabase.rpc("void_settlement", {
    p_settlement_id: settlementId,
    p_request_id: requestId,
  })
  if (error) throw error
}
