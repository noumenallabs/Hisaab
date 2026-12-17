import { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router"
import { useAuth } from "@/lib/auth"
import { getSupabase } from "@/lib/supabase"
import { resolveInvite } from "@/features/trips/api"
import { useJoinTrip } from "@/features/trips/hooks"
import { demoTripId, demoInviteCode, demoMembers } from "@/lib/demo"

type Props = {
  initialCode?: string
  invitedEmail?: string | null
  autoFocusCode?: boolean
  onSuccess?: (tripId: string) => void
}

export function JoinTripForm({
  initialCode = "",
  invitedEmail: rawInvitedEmail,
  autoFocusCode = false,
  onSuccess,
}: Props) {
  const navigate = useNavigate()
  const { user, isDemo, signIn, signOut } = useAuth()
  const codeInputRef = useRef<HTMLInputElement>(null)
  const [code, setCode] = useState(initialCode)
  const [email, setEmail] = useState(rawInvitedEmail ?? user?.email ?? "")
  const [info, setInfo] = useState<{ trip_name: string; destination: string } | null>(null)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [lookup, setLookup] = useState<"incomplete" | "checking" | "valid" | "invalid" | "unavailable">("incomplete")
  const join = useJoinTrip()
  const [checkedCode, setCheckedCode] = useState("")
  const [lookupAttempt, setLookupAttempt] = useState(0)
  const invitedEmail = rawInvitedEmail?.trim().toLowerCase() || undefined
  const mismatch = !!(user && invitedEmail && user.email.toLowerCase() !== invitedEmail)

  useEffect(() => {
    if (autoFocusCode) {
      codeInputRef.current?.focus()
    }
  }, [autoFocusCode])

  useEffect(() => {
    let active = true
    setInfo(null)
    setCheckedCode("")
    setError("")
    if (code.trim().length < 4) {
      setLookup("incomplete")
      return
    }
    setLookup("checking")
    const timer = setTimeout(() => {
      resolveInvite(code)
        .then((result) => {
          if (!active) return
          setInfo(result)
          setCheckedCode(code.trim().toUpperCase())
          setLookup(result ? "valid" : "invalid")
        })
        .catch(() => {
          if (active) setLookup("unavailable")
        })
    }, 300)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [code, lookupAttempt])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setPending(true)
    try {
      const cleanCode = code.trim().toUpperCase()
      if (lookup !== "valid" || checkedCode !== cleanCode) {
        throw new Error("Check the invite code before continuing.")
      }
      if (isDemo) {
        if (cleanCode !== demoInviteCode) throw new Error("Invalid sample invite code.")
        await signIn(demoMembers[0].email, "")
        if (onSuccess) onSuccess(demoTripId)
        else navigate(`/trips/${demoTripId}`)
      } else if (mismatch) {
        throw new Error(`This invitation is for ${invitedEmail}. Sign out and use that account.`)
      } else if (user) {
        const tripId = await join.mutateAsync(cleanCode)
        if (onSuccess) onSuccess(tripId)
        else navigate(`/trips/${tripId}`)
      } else {
        const target = `/join/${encodeURIComponent(cleanCode)}${invitedEmail ? `?email=${encodeURIComponent(invitedEmail)}` : ""}`
        const { error: authError } = await getSupabase()!.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?returnTo=${encodeURIComponent(target)}`,
          },
        })
        if (authError) throw authError
        setSent(true)
      }
    } catch (e: any) {
      const message = String(e?.message ?? "")
      if (/CLAIM_CONFLICT_(MULTIPLE_SHADOWS|EMAIL_UNVERIFIED|EXISTING_MEMBER|AUTH_IDENTITY|ROLE|LEDGER)/i.test(message)) {
        setError("We could not match this invitation to your account. Please contact the trip organizer for help.")
      } else if (/INVITE_(NOT_FOUND|INVALID|EXPIRED|EXHAUSTED)|TRIP_(NOT_ACTIVE|ARCHIVED)/i.test(message)) {
        setError("This invite is invalid, expired, revoked, or no longer available. Ask the host for a new link.")
      } else if (/AUTH_REQUIRED/i.test(message)) {
        setError("Your session expired. Sign in again to join.")
      } else {
        setError("Unable to join. Check your connection and try again, or contact the trip organizer.")
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-bold">
        Invite code
        <input
          ref={codeInputRef}
          className="mt-2 min-h-11 w-full rounded-xl border border-hair bg-surface p-3 font-mono uppercase tracking-wider outline-none focus:border-brand focus:ring-1 focus:ring-brand"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase())
            setError("")
          }}
          placeholder={isDemo ? demoInviteCode : "Enter code"}
          required
        />
      </label>
      {lookup === "checking" && (
        <p role="status" className="text-sm text-ink-soft">
          Checking invite…
        </p>
      )}
      {lookup === "invalid" && (
        <p role="alert" className="text-sm text-owe">
          This invite is invalid, expired, revoked, or no longer available. Ask your host for a new link.
        </p>
      )}
      {lookup === "unavailable" && (
        <p role="alert" className="text-sm text-owe">
          Could not check this invite. Check your connection and{" "}
          <button
            type="button"
            className="min-h-11 inline-flex items-center underline"
            onClick={() => setLookupAttempt((n) => n + 1)}
          >
            try again
          </button>
          .
        </p>
      )}
      {info && (
        <p className="rounded-xl border border-hair bg-canvas p-3 text-sm">
          <strong className="text-ink">{info.trip_name}</strong>
          <br />
          <span className="text-ink-soft">{info.destination}</span>
        </p>
      )}
      {!isDemo && !user && (
        <label className="block text-sm font-bold">
          Email address
          <input
            type="email"
            readOnly={!!invitedEmail}
            className="mt-2 min-h-11 w-full rounded-xl border border-hair bg-surface p-3 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
      )}
      {user && !isDemo && (
        <p className="text-sm text-ink-soft">
          Signed in as <span className="font-medium text-ink">{user.email}</span>.{" "}
          {mismatch && (
            <>
              This invitation is for {invitedEmail}.{" "}
              <button
                type="button"
                className="min-h-11 inline-flex items-center text-brand underline"
                onClick={() => signOut().catch((e) => setError(e.message ?? "Could not sign out."))}
              >
                Sign out
              </button>{" "}
              to switch accounts.
            </>
          )}
        </p>
      )}
      {sent && (
        <p role="status" className="text-sm text-brand">
          Check your email for the sign-in link, then return here to join.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-owe">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || mismatch || lookup !== "valid" || checkedCode !== code.trim().toUpperCase()}
        className="min-h-11 w-full rounded-xl bg-brand p-3 text-sm font-bold text-white shadow-2xs hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        {pending ? "Please wait…" : isDemo ? "Open sample trip" : user ? "Join trip" : "Email me a sign-in link"}
      </button>
      {!isDemo && !user && (
        <Link
          to={`/sign-in?returnTo=${encodeURIComponent(`/join/${code}${invitedEmail ? `?email=${encodeURIComponent(invitedEmail)}` : ""}`)}`}
          className="flex min-h-11 items-center justify-center text-center text-sm font-semibold text-brand hover:underline"
        >
          Sign in with password
        </Link>
      )}
    </form>
  )
}
