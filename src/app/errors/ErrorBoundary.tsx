import { Component, useState, type ReactNode } from "react"
import { useRouteError, isRouteErrorResponse, Link } from "react-router"
import { getSupportLink } from "@/lib/env"

const MAX_DIAGNOSTIC_LENGTH = 300

function sanitizeDiagnosticText(input: string): string {
  const firstLine = input.split(/\r?\n/, 1)[0] ?? ""
  const withoutStack = firstLine.replace(/\s+at\s+\S+\s+\(.*$/, "")
  const redacted = withoutStack
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted]")
    .replace(
      /\b(access_token|refresh_token|id_token|token|apikey|api_key|secret|password|authorization)\s*[:=]\s*[^\s&;,"']+/gi,
      "$1=[redacted]",
    )
    .trim()

  if (!redacted) return "Unexpected error"
  return redacted.length > MAX_DIAGNOSTIC_LENGTH
    ? `${redacted.slice(0, MAX_DIAGNOSTIC_LENGTH)}...`
    : redacted
}

export function formatErrorDiagnostics(error: unknown): string {
  let name = "Error"
  let message = "An unexpected error occurred"

  if (isRouteErrorResponse(error)) {
    name = `RouteError ${error.status}`
    const dataMsg =
      typeof error.data === "object" &&
      error.data !== null &&
      "message" in error.data &&
      typeof (error.data as { message?: unknown }).message === "string"
        ? (error.data as { message: string }).message
        : error.statusText
    message = dataMsg || message
  } else if (error instanceof Error) {
    name = error.name || "Error"
    message = error.message || message
  } else if (typeof error === "string" && error.trim()) {
    message = error
  }

  const route = typeof window !== "undefined" ? window.location.pathname : "/"
  const timestamp = new Date().toISOString()

  return [
    `Error: ${sanitizeDiagnosticText(name)}`,
    `Message: ${sanitizeDiagnosticText(message)}`,
    `Route: ${route}`,
    `Timestamp: ${timestamp}`,
  ].join("\n")
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall back to textarea copy below
  }

  try {
    const ta = document.createElement("textarea")
    ta.value = text
    ta.setAttribute("readonly", "")
    ta.style.position = "fixed"
    ta.style.opacity = "0"
    document.body.appendChild(ta)
    ta.select()
    const copied = document.execCommand("copy")
    ta.remove()
    return copied
  } catch {
    return false
  }
}

type Props = { children: ReactNode }
type State = { hasError: boolean; error: unknown; copied: boolean }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null, copied: false }
  private copyTimer: ReturnType<typeof setTimeout> | null = null

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, error, copied: false }
  }
  componentDidCatch(error: unknown) {
    console.error("[ErrorBoundary]", error)
  }
  componentWillUnmount() {
    if (this.copyTimer) clearTimeout(this.copyTimer)
  }
  handleCopyDetails = async () => {
    const ok = await copyTextToClipboard(formatErrorDiagnostics(this.state.error))
    if (ok) {
      this.setState({ copied: true })
      if (this.copyTimer) clearTimeout(this.copyTimer)
      this.copyTimer = setTimeout(() => this.setState({ copied: false }), 2500)
    }
  }
  render() {
    if (this.state.hasError) {
      const supportLink = getSupportLink()
      const isExternalSupport = Boolean(supportLink?.startsWith("https:"))
      return (
        <div className="mx-auto max-w-lg p-6" role="alert">
          <h1 className="text-lg font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-ink-soft">
            {supportLink
              ? "Please try again or go back. If this keeps happening, contact support."
              : "Please try again or go back. You can copy the error details below to share when asking for help."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, error: null, copied: false })}
              className="min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-white"
            >
              Retry
            </button>
            <Link to="/trips" className="min-h-11 inline-flex items-center rounded-xl border border-hair px-4 text-sm font-semibold">
              Go to trips
            </Link>
            <button
              type="button"
              onClick={this.handleCopyDetails}
              className="min-h-11 rounded-xl border border-hair px-4 text-sm font-semibold"
            >
              {this.state.copied ? "Copied error details" : "Copy error details"}
            </button>
            {supportLink && (
              <a
                href={supportLink}
                {...(isExternalSupport ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="min-h-11 inline-flex items-center rounded-xl border border-hair px-4 text-sm font-semibold text-brand"
              >
                Contact support
              </a>
            )}
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export function RouteErrorBoundary() {
  const error = useRouteError()
  const [copied, setCopied] = useState(false)
  const supportLink = getSupportLink()
  const isExternalSupport = Boolean(supportLink?.startsWith("https:"))
  let title = "Something went wrong"
  let message = "An unexpected error occurred. Please try again or return to your trips."

  if (isRouteErrorResponse(error)) {
    title = `${error.status} — ${error.statusText}`
    message = error.data?.message || message
  } else if (error instanceof Error) {
    message = error.message
  }

  async function handleCopyDetails() {
    const ok = await copyTextToClipboard(formatErrorDiagnostics(error))
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    }
  }

  return (
    <main className="grid min-h-[60vh] place-items-center bg-canvas p-6 text-center" role="alert">
      <div className="max-w-md rounded-2xl border border-hair bg-surface p-8 shadow-sm">
        <span className="inline-block text-3xl mb-2">⚠️</span>
        <h1 className="text-xl font-bold tracking-tight text-ink">{title}</h1>
        <p className="mt-2 text-sm text-ink-soft">{message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 transition-colors"
          >
            Reload page
          </button>
          <Link
            to="/trips"
            className="min-h-11 inline-flex items-center rounded-xl border border-hair bg-surface px-5 text-sm font-semibold hover:bg-canvas transition-colors"
          >
            Back to trips
          </Link>
          <button
            type="button"
            onClick={handleCopyDetails}
            className="min-h-11 rounded-xl border border-hair bg-surface px-5 text-sm font-semibold hover:bg-canvas transition-colors"
          >
            {copied ? "Copied error details" : "Copy error details"}
          </button>
          {supportLink && (
            <a
              href={supportLink}
              {...(isExternalSupport ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="min-h-11 inline-flex items-center rounded-xl border border-hair bg-surface px-5 text-sm font-semibold text-brand hover:bg-canvas transition-colors"
            >
              Contact support
            </a>
          )}
        </div>
      </div>
    </main>
  )
}
