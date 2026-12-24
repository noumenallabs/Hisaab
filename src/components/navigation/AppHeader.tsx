import { useState } from "react"
import { LogOut } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { useAuth } from "@/lib/auth"
import { HissaabLogo } from "./HissaabLogo"
import { ThemeToggle } from "./ThemeToggle"
import { UserAvatar } from "@/components/feedback/UserAvatar"
import { useToast } from "@/components/feedback/ToastProvider"
import { toUserMessage } from "@/lib/errors"

export function AppHeader() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [signingOut, setSigningOut] = useState(false)

  async function handleSignOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOut()
      navigate("/sign-in")
    } catch (e: any) {
      toast(toUserMessage(e?.message ?? e, "Failed to sign out. Please try again."), "error")
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <header className="sticky top-0 z-20 w-full border-b border-hair/60 bg-canvas/80 backdrop-blur-md transition-colors">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-8">
        <Link
          to="/trips"
          className="group inline-flex items-center active:scale-[0.98] transition-transform"
          aria-label="Hissaab home"
        >
          <HissaabLogo size={36} textSize="text-xl" />
        </Link>
        <div className="flex items-center gap-2.5 sm:gap-3">
          <ThemeToggle />
          <Link
            to="/profile"
            className="flex items-center gap-2.5 rounded-xl border border-hair bg-surface px-3 py-1.5 hover:bg-canvas transition-all shadow-2xs hover:shadow-xs active:scale-[0.98]"
            aria-label="View profile"
          >
            <UserAvatar
              name={user?.name ?? "?"}
              id={user?.id}
              isCurrentUser={true}
              size="md"
            />
            <span className="hidden text-left text-xs text-ink-soft sm:block">
              <b className="block text-ink">{user?.name}</b>
              <span className="text-[10px] text-ink-faint">{user?.email}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            aria-busy={signingOut}
            className="grid h-9 w-9 place-items-center rounded-xl border border-hair text-ink-soft hover:bg-canvas hover:text-owe disabled:opacity-50 transition-all shadow-2xs active:scale-[0.98] cursor-pointer"
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </header>
  )
}

