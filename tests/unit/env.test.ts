import { describe, it, expect, vi, afterEach } from "vitest"

describe("env validation", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it("reports unconfigured when env vars are omitted without warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubEnv("VITE_SUPABASE_URL", undefined as unknown as string)
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", undefined as unknown as string)

    const mod = await import("@/lib/env")
    expect(mod.isSupabaseConfigured).toBe(false)
    expect(() => mod.requireEnv()).toThrow(/Supabase is not configured/)
    expect(warn).not.toHaveBeenCalled()
  })

  it("accepts a valid URL and non-empty anon key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co")
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-test-key")

    const mod = await import("@/lib/env")
    expect(mod.isSupabaseConfigured).toBe(true)
    expect(mod.env.VITE_SUPABASE_URL).toBe("https://example.supabase.co")
    expect(mod.env.VITE_SUPABASE_ANON_KEY).toBe("anon-test-key")
    expect(() => mod.requireEnv()).not.toThrow()
    expect(warn).not.toHaveBeenCalled()
  })

  it("warns when VITE_SUPABASE_URL is not a valid URL", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubEnv("VITE_SUPABASE_URL", "not-a-valid-url")
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-test-key")

    await import("@/lib/env")
    expect(warn).toHaveBeenCalledWith(
      "[env] invalid Supabase env",
      expect.objectContaining({ VITE_SUPABASE_URL: expect.any(String) }),
    )
  })

  it("warns when VITE_SUPABASE_ANON_KEY is empty", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co")
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "")

    const mod = await import("@/lib/env")
    expect(mod.isSupabaseConfigured).toBe(false)
    expect(warn).toHaveBeenCalledWith(
      "[env] invalid Supabase env",
      expect.objectContaining({ VITE_SUPABASE_ANON_KEY: expect.any(String) }),
    )
  })
})
