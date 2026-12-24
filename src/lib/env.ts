type Env = {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
}

function isValidUrl(value: string): boolean {
  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

function readEnv(): Env {
  const raw: Env = {
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_ANON_KEY: import.meta.env
      .VITE_SUPABASE_ANON_KEY as string | undefined,
  }
  const errors: Partial<Record<keyof Env, string>> = {}
  if (raw.VITE_SUPABASE_URL !== undefined) {
    if (typeof raw.VITE_SUPABASE_URL !== "string" || !isValidUrl(raw.VITE_SUPABASE_URL)) {
      errors.VITE_SUPABASE_URL = "Must be a valid URL"
    }
  }
  if (raw.VITE_SUPABASE_ANON_KEY !== undefined) {
    if (typeof raw.VITE_SUPABASE_ANON_KEY !== "string" || raw.VITE_SUPABASE_ANON_KEY.length === 0) {
      errors.VITE_SUPABASE_ANON_KEY = "Must be a non-empty string"
    }
  }
  if (Object.keys(errors).length > 0) {
    console.warn("[env] invalid Supabase env", errors)
    return raw
  }
  return raw
}

export const env = readEnv()

export const isSupabaseConfigured = Boolean(
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY,
)

export function requireEnv(): void {
  if (!isSupabaseConfigured)
    throw new Error(
      "Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY",
    )
}
