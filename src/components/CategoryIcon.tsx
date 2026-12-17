import { getCategoryMeta, type ExpenseCategory } from "@/lib/categories"

export type IconSize = 14 | 16 | 20

export interface CategoryIconProps {
  category?: ExpenseCategory | string | null
  size?: IconSize
  strokeWidth?: number
  className?: string
}

export function CategoryIcon({
  category,
  size = 16,
  strokeWidth = 1.8,
  className = "",
}: CategoryIconProps) {
  const { icon: Icon } = getCategoryMeta(category)
  return (
    <Icon
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden="true"
    />
  )
}

export default CategoryIcon
