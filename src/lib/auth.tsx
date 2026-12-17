import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { getSupabase, isSupabaseEnabled } from "./supabase"
import { queryClient } from "./queryClient"
import type { Session, User } from "@supabase/supabase-js"

export type AppUser = {
  id: string; email: string; name: string; avatarUrl?: string | null
}
type AuthContextValue = {
  user: AppUser | null
  session: Session | null
  loading: boolean
  isDemo: boolean
  recoveryUserId: string | null
  clearRecovery: () => void
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string, returnTo?: string) => Promise<void>
  signOut: () => Promise<void>
  sendReset: (email: string) => Promise<void>
  signInWithGoogle: (returnTo?: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)
const demoKey = "tripsplit:demo-user"

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null)
  const identityRef = useRef<string | null>(null)
  const isDemo = !isSupabaseEnabled()

  useEffect(() => {
    if (isDemo) {
      try {
        const stored = localStorage.getItem(demoKey)
        if (stored) setUser(JSON.parse(stored))
      } catch {
        /* demo signed out */
      }
      setLoading(false)
      return
    }
    const supabase = getSupabase()!
    let active = true
    let authEventSeen = false
    function applySession(next: Session | null) {
      const nextId = next?.user.id ?? null
      if (identityRef.current !== nextId) {
        queryClient.clear()
        identityRef.current = nextId
        setRecoveryUserId(null)
      }
      setSession(next)
      setUser(mapUser(next?.user ?? null))
      setLoading(false)
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      authEventSeen = true
      if (!active) return
      applySession(next)
      if (event === "PASSWORD_RECOVERY" && next?.user) setRecoveryUserId(next.user.id)
    })
    supabase.auth.getSession().then(({ data }) => {
      if (active && !authEventSeen) applySession(data.session)
    }).catch(() => { if (active && !authEventSeen) setLoading(false) })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [isDemo])

  function mapUser(u: User | null): AppUser | null {
    if (!u) return null
    const name =
      (u.user_metadata?.name as string) || u.email?.split("@")[0] || "Traveler"
    return { id: u.id, email: u.email ?? "", name }
  }

  const clearRecovery = useCallback(() => setRecoveryUserId(null), [])

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (isDemo) {
        const next = {
          id: "demo-user",
          email,
          name: email.split("@")[0] || "Traveler",
        }
        localStorage.setItem(demoKey, JSON.stringify(next))
        setUser(next)
        return
      }
      const supabase = getSupabase()!
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (error) throw error
    },
    [isDemo]
  )

  const signUp = useCallback(
    async (name: string, email: string, password: string, returnTo?: string) => {
      if (isDemo) {
        const next = { id: "demo-user", email, name: name || "Traveler" }
        localStorage.setItem(demoKey, JSON.stringify(next))
        setUser(next)
        return
      }
      const supabase = getSupabase()!
      const redirectUrl =
        window.location.origin +
        "/auth/callback" +
        (returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "")
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { name },
          emailRedirectTo: redirectUrl,
        },
      })
      if (error) throw error
    },
    [isDemo]
  )

  const signOut = useCallback(async () => {
    if (isDemo) {
      localStorage.removeItem(demoKey)
      setUser(null)
      queryClient.clear()
      return
    }
    const supabase = getSupabase()!
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    setRecoveryUserId(null)
  }, [isDemo])

  const sendReset = useCallback(
    async (email: string) => {
      if (isDemo) return
      const supabase = getSupabase()!
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/reset-password",
      })
      if (error) throw error
    },
    [isDemo]
  )

  const signInWithGoogle = useCallback(
    async (returnTo?: string) => {
      if (isDemo) {
        const next = {
          id: "demo-user",
          email: "demo@google.local",
          name: "Google Demo",
        }
        localStorage.setItem(demoKey, JSON.stringify(next))
        setUser(next)
        return
      }
      const supabase = getSupabase()!
      const redirectUrl =
        window.location.origin +
        "/auth/callback" +
        (returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "")
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectUrl },
      })
      if (error) throw error
    },
    [isDemo]
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      loading,
      isDemo,
      recoveryUserId,
      clearRecovery,
      signIn,
      signUp,
      signOut,
      sendReset,
      signInWithGoogle,
    }),
    [
      user,
      session,
      loading,
      isDemo,
      recoveryUserId,
      clearRecovery,
      signIn,
      signUp,
      signOut,
      sendReset,
      signInWithGoogle,
    ]
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const v = useContext(AuthContext)
  if (!v) throw new Error("useAuth must be used within AuthProvider")
  return v
}
