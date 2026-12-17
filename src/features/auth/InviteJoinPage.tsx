import { Link, useParams, useSearchParams } from "react-router"
import { ArrowLeft } from "lucide-react"
import { useAuth } from "@/lib/auth"
import { demoInviteCode } from "@/lib/demo"
import { AuthShell } from "@/components/navigation/AuthShell"
import { AppLayout } from "@/layouts/AppLayout"
import { FullPageSkeleton } from "@/components/feedback/Skeleton"
import { JoinTripForm } from "@/features/trips/JoinTripForm"

export function InviteJoinPage() {
  const { code: paramCode } = useParams()
  const [search] = useSearchParams()
  const { user, loading, isDemo } = useAuth()

  if (loading) return <FullPageSkeleton />

  const initialCode = paramCode ?? search.get("code") ?? ""
  const invitedEmail = search.get("email")

  if (user) {
    return (
      <AppLayout>
        <div className="mx-auto w-full max-w-[480px] py-4">
          <div className="pb-4">
            <Link
              to="/trips"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-ink-soft hover:bg-surface hover:text-ink transition-colors -ml-2"
            >
              <ArrowLeft size={16} /> Back to all trips
            </Link>
          </div>
          <div className="overflow-hidden rounded-2xl border border-hair bg-surface shadow-xs">
            <div className="border-b border-hair bg-canvas/40 px-7 py-6">
              <h1 className="text-2xl font-bold tracking-tight text-ink">Join a trip</h1>
              <p className="mt-1.5 text-xs text-ink-soft leading-5">
                {isDemo
                  ? `Explore the read-only sample with code ${demoInviteCode}.`
                  : "Enter an invite code to preview and join a shared trip."}
              </p>
            </div>
            <div className="p-7">
              <JoinTripForm initialCode={initialCode} invitedEmail={invitedEmail} />
            </div>
          </div>
        </div>
      </AppLayout>
    )
  }

  return (
    <AuthShell
      title="Join a trip"
      subtitle={
        isDemo
          ? `Explore the read-only sample with code ${demoInviteCode}.`
          : "Verify your email to join with an invitation."
      }
    >
      <JoinTripForm initialCode={initialCode} invitedEmail={invitedEmail} />
    </AuthShell>
  )
}
