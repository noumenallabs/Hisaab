import { z } from "zod"

const supportEmailSchema = z.string().trim().email()
const supportUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:"
    } catch {
      return false
    }
  }, "Support URL must use https")

const envSchema = z.object({
  VITE_SUPABASE_URL: z.string().url().optional(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  VITE_SUPPORT_EMAIL: supportEmailSchema.optional(),
  VITE_SUPPORT_URL: supportUrlSchema.optional(),
})

type Env = z.infer<typeof envSchema>

export type SupportConfig = {
  url: string | null
  email: string | null
  href: string | null
}

function normalizeOptionalEnv(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function readEnv(): Env {
  const raw = {
    VITE_SUPABASE_URL: normalizeOptionalEnv(import.meta.env.VITE_SUPABASE_URL),
    VITE_SUPABASE_ANON_KEY: normalizeOptionalEnv(
      import.meta.env.VITE_SUPABASE_ANON_KEY,
    ),
    VITE_SUPPORT_EMAIL: normalizeOptionalEnv(import.meta.env.VITE_SUPPORT_EMAIL),
    VITE_SUPPORT_URL: normalizeOptionalEnv(import.meta.env.VITE_SUPPORT_URL),
  }
  const parsed = envSchema.safeParse(raw)
  if (!parsed.success) {
    console.warn("[env] invalid environment config", parsed.error.flatten())
    const validEmail = supportEmailSchema.safeParse(raw.VITE_SUPPORT_EMAIL)
    const validUrl = supportUrlSchema.safeParse(raw.VITE_SUPPORT_URL)
    return {
      VITE_SUPABASE_URL: raw.VITE_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: raw.VITE_SUPABASE_ANON_KEY,
      VITE_SUPPORT_EMAIL: validEmail.success ? validEmail.data : undefined,
      VITE_SUPPORT_URL: validUrl.success ? validUrl.data : undefined,
    }
  }
  return parsed.data
}

export const env = readEnv()

export function getSupportConfig(
  source?: Partial<Pick<Env, "VITE_SUPPORT_EMAIL" | "VITE_SUPPORT_URL">>,
): SupportConfig {
  const rawUrl = normalizeOptionalEnv(
    source !== undefined
      ? source.VITE_SUPPORT_URL
      : import.meta.env.VITE_SUPPORT_URL,
  )
  const rawEmail = normalizeOptionalEnv(
    source !== undefined
      ? source.VITE_SUPPORT_EMAIL
      : import.meta.env.VITE_SUPPORT_EMAIL,
  )
  const parsedUrl = rawUrl ? supportUrlSchema.safeParse(rawUrl) : null
  const parsedEmail = rawEmail ? supportEmailSchema.safeParse(rawEmail) : null

  const url = parsedUrl?.success ? parsedUrl.data : null
  const email = parsedEmail?.success ? parsedEmail.data : null
  const href = url ?? (email ? `mailto:${email}` : null)

  return { url, email, href }
}

export function getSupportLink(
  source?: Partial<Pick<Env, "VITE_SUPPORT_EMAIL" | "VITE_SUPPORT_URL">>,
): string | null {
  return getSupportConfig(source).href
}

export const isSupabaseConfigured = Boolean(
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY,
)

export function requireEnv(): void {
  if (!isSupabaseConfigured)
    throw new Error(
      "Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY",
    )
}
