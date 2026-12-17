import { useAuth } from "@/lib/auth"
import { useTheme } from "@/lib/theme"
import { getSupabase } from "@/lib/supabase"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useState, useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { isSupabaseConfigured } from "@/lib/env"
import { toUserMessage } from "@/lib/errors"
import {
  isValidUpiVpa,
  isValidVenmoHandle,
  isValidPaypalHandle,
  normalizeUpiVpa,
  normalizeVenmoHandle,
  normalizePaypalHandle,
  UPI_VPA_MAX_LEN,
  VENMO_HANDLE_MAX_LEN,
  PAYPAL_HANDLE_MAX_LEN,
} from "@/lib/payoutLinks"

import { Link } from "react-router"
import { ArrowLeft, Wallet } from "lucide-react"
import { UserAvatar } from "@/components/feedback/UserAvatar"

const profileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name must be 60 characters or fewer"),
  upi_vpa: z
    .string()
    .optional()
    .default("")
    .refine(isValidUpiVpa, "Enter a valid UPI ID (e.g. name@okaxis)"),
  venmo_handle: z
    .string()
    .optional()
    .default("")
    .refine(isValidVenmoHandle, "Venmo username must be 1–30 letters, numbers, _ or -"),
  paypal_handle: z
    .string()
    .optional()
    .default("")
    .refine(isValidPaypalHandle, "Enter a valid PayPal.me handle (up to 40 characters)"),
})

type ProfileForm = z.infer<typeof profileSchema>

export function ProfilePage() {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ text: string; kind: "success" | "error" | "info" } | null>(null)
  const supabase = getSupabase()
  const canQueryProfile = !!user?.id && !!supabase && isSupabaseConfigured && typeof (supabase as any).from === "function"

  const { data: profileData } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!supabase || !user?.id) return null
      const { data, error } = await (supabase as any)
        .from("profiles")
        .select("name, upi_vpa, venmo_handle, paypal_handle")
        .eq("id", user.id)
        .maybeSingle()
      if (error) throw error
      return data as {
        name?: string | null
        upi_vpa?: string | null
        venmo_handle?: string | null
        paypal_handle?: string | null
      } | null
    },
    enabled: canQueryProfile,
  })

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: (user as any)?.name ?? "",
      upi_vpa: "",
      venmo_handle: "",
      paypal_handle: "",
    },
  })

  // Sync when user or profile finishes loading
  useEffect(() => {
    const resolvedName = profileData?.name || user?.name || ""
    if (resolvedName || profileData) {
      reset({
        name: resolvedName,
        upi_vpa: profileData?.upi_vpa ?? "",
        venmo_handle: profileData?.venmo_handle ?? "",
        paypal_handle: profileData?.paypal_handle ?? "",
      })
    }
  }, [user?.name, profileData, reset])

  async function onSubmit(v: ProfileForm) {
    const client = getSupabase()
    if (!client || !isSupabaseConfigured) {
      setMsg({ text: "Profile editing is unavailable in demo mode.", kind: "info" })
      return
    }
    const { error } = await (client as any).rpc("update_profile", {
      p_name: v.name.trim(),
      p_upi_vpa: normalizeUpiVpa(v.upi_vpa),
      p_venmo_handle: normalizeVenmoHandle(v.venmo_handle),
      p_paypal_handle: normalizePaypalHandle(v.paypal_handle),
    })
    if (error) setMsg({ text: toUserMessage(error.message), kind: "error" })
    else {
      setMsg({ text: "Profile updated successfully.", kind: "success" })
      try {
        await client.auth.getUser()
      } catch {}
      qc.invalidateQueries({ queryKey: ["profile"] })
      qc.invalidateQueries({ queryKey: ["profiles"] })
      qc.invalidateQueries({ queryKey: ["trip_members"] })
      qc.invalidateQueries({ queryKey: ["isAdmin"] })
    }
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <Link
        to="/trips"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-ink transition-colors"
      >
        <ArrowLeft size={14} /> Back to trips
      </Link>
      <div className="rounded-2xl border border-hair bg-surface p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-4 border-b border-hair pb-6">
          <UserAvatar
            id={user?.id}
            name={user?.name ?? "?"}
            isCurrentUser
            size="xl"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-ink">{user?.name}</h1>
            <p className="text-xs text-ink-soft">{user?.email}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <label className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
            Display Name
            <input
              {...register("name", {
                onChange: () => {
                  if (msg) setMsg(null)
                },
              })}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? "name-error" : undefined}
              maxLength={60}
              placeholder="Your name"
              className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand aria-[invalid=true]:border-owe"
            />
            {errors.name && (
              <p id="name-error" role="alert" className="mt-1 text-xs font-semibold text-owe">
                {errors.name.message}
              </p>
            )}
          </label>

          <label className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
            Email Address
            <input
              value={(user as any)?.email ?? ""}
              disabled
              readOnly
              className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-canvas px-3 py-2 text-sm text-ink-soft cursor-not-allowed"
              aria-label="Email (read-only)"
            />
            <span className="mt-1 block text-[11px] text-ink-faint">Account email cannot be modified directly</span>
          </label>

          {/* Payout Methods Section */}
          <div className="pt-2 space-y-3 border-t border-hair/60">
            <div>
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-soft">
                <Wallet size={14} className="text-brand" /> Payout Methods (Optional)
              </h2>
              <p className="mt-0.5 text-[11px] text-ink-faint">
                Shared only with members of your trips so they can pay you in one tap. Leave blank to clear.
              </p>
            </div>

            <label className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
              UPI ID (VPA)
              <input
                {...register("upi_vpa", {
                  onChange: () => {
                    if (msg) setMsg(null)
                  },
                })}
                aria-invalid={!!errors.upi_vpa}
                aria-describedby={errors.upi_vpa ? "upi-error" : "upi-hint"}
                maxLength={UPI_VPA_MAX_LEN}
                placeholder="e.g. name@okaxis"
                autoComplete="off"
                className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-2 text-sm font-mono outline-none focus:border-brand focus:ring-1 focus:ring-brand aria-[invalid=true]:border-owe"
              />
              {errors.upi_vpa ? (
                <p id="upi-error" role="alert" className="mt-1 text-xs font-semibold text-owe">
                  {errors.upi_vpa.message}
                </p>
              ) : (
                <span id="upi-hint" className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-ink-faint">
                  Used for INR deep links and scannable UPI QR codes
                </span>
              )}
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
                Venmo Username
                <input
                  {...register("venmo_handle", {
                    onChange: () => {
                      if (msg) setMsg(null)
                    },
                  })}
                  aria-invalid={!!errors.venmo_handle}
                  aria-describedby={errors.venmo_handle ? "venmo-error" : undefined}
                  maxLength={VENMO_HANDLE_MAX_LEN + 1}
                  placeholder="e.g. alex-morgan"
                  autoComplete="off"
                  className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-2 text-sm font-mono outline-none focus:border-brand focus:ring-1 focus:ring-brand aria-[invalid=true]:border-owe"
                />
                {errors.venmo_handle && (
                  <p id="venmo-error" role="alert" className="mt-1 text-xs font-semibold text-owe">
                    {errors.venmo_handle.message}
                  </p>
                )}
              </label>

              <label className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
                PayPal.me Handle
                <input
                  {...register("paypal_handle", {
                    onChange: () => {
                      if (msg) setMsg(null)
                    },
                  })}
                  aria-invalid={!!errors.paypal_handle}
                  aria-describedby={errors.paypal_handle ? "paypal-error" : undefined}
                  maxLength={PAYPAL_HANDLE_MAX_LEN + 25}
                  placeholder="e.g. alexmorgan"
                  autoComplete="off"
                  className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-surface px-3 py-2 text-sm font-mono outline-none focus:border-brand focus:ring-1 focus:ring-brand aria-[invalid=true]:border-owe"
                />
                {errors.paypal_handle && (
                  <p id="paypal-error" role="alert" className="mt-1 text-xs font-semibold text-owe">
                    {errors.paypal_handle.message}
                  </p>
                )}
              </label>
            </div>
          </div>

          {/* Appearance Section */}
          <div className="pt-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
              Appearance & Theme
            </span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setTheme("system")}
                className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-bold transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                  theme === "system"
                    ? "border-brand bg-brand/10 text-brand shadow-xs ring-1 ring-brand/30"
                    : "border-hair bg-surface text-ink-soft hover:bg-canvas hover:text-ink"
                }`}
              >
                <span className="text-base transition-transform duration-200 group-hover:scale-110">💻</span>
                <span>System</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-bold transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                  theme === "light"
                    ? "border-brand bg-brand/10 text-brand shadow-xs ring-1 ring-brand/30"
                    : "border-hair bg-surface text-ink-soft hover:bg-canvas hover:text-ink"
                }`}
              >
                <span className="text-base transition-transform duration-200 group-hover:scale-110">☀️</span>
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-bold transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                  theme === "dark"
                    ? "border-brand bg-brand/10 text-brand shadow-xs ring-1 ring-brand/30"
                    : "border-hair bg-surface text-ink-soft hover:bg-canvas hover:text-ink"
                }`}
              >
                <span className="text-base transition-transform duration-200 group-hover:scale-110">🌙</span>
                <span>Dark</span>
              </button>
            </div>
          </div>

          {msg && (
            <p
              role={msg.kind === "error" ? "alert" : "status"}
              aria-live="polite"
              className={`rounded-xl p-3 text-xs font-semibold ${
                msg.kind === "error"
                  ? "border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : msg.kind === "success"
                  ? "border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border border-hair bg-canvas text-ink-soft"
              }`}
            >
              {msg.text}
            </p>
          )}

          <button
            disabled={isSubmitting}
            className="flex min-h-11 w-full items-center justify-center rounded-xl bg-brand text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
          >
            {isSubmitting ? "Saving changes…" : "Save changes"}
          </button>
        </form>
      </div>
    </div>
  )
}
