import { LogOut } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { useAuth } from "@/lib/auth"
import { ThemeToggle } from "./ThemeToggle"
import { UserAvatar } from "@/components/feedback/UserAvatar"

type Props = {
  variant?: "default" | "compact"
}

export function AccountControls({ variant = "default" }: Props) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const isCompact = variant === "compact"

  return (
    <div className={`flex items-center ${isCompact ? "gap-1 sm:gap-2" : "gap-2 sm:gap-3"}`}>
      <ThemeToggle rounded={isCompact ? "full" : "xl"} />
      <Link
        to="/profile"
        className={
          isCompact
            ? "inline-flex h-11 w-11 sm:h-9 sm:w-auto shrink-0 items-center justify-center sm:gap-2 rounded-full border border-hair bg-surface sm:pl-1.5 sm:pr-3 hover:bg-canvas transition-all shadow-2xs hover:shadow-xs active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            : "inline-flex min-h-11 sm:min-h-9 shrink-0 items-center gap-2.5 rounded-xl border border-hair bg-surface px-2.5 sm:px-3 py-1.5 hover:bg-canvas transition-all shadow-2xs hover:shadow-xs active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        }
        aria-label="View profile"
      >
        <UserAvatar
          name={user?.name ?? "?"}
          id={user?.id}
          isCurrentUser={true}
          size={isCompact ? "sm" : "md"}
        />
        {isCompact ? (
          <span className="hidden max-w-28 truncate text-xs font-semibold text-ink sm:inline">
            {user?.name}
          </span>
        ) : (
          <span className="hidden text-left text-xs text-ink-soft sm:block">
            <b className="block text-ink">{user?.name}</b>
            <span className="text-[10px] text-ink-faint">{user?.email}</span>
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={async () => {
          await signOut()
          navigate("/sign-in")
        }}
        className="grid h-11 w-11 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-xl border border-hair bg-surface text-ink-soft hover:bg-canvas hover:text-owe transition-all shadow-2xs active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut size={16} />
      </button>
    </div>
  )
}
