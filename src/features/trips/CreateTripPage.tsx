import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { tripSchema, tripParticipantSchema, type TripParticipantInput } from "./schemas"
import { z } from "zod"
import { Link, useNavigate } from "react-router"
import { useCreateTrip } from "./hooks"
import { ArrowLeft, ArrowRight, Plus, UserPlus, X } from "lucide-react"
import { useState } from "react"

type FormInput = z.input<typeof tripSchema>
type FormOutput = z.output<typeof tripSchema>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseParticipantInputs(
  rawName: string,
  rawEmail: string,
): { ok: true; participant: TripParticipantInput } | { ok: false; error: string } {
  let name = rawName.trim()
  let email = rawEmail.trim().toLowerCase()

  // Allow typing "Name <email@example.com>" or a bare email in the name field
  if (!email) {
    const angleMatch = name.match(/^(.+?)\s*<([^<>]+)>$/)
    if (angleMatch) {
      name = angleMatch[1].trim()
      email = angleMatch[2].trim().toLowerCase()
    } else if (EMAIL_RE.test(name)) {
      email = name.toLowerCase()
      name = email.split("@")[0].slice(0, 80)
    }
  } else if (!name && EMAIL_RE.test(email)) {
    name = email.split("@")[0].slice(0, 80)
  }

  const parsed = tripParticipantSchema.safeParse({
    name,
    ...(email ? { email } : {}),
  })
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check participant details",
    }
  }
  return { ok: true, participant: parsed.data }
}

export function CreateTripPage() {
  const navigate = useNavigate()
  const [err, setErr] = useState<string | null>(null)
  const [participants, setParticipants] = useState<TripParticipantInput[]>([])
  const [partName, setPartName] = useState("")
  const [partEmail, setPartEmail] = useState("")
  const [partError, setPartError] = useState<string | null>(null)
  const today = new Date().toISOString().slice(0, 10)
  const defaultEnd = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, any, FormOutput>({
    mode: "onChange",
    resolver: zodResolver(tripSchema),
    defaultValues: {
      baseCurrency: "INR",
      startDate: today,
      endDate: defaultEnd,
      participants: [],
    },
  })
  const create = useCreateTrip()

  function addParticipantChip(): boolean {
    if (!partName.trim() && !partEmail.trim()) return true
    const res = parseParticipantInputs(partName, partEmail)
    if (!res.ok) {
      setPartError(res.error)
      return false
    }
    if (
      res.participant.email &&
      participants.some((p) => p.email && p.email === res.participant.email)
    ) {
      setPartError("That email is already in the participant list.")
      return false
    }
    setParticipants((prev) => [...prev, res.participant])
    setPartName("")
    setPartEmail("")
    setPartError(null)
    return true
  }

  function removeParticipantChip(index: number) {
    setParticipants((prev) => prev.filter((_, i) => i !== index))
    setPartError(null)
  }

  function handleParticipantKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault()
      addParticipantChip()
    }
  }

  async function onSubmit(v: FormOutput) {
    setErr(null)
    let allParticipants = [...participants]
    if (partName.trim() || partEmail.trim()) {
      const res = parseParticipantInputs(partName, partEmail)
      if (!res.ok) {
        setPartError(res.error)
        return
      }
      if (
        !res.participant.email ||
        !allParticipants.some((p) => p.email === res.participant.email)
      ) {
        allParticipants = [...allParticipants, res.participant]
      }
    }
    try {
      const id = await create.mutateAsync({
        name: v.name,
        destination: v.destination,
        start_date: v.startDate,
        end_date: v.endDate,
        base_currency: v.baseCurrency,
        participants: allParticipants,
      })
      navigate(`/trips/${id}`)
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <FlowShell
      eyebrow="NEW WORKSPACE"
      title="Plan first. Split as you go."
      copy="Start a shared record for the journey."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <label className="block text-xs font-semibold text-ink-soft">
          TRIP NAME
          <input
            {...register("name")}
            className={input}
            placeholder="e.g. Tokyo spring escape"
          />
          {errors.name && (
            <span className="text-xs text-owe">{errors.name.message}</span>
          )}
        </label>
        <label className="block text-xs font-semibold text-ink-soft">
          DESTINATION
          <input
            {...register("destination")}
            className={input}
            placeholder="e.g. Tokyo, Japan"
          />
          {errors.destination && (
            <span className="text-xs text-owe">
              {errors.destination.message}
            </span>
          )}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-ink-soft">
            START DATE
            <input
              type="date"
              {...register("startDate", {
                onChange: () => {
                  trigger("endDate")
                },
              })}
              className={input}
            />
            {errors.startDate && (
              <span className="text-xs text-owe">
                {errors.startDate.message}
              </span>
            )}
          </label>
          <label className="block text-xs font-semibold text-ink-soft">
            END DATE
            <input
              type="date"
              {...register("endDate", {
                onChange: () => {
                  trigger("startDate")
                },
              })}
              className={input}
            />
            {errors.endDate && (
              <span className="text-xs text-owe">{errors.endDate.message}</span>
            )}
          </label>
        </div>
        <label htmlFor="baseCurrency" className="block text-xs font-semibold text-ink-soft">
          BASE CURRENCY
          <select id="baseCurrency" {...register("baseCurrency")} className={input}>
            <option value="INR">🇮🇳 INR — Indian Rupee</option>
            <option value="USD">🇺🇸 USD — US Dollar</option>
            <option value="EUR">🇪🇺 EUR — Euro</option>
            <option value="GBP">🇬🇧 GBP — British Pound</option>
            <option value="JPY">🇯🇵 JPY — Japanese Yen</option>
            <option value="AED">🇦🇪 AED — UAE Dirham</option>
            <option value="SGD">🇸🇬 SGD — Singapore Dollar</option>
          </select>
          {errors.baseCurrency && (
            <span className="text-xs text-owe">
              {errors.baseCurrency.message}
            </span>
          )}
        </label>

        <div className="rounded-xl border border-hair bg-canvas/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">
              <UserPlus size={14} className="text-brand" />
              Travelers (optional)
            </span>
            <span className="text-[11px] text-ink-faint">
              Add by name now — emails optional
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <input
              type="text"
              value={partName}
              onChange={(e) => {
                setPartName(e.target.value)
                setPartError(null)
              }}
              onKeyDown={handleParticipantKeyDown}
              placeholder="Friend's name"
              aria-label="Participant name"
              maxLength={80}
              className="min-h-11 min-w-[140px] flex-1 rounded-xl border border-hair bg-surface px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand focus:ring-1 focus:ring-brand"
            />
            <input
              type="email"
              value={partEmail}
              onChange={(e) => {
                setPartEmail(e.target.value)
                setPartError(null)
              }}
              onKeyDown={handleParticipantKeyDown}
              placeholder="Email (optional)"
              aria-label="Participant email (optional)"
              className="min-h-11 min-w-[140px] flex-1 rounded-xl border border-hair bg-surface px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand focus:ring-1 focus:ring-brand"
            />
            <button
              type="button"
              onClick={addParticipantChip}
              disabled={!partName.trim() && !partEmail.trim()}
              aria-label="Add participant"
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-hair bg-surface px-3.5 text-xs font-bold text-ink hover:bg-canvas disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Plus size={15} /> Add
            </button>
          </div>
          {partError && (
            <p role="alert" className="mt-2 text-xs font-medium text-owe">
              {partError}
            </p>
          )}
          {participants.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Added participants">
              {participants.map((p, idx) => (
                <li
                  key={`${p.name}-${p.email ?? idx}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-hair bg-surface py-1 pl-3 pr-1.5 text-xs font-medium text-ink shadow-2xs"
                >
                  <span className="max-w-[160px] truncate font-semibold">{p.name}</span>
                  {p.email ? (
                    <span className="max-w-[140px] truncate text-[11px] text-ink-faint">
                      {p.email}
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      Name only
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeParticipantChip(idx)}
                    aria-label={`Remove ${p.name}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-soft hover:bg-owe-soft hover:text-owe transition-colors cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {err && <p role="alert" className="rounded-xl bg-owe-soft px-3 py-2 text-sm font-medium text-owe">{err.includes("PERMISSION_DENIED") ? "Permission denied — are you an admin?" : err}</p>}
        <button
          disabled={isSubmitting || create.isPending}
          aria-busy={isSubmitting || create.isPending}
          className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm active:scale-[0.98] transition-all cursor-pointer"
        >
          {create.isPending ? "Creating trip…" : <>Create trip <ArrowRight size={17} /></>}
        </button>
      </form>
    </FlowShell>
  )
}

const input =
  "mt-1.5 w-full rounded-xl border border-hair bg-surface px-3 py-3 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand focus:ring-1 focus:ring-brand"
function FlowShell({
  eyebrow,
  title,
  copy,
  children,
}: {
  eyebrow: string; title: string; copy: string; children: React.ReactNode
}) {
  return (
    <main className="min-h-[100dvh] bg-canvas p-4 sm:grid sm:place-items-center">
      <section className="mx-auto w-full max-w-[520px] pt-5 sm:pt-0">
        <Link
          to="/trips"
          className="inline-flex items-center gap-2 text-sm font-semibold text-ink-soft hover:text-ink active:scale-[0.98] transition-all"
        >
          <ArrowLeft size={17} /> All trips
        </Link>
        <div className="mt-6 overflow-hidden rounded-2xl border border-hair bg-surface shadow-xs">
          <div className="border-b border-hair bg-canvas/40 p-7">
            <p className="font-mono text-[11px] font-semibold tracking-[.14em] text-brand">
              {eyebrow}
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">{title}</h1>
            <p className="mt-2 max-w-sm text-sm leading-6 text-ink-soft">
              {copy}
            </p>
          </div>
          <div className="p-7">{children}</div>
        </div>
      </section>
    </main>
  )
}
