import { QueryClientProvider } from "@tanstack/react-query"
import { queryClient } from "@/lib/queryClient"
import { AuthProvider } from "@/lib/auth"
import { ThemeProvider } from "@/lib/theme"
import { ToastProvider } from "@/components/feedback/ToastProvider"
import { OfflineBanner } from "@/components/feedback/OfflineBanner"
import { OfflineQueueSyncManager } from "@/lib/offlineExpenseQueue"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <OfflineQueueSyncManager />
            <OfflineBanner />
            {children}
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
