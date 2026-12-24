import { useEffect, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { useAuth } from "@/lib/auth"
import { getSupabase } from "@/lib/supabase"
import { resolveInvite } from "@/features/trips/api"
import { useJoinTrip } from "@/features/trips/hooks"
import { demoTripId, demoInviteCode, demoMembers } from "@/lib/demo"
import { AuthShell } from "@/components/navigation/AuthShell"

export function InviteJoinPage() {
  const { code: paramCode } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const { user, isDemo, signIn, signOut } = useAuth()
  const [code, setCode] = useState(paramCode ?? search.get("code") ?? "")
  const [email, setEmail] = useState(search.get("email") ?? user?.email ?? "")
  const [info, setInfo] = useState<{ trip_name: string; destination: string } | null>(null)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [lookup, setLookup] = useState<"incomplete" | "checking" | "valid" | "invalid" | "unavailable">("incomplete")
  const join = useJoinTrip()
  const [checkedCode, setCheckedCode] = useState("")
  const [lookupAttempt, setLookupAttempt] = useState(0)
  const invitedEmail = search.get("email")?.trim().toLowerCase()
  const mismatch = !!(user && invitedEmail && user.email.toLowerCase() !== invitedEmail)
  useEffect(() => {
    let active = true
    setInfo(null)
    setCheckedCode("")
    setError("")
    if (code.trim().length < 4) { setLookup("incomplete"); return }
    setLookup("checking")
    const timer = setTimeout(() => {
      resolveInvite(code).then(result => {
        if (!active) return
        setInfo(result)
        setCheckedCode(code.trim().toUpperCase())
        setLookup(result ? "valid" : "invalid")
      }).catch(() => { if (active) setLookup("unavailable") })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [code, lookupAttempt])
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setPending(true)
    try {
      const cleanCode = code.trim().toUpperCase()
      if (lookup !== "valid" || checkedCode !== cleanCode) throw new Error("Check the invite code before continuing.")
      if (isDemo) {
        if (cleanCode !== demoInviteCode) throw new Error("Invalid sample invite code.")
        await signIn(demoMembers[0].email, "")
        navigate(`/trips/${demoTripId}`)
      } else if (mismatch) {
        throw new Error(`This invitation is for ${invitedEmail}. Sign out and use that account.`)
      } else if (user) {
        navigate(`/trips/${await join.mutateAsync(cleanCode)}`)
      } else {
        const target = `/join/${encodeURIComponent(cleanCode)}${invitedEmail ? `?email=${encodeURIComponent(invitedEmail)}` : ""}`
        const { error: authError } = await getSupabase()!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback?returnTo=${encodeURIComponent(target)}` } })
        if (authError) throw authError
        setSent(true)
      }
    } catch (e: any) {
      const message = String(e.message ?? "")
      if (/CLAIM_CONFLICT_(MULTIPLE_SHADOWS|EMAIL_UNVERIFIED|EXISTING_MEMBER|AUTH_IDENTITY|ROLE|LEDGER)/i.test(message)) setError("We could not match this invitation to your account. Please contact the trip organizer for help.")
      else if (/INVITE_(NOT_FOUND|INVALID|EXPIRED|EXHAUSTED)|TRIP_(NOT_ACTIVE|ARCHIVED)/i.test(message)) setError("This invite is invalid, expired, revoked, or no longer available. Ask the host for a new link.")
      else if (/AUTH_REQUIRED/i.test(message)) setError("Your session expired. Sign in again to join.")
      else setError("Unable to join. Check your connection and try again, or contact the trip organizer.")
    }
    finally { setPending(false) }
  }
  return <AuthShell title="Join a trip" subtitle={isDemo ? `Explore the read-only sample with code ${demoInviteCode}.` : "Verify your email to join with an invitation."}>
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-bold">Invite code<input className="mt-2 w-full rounded-xl border border-hair bg-surface p-3" value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setError("") }} required /></label>
      {lookup === "checking" && <p role="status" className="text-sm">Checking invite…</p>}
      {lookup === "invalid" && <p role="alert" className="text-sm text-owe">This invite is invalid, expired, revoked, or no longer available. Ask your host for a new link.</p>}
      {lookup === "unavailable" && <p role="alert" className="text-sm text-owe">Could not check this invite. Check your connection and <button type="button" className="underline" onClick={() => setLookupAttempt(n => n + 1)}>try again</button>.</p>}
      {info && <p className="rounded-xl bg-canvas p-3 text-sm"><strong>{info.trip_name}</strong><br />{info.destination}</p>}
      {!isDemo && !user && <label className="block text-sm font-bold">Email address<input type="email" readOnly={!!invitedEmail} className="mt-2 w-full rounded-xl border border-hair bg-surface p-3" value={email} onChange={e => setEmail(e.target.value)} required /></label>}
      {user && !isDemo && <p className="text-sm">Signed in as {user.email}. {mismatch && <>This invitation is for {invitedEmail}. <button type="button" className="text-brand underline" onClick={() => signOut().catch(e => setError(e.message ?? "Could not sign out."))}>Sign out</button> to switch accounts.</>}</p>}
      {sent && <p role="status" className="text-sm">Check your email for the sign-in link, then return here to join.</p>}
      {error && <p role="alert" className="text-sm text-owe">{error}</p>}
      <button disabled={pending || mismatch || lookup !== "valid" || checkedCode !== code.trim().toUpperCase()} className="w-full rounded-xl bg-brand p-3 font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50">{pending ? "Please wait…" : isDemo ? "Open sample trip" : user ? "Join trip" : "Email me a sign-in link"}</button>
      {!isDemo && !user && <Link to={`/sign-in?returnTo=${encodeURIComponent(`/join/${code}${invitedEmail ? `?email=${encodeURIComponent(invitedEmail)}` : ""}`)}`} className="block text-center text-sm text-brand">Sign in with password</Link>}
    </form>
  </AuthShell>
}
