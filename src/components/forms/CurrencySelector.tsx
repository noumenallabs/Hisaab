import { useState, useRef, useEffect, useMemo } from "react"
import { ChevronDown, Search, Check } from "lucide-react"
import { CURRENCY_CATALOG, getCurrencyInfo, type CurrencyInfo } from "@/lib/currency"

interface CurrencySelectorProps {
  id?: string
  value: string
  baseCurrency: string
  onChange: (code: string) => void
  disabled?: boolean
  "aria-label"?: string
}

export default function CurrencySelector({
  id = "exp-currency",
  value,
  baseCurrency,
  onChange,
  disabled = false,
  "aria-label": ariaLabel = "Expense currency",
}: CurrencySelectorProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const upperValue = value.toUpperCase()
  const upperBase = baseCurrency.toUpperCase()
  const current = getCurrencyInfo(upperValue) ?? {
    code: upperValue,
    name: upperValue,
    symbol: upperValue,
    decimals: 2 as const,
    flag: "💱",
  }

  const options = useMemo<CurrencyInfo[]>(() => {
    const q = search.trim().toLowerCase()
    const baseList = CURRENCY_CATALOG.filter((c) => {
      if (!q) return true
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
      )
    })
    if (q) return baseList
    // Put trip base currency first, then currently selected currency if different
    const pinned: CurrencyInfo[] = []
    const rest: CurrencyInfo[] = []
    for (const c of baseList) {
      if (c.code === upperBase) pinned.unshift(c)
      else if (c.code === upperValue) pinned.push(c)
      else rest.push(c)
    }
    return [...pinned, ...rest]
  }, [search, upperBase, upperValue])

  useEffect(() => {
    if (open) {
      setActiveIndex(0)
      requestAnimationFrame(() => searchInputRef.current?.focus())
    } else {
      setSearch("")
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handleOutsideClick)
    return () => document.removeEventListener("mousedown", handleOutsideClick)
  }, [open])

  function selectCode(code: string) {
    onChange(code)
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        setOpen(true)
      }
      return
    }
    if (e.key === "Escape") {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex((prev) => (options.length > 0 ? (prev + 1) % options.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex((prev) => (options.length > 0 ? (prev - 1 + options.length) % options.length : 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      const chosen = options[activeIndex]
      if (chosen) selectCode(chosen.code)
    }
  }

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-hair bg-surface px-2.5 py-2 text-sm font-bold text-ink shadow-2xs hover:bg-canvas focus:border-brand focus:ring-1 focus:ring-brand outline-none transition-all disabled:opacity-50 cursor-pointer shrink-0"
      >
        <span aria-hidden="true">{current.flag}</span>
        <span className="font-mono tracking-tight">{current.code}</span>
        <ChevronDown size={14} className={`text-ink-soft transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          className="absolute left-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-hair bg-surface shadow-lg"
          role="dialog"
          aria-label="Select currency"
        >
          <div className="border-b border-hair p-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setActiveIndex(0)
                }}
                placeholder="Search currency (e.g. EUR, Yen)"
                aria-label="Search currency"
                className="w-full rounded-lg border border-hair bg-canvas/50 py-1.5 pl-8 pr-2.5 text-xs text-ink outline-none focus:border-brand focus:bg-surface placeholder:text-ink-faint"
              />
            </div>
          </div>
          <ul
            role="listbox"
            aria-label="Supported currencies"
            className="max-h-60 overflow-y-auto p-1"
          >
            {options.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-ink-soft">No matching currency</li>
            ) : (
              options.map((c, idx) => {
                const isSelected = c.code === upperValue
                const isBase = c.code === upperBase
                const isActive = idx === activeIndex
                return (
                  <li key={c.code} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => selectCode(c.code)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        isActive ? "bg-brand-soft/60 text-ink" : "text-ink hover:bg-canvas"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span aria-hidden="true" className="text-sm">{c.flag}</span>
                        <span className="font-mono font-bold">{c.code}</span>
                        <span className="truncate text-ink-soft">{c.name}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {isBase && (
                          <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                            Trip
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-ink-faint">{c.symbol}</span>
                        {isSelected && <Check size={13} className="text-brand" />}
                      </span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
