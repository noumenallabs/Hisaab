import { useEffect, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { useAuth } from "@/lib/auth"
import { getSupabase } from "@/lib/supabase"
import { resolveInvite, listInvitePlaceholders, type InvitePlaceholder } from "@/features/trips/api"
import { useJoinTrip, useClaimPlaceholder } from "@/features/trips/hooks"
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
  const [placeholders, setPlaceholders] = useState<InvitePlaceholder[]>([])
  const [placeholdersLoading, setPlaceholdersLoading] = useState(false)
  const [claimChoice, setClaimChoice] = useState<string>("")
  const join = useJoinTrip()
  const claimPlaceholder = useClaimPlaceholder()
  const [checkedCode, setCheckedCode] = useState("")
  const [lookupAttempt, setLookupAttempt] = useState(0)
  const invitedEmail = search.get("email")?.trim().toLowerCase()
  const mismatch = !!(user && invitedEmail && user.email.toLowerCase() !== invitedEmail)

  useEffect(() => {
    let active = true
    setInfo(null)
    setCheckedCode("")
    setPlaceholders([])
    setClaimChoice("")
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

  useEffect(() => {
    let active = true
    if (!user || isDemo || mismatch || lookup !== "valid" || !checkedCode) {
      setPlaceholders([])
      setPlaceholdersLoading(false)
      setClaimChoice("")
      return
    }
    setPlaceholdersLoading(true)
    listInvitePlaceholders(checkedCode)
      .then((list) => {
        if (!active) return
        setPlaceholders(list)
        setClaimChoice("")
      })
      .catch(() => {
        if (!active) return
        setPlaceholders([])
      })
      .finally(() => {
        if (active) setPlaceholdersLoading(false)
      })
    return () => { active = false }
  }, [user, isDemo, mismatch, lookup, checkedCode])

  const needsPlaceholderChoice = !!(user && !isDemo && !mismatch && placeholders.length > 0)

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
        if (needsPlaceholderChoice && !claimChoice) {
          throw new Error("CLAIM_CHOICE_REQUIRED")
        }
        if (needsPlaceholderChoice && claimChoice !== "new") {
          const tripId = await claimPlaceholder.mutateAsync({ code: cleanCode, placeholderUserId: claimChoice })
          navigate(`/trips/${tripId}`)
        } else {
          navigate(`/trips/${await join.mutateAsync(cleanCode)}`)
        }
      } else {
        const target = `/join/${encodeURIComponent(cleanCode)}${invitedEmail ? `?email=${encodeURIComponent(invitedEmail)}` : ""}`
        const { error: authError } = await getSupabase()!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback?returnTo=${encodeURIComponent(target)}` } })
        if (authError) throw authError
        setSent(true)
      }
    } catch (e: any) {
      const message = String(e.message ?? "")
      if (message === "CLAIM_CHOICE_REQUIRED") {
        setError("Select your name to claim your expenses, or choose to join as a new member.")
      } else if (/CLAIM_CONFLICT_LEDGER/i.test(message)) {
        setError("This placeholder cannot be claimed because your account already shares an expense or settlement with it. Please contact the trip organizer.")
      } else if (/CLAIM_CONFLICT_EXISTING_MEMBER/i.test(message)) {
        setError("Your account is already a member of this trip and cannot claim another placeholder.")
      } else if (/CLAIM_CONFLICT_PLACEHOLDER_UNAVAILABLE/i.test(message)) {
        setError("That placeholder has already been claimed or removed. Refresh and try again.")
      } else if (/CLAIM_CONFLICT_(MULTIPLE_SHADOWS|EMAIL_UNVERIFIED|AUTH_IDENTITY|ROLE|NOT_PLACEHOLDER)/i.test(message)) {
        setError("We could not match this invitation to your account. Please contact the trip organizer for help.")
      } else if (/INVITE_(NOT_FOUND|INVALID|EXPIRED|EXHAUSTED)|TRIP_(NOT_ACTIVE|ARCHIVED)/i.test(message)) {
        setError("This invite is invalid, expired, revoked, or no longer available. Ask the host for a new link.")
      } else if (/AUTH_REQUIRED/i.test(message)) {
        setError("Verify your email or sign in again to join.")
      } else {
        setError("Unable to join. Check your connection and try again, or contact the trip organizer.")
      }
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
      {placeholdersLoading && <p role="status" className="text-xs text-ink-soft">Checking for unclaimed participants…</p>}
      {needsPlaceholderChoice && (
        <fieldset className="rounded-xl border border-hair bg-canvas/50 p-3.5 space-y-2">
          <legend className="text-xs font-bold uppercase tracking-wider text-ink-soft px-1">
            Claim your name or join fresh
          </legend>
          <p className="text-xs text-ink-soft">
            Select your name to link past expenses and balances to your account, or join as a new member.
          </p>
          <div className="space-y-2 pt-1">
            {placeholders.map((p) => (
              <label
                key={p.user_id}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                  claimChoice === p.user_id ? "border-brand bg-brand/5 font-semibold" : "border-hair bg-surface hover:bg-canvas"
                }`}
              >
                <input
                  type="radio"
                  name="placeholder-choice"
                  value={p.user_id}
                  checked={claimChoice === p.user_id}
                  onChange={() => { setClaimChoice(p.user_id); setError("") }}
                  className="accent-brand"
                />
                <span className="flex-1 truncate">{p.name}</span>
                <span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Claim
                </span>
              </label>
            ))}
            <label
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                claimChoice === "new" ? "border-brand bg-brand/5 font-semibold" : "border-hair bg-surface hover:bg-canvas"
              }`}
            >
              <input
                type="radio"
                name="placeholder-choice"
                value="new"
                checked={claimChoice === "new"}
                onChange={() => { setClaimChoice("new"); setError("") }}
                className="accent-brand"
              />
              <span>Join as a new member</span>
            </label>
          </div>
        </fieldset>
      )}
      {sent && <p role="status" className="text-sm">Check your email for the sign-in link, then return here to join.</p>}
      {error && <p role="alert" className="text-sm text-owe">{error}</p>}
      <button
        disabled={
          pending ||
          mismatch ||
          placeholdersLoading ||
          lookup !== "valid" ||
          checkedCode !== code.trim().toUpperCase() ||
          (needsPlaceholderChoice && !claimChoice)
        }
        className="w-full rounded-xl bg-brand p-3 font-bold text-white disabled:opacity-50"
      >
        {pending
          ? "Please wait…"
          : isDemo
            ? "Open sample trip"
            : user
              ? needsPlaceholderChoice && claimChoice && claimChoice !== "new"
                ? "Claim & join trip"
                : "Join trip"
              : "Email me a sign-in link"}
      </button>
      {!isDemo && !user && <Link to={`/sign-in?returnTo=${encodeURIComponent(`/join/${code}${invitedEmail ? `?email=${encodeURIComponent(invitedEmail)}` : ""}`)}`} className="block text-center text-sm text-brand">Sign in with password</Link>}
    </form>
  </AuthShell>
}
