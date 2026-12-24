// Supabase Edge Function: daily FX rate refresh & on-demand cached lookup
// Supports:
//   - Scheduled/daily POST (or empty body): refreshes USD-base rates for all supported currencies into public.fx_rates
//   - On-demand POST { from, to, date }: returns cached rate from public.fx_rates or fetches + caches it
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const SUPPORTED_CURRENCIES = [
  "INR", "USD", "EUR", "GBP", "JPY", "AED", "SGD",
  "AUD", "CAD", "CHF", "CNY", "HKD", "THB", "MYR", "NZD",
  "SEK", "NOK", "DKK", "MXN", "BRL", "ZAR", "TRY", "PHP",
  "TWD", "PLN", "CZK", "HUF", "ILS", "SAR", "QAR", "LKR",
  "NPR", "EGP", "KRW", "VND", "IDR", "KWD", "BHD", "OMR", "JOD",
] as const

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
}

async function fetchUpstreamUsdRates(): Promise<{ rateDate: string; rates: Record<string, number>; source: string }> {
  const providerUrl = Deno.env.get("FX_PROVIDER_URL") ?? "https://open.er-api.com/v6/latest/USD"
  const res = await fetch(providerUrl, { headers: { Accept: "application/json" } })
  if (!res.ok) {
    throw new Error(`FX provider returned HTTP ${res.status}`)
  }
  const payload = await res.json()
  const rawRates = payload?.rates ?? payload?.conversion_rates
  if (!rawRates || typeof rawRates !== "object") {
    throw new Error("FX provider response missing rates map")
  }
  const rateDate =
    typeof payload?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
      ? payload.date
      : new Date().toISOString().slice(0, 10)
  return { rateDate, rates: rawRates as Record<string, number>, source: "er-api" }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: "Server configuration missing" }), {
        status: 500,
        headers: CORS_HEADERS,
      })
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey)
    let body: { from?: string; to?: string; date?: string } = {}
    if (req.method === "POST") {
      try {
        body = await req.json()
      } catch {
        body = {}
      }
    }

    const from = body.from?.toUpperCase()
    const to = body.to?.toUpperCase()
    const requestedDate = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10)

    // Check DB cache first for on-demand pair lookups
    if (from && to) {
      const { data: cached } = await supabase.rpc("get_fx_rate", {
        p_from_currency: from,
        p_to_currency: to,
        p_rate_date: requestedDate,
      })
      const row = Array.isArray(cached) ? cached[0] : cached
      if (row && Number(row.rate) > 0 && row.is_exact_date) {
        return new Response(
          JSON.stringify({
            rate: Number(row.rate),
            rateDate: row.rate_date,
            source: row.source,
            cached: true,
          }),
          { status: 200, headers: CORS_HEADERS },
        )
      }
    }

    // Fetch fresh daily reference rates (USD base) and cache all supported currencies
    const { rateDate, rates, source } = await fetchUpstreamUsdRates()
    const rowsToUpsert = SUPPORTED_CURRENCIES
      .filter((code) => code !== "USD" && Number.isFinite(Number(rates[code])) && Number(rates[code]) > 0)
      .map((code) => ({
        base_currency: "USD",
        quote_currency: code,
        rate_date: rateDate,
        rate: Number(rates[code]),
        source,
      }))

    if (rowsToUpsert.length > 0) {
      await supabase.rpc("upsert_fx_rates", { p_rates: rowsToUpsert })
    }

    if (from && to) {
      const { data: refreshed } = await supabase.rpc("get_fx_rate", {
        p_from_currency: from,
        p_to_currency: to,
        p_rate_date: requestedDate,
      })
      const row = Array.isArray(refreshed) ? refreshed[0] : refreshed
      if (row && Number(row.rate) > 0) {
        return new Response(
          JSON.stringify({
            rate: Number(row.rate),
            rateDate: row.rate_date,
            source: row.source,
            cached: false,
          }),
          { status: 200, headers: CORS_HEADERS },
        )
      }
      return new Response(JSON.stringify({ error: `Rate unavailable for ${from}/${to}` }), {
        status: 404,
        headers: CORS_HEADERS,
      })
    }

    return new Response(
      JSON.stringify({ ok: true, rateDate, upserted: rowsToUpsert.length, source }),
      { status: 200, headers: CORS_HEADERS },
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "FX refresh failed" }),
      { status: 502, headers: CORS_HEADERS },
    )
  }
})
