import type { ReactNode } from "react"

export interface SectionHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  badge?: ReactNode
  action?: ReactNode
  id?: string
  as?: "h2" | "h3"
  className?: string
}

export function SectionHeader({
  title,
  subtitle,
  icon,
  badge,
  action,
  id,
  as: Heading = "h2",
  className = "",
}: SectionHeaderProps) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`.trim()}>
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && <div className="shrink-0">{icon}</div>}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Heading
              id={id}
              data-section-header="true"
              className="text-base font-semibold tracking-tight text-ink"
            >
              {title}
            </Heading>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-ink-soft">{subtitle}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
