import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { getSupabase } from "@/lib/supabase"
import { validateReturnTo } from "@/app/routes"
export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const [error, setError] = useState("")
  const ret = validateReturnTo(search.get("returnTo"))
  useEffect(() => {
    const client = getSupabase()
    if (!client) { setError("Sign-in is unavailable in demo mode."); return }
    client.auth.getSession().then(({ data, error }) => {
      if (error || !data.session) setError(error?.message ?? "This sign-in link is invalid or expired. Request a new one.")
      else navigate(ret, { replace: true })
    })
  }, [navigate, ret])
  return <main className="grid min-h-[100dvh] place-items-center bg-canvas p-6"><div>{error ? <><p role="alert">{error}</p><Link to={ret} className="text-brand underline">Return</Link></> : <p>Completing sign-in…</p>}</div></main>
}
