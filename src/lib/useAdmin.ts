import { useQuery } from "@tanstack/react-query"
import { getSupabase } from "./supabase"
import { useAuth } from "./auth"
export function useIsAdmin() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ["isAdmin", user?.id],
    queryFn: async () => {
      const client = getSupabase()
      if (!client || !user) return false
      const { data, error } = await client.from("profiles").select("is_platform_admin").eq("id", user.id).maybeSingle()
      if (error) throw error
      return !!data?.is_platform_admin
    },
    enabled: !!user,
    staleTime: 60_000,
  })
}
export function isAdminEmail(_email: string): boolean { return false }
