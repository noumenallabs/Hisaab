import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { getSupabase, isSupabaseEnabled } from "./supabase"
import {
  clearPersistedUserData,
  hydrateQueryCacheForUser,
  queryClient,
  startQueryCachePersistence,
} from "./queryClient"
import { clearQueuedExpensesForUser, setActiveQueueUser } from "./offlineExpenseQueue"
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
    const unsubscribePersistence = startQueryCachePersistence(() => identityRef.current)
    return () => unsubscribePersistence()
  }, [])

  useEffect(() => {
    if (isDemo) {
      let active = true
      let demoUser: AppUser | null = null
      try {
        const stored = localStorage.getItem(demoKey)
        if (stored) demoUser = JSON.parse(stored)
      } catch {
        /* demo signed out */
      }
      identityRef.current = demoUser?.id ?? null
      setUser(demoUser)
      if (demoUser?.id) {
        void hydrateQueryCacheForUser(demoUser.id).finally(() => {
          if (active) setLoading(false)
        })
      } else {
        setLoading(false)
      }
      return () => { active = false }
    }
    const supabase = getSupabase()!
    let active = true
    let authEventSeen = false
    async function applySession(next: Session | null) {
      const nextId = next?.user.id ?? null
      const prevId = identityRef.current
      if (prevId !== nextId) {
        queryClient.clear()
        if (prevId && !nextId) {
          await clearPersistedUserData(prevId)
          await clearQueuedExpensesForUser(prevId)
        }
        identityRef.current = nextId
        setRecoveryUserId(null)
        if (nextId) {
          await hydrateQueryCacheForUser(nextId)
          await setActiveQueueUser(nextId)
        } else {
          await setActiveQueueUser(null)
        }
      }
      if (!active) return
      setSession(next)
      setUser(mapUser(next?.user ?? null))
      setLoading(false)
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      authEventSeen = true
      if (!active) return
      void applySession(next)
      if (event === "PASSWORD_RECOVERY" && next?.user) setRecoveryUserId(next.user.id)
    })
    supabase.auth.getSession().then(({ data }) => {
      if (active && !authEventSeen) void applySession(data.session)
    }).catch(() => { if (active && !authEventSeen) setLoading(false) })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [isDemo])

  function mapUser(u: User | null): AppUser | null {
    if (!u) return null
    const name =
      (u.user_metadata?.name as string) || u.email?.split("@")[0] || "Traveler"
    return { id: u.id, email: u.email ?? "", name }
  }

  async function signIn(email: string, password: string) {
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
  }
  async function signUp(name: string, email: string, password: string, returnTo?: string) {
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
  }
  async function signOut() {
    const signingOutUserId = user?.id ?? identityRef.current
    if (isDemo) {
      localStorage.removeItem(demoKey)
      identityRef.current = null
      setUser(null)
      queryClient.clear()
      await clearPersistedUserData(signingOutUserId)
      await clearQueuedExpensesForUser(signingOutUserId)
      await setActiveQueueUser(null)
      return
    }
    const supabase = getSupabase()!
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    identityRef.current = null
    queryClient.clear()
    await clearPersistedUserData(signingOutUserId)
    await clearQueuedExpensesForUser(signingOutUserId)
    await setActiveQueueUser(null)
    setRecoveryUserId(null)
  }
  async function sendReset(email: string) {
    if (isDemo) return
    const supabase = getSupabase()!
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/reset-password",
    })
    if (error) throw error
  }
  async function signInWithGoogle(returnTo?: string) {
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
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        isDemo,
        recoveryUserId,
        clearRecovery: () => setRecoveryUserId(null),
        signIn,
        signUp,
        signOut,
        sendReset,
        signInWithGoogle,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const v = useContext(AuthContext)
  if (!v) throw new Error("useAuth must be used within AuthProvider")
  return v
}
