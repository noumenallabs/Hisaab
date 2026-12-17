import { Link } from "react-router"
import { HissaabLogo } from "./HissaabLogo"
import { AccountControls } from "./AccountControls"

export function AppHeader() {
  return (
    <header className="sticky top-0 z-20 w-full border-b border-hair/60 bg-canvas/80 backdrop-blur-md transition-colors">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-8">
        <Link
          to="/trips"
          className="group inline-flex min-h-11 sm:min-h-0 items-center active:scale-[0.98] transition-transform"
          aria-label="Hissaab home"
        >
          <HissaabLogo size={36} textSize="text-xl" />
        </Link>
        <AccountControls variant="default" />
      </div>
    </header>
  )
}

