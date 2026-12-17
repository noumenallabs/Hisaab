const AVATAR_PALETTES = [
  "bg-avatar-1-bg text-avatar-1-fg border-avatar-1-border",
  "bg-avatar-2-bg text-avatar-2-fg border-avatar-2-border",
  "bg-avatar-3-bg text-avatar-3-fg border-avatar-3-border",
  "bg-avatar-4-bg text-avatar-4-fg border-avatar-4-border",
  "bg-avatar-5-bg text-avatar-5-fg border-avatar-5-border",
  "bg-avatar-6-bg text-avatar-6-fg border-avatar-6-border",
  "bg-avatar-7-bg text-avatar-7-fg border-avatar-7-border",
]

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

export function UserAvatar({
  name,
  id,
  avatar,
  isCurrentUser = false,
  size = "md",
  className = "",
}: {
  name?: string
  id?: string
  avatar?: string
  isCurrentUser?: boolean
  size?: "xs" | "sm" | "md" | "lg" | "xl"
  className?: string
}) {
  const displayName = name || (id ? id.replace(/^u_/, "") : "?")
  const seed = id || displayName
  const paletteIndex = hashString(seed) % AVATAR_PALETTES.length
  const palette = AVATAR_PALETTES[paletteIndex]

  const sizeClasses = {
    xs: "h-5 w-5 text-[9px]",
    sm: "h-6 w-6 text-[10px]",
    md: "h-7 w-7 text-xs",
    lg: "h-9 w-9 text-sm",
    xl: "h-16 w-16 text-xl font-extrabold",
  }[size]

  const initial = avatar || (displayName.trim()[0] || "?").toUpperCase()
  const titleText = isCurrentUser ? `${displayName} (You)` : displayName

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-bold border transition-all ${sizeClasses} ${palette} ${
        isCurrentUser ? "ring-2 ring-brand ring-offset-1 ring-offset-surface shadow-2xs" : ""
      } ${className}`}
      title={titleText}
      aria-label={displayName}
    >
      {initial}
    </span>
  )
}
