'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { apiFetch } from '@/frontend/lib/api-client'
import { AdminSidebar } from '@/frontend/features/admin/components/sidebar'
import { Toaster } from '@/frontend/components/ui/sonner'

export function AdminDashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [checked, setChecked] = useState(false)
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
    let active = true
    apiFetch('/api/admin/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean } | null) => {
        if (!active) return
        if (data?.authenticated) {
          setAuthorized(true)
        } else {
          router.replace('/admin')
        }
      })
      .catch(() => {
        if (active) router.replace('/admin')
      })
      .finally(() => {
        if (active) setChecked(true)
      })
    return () => {
      active = false
    }
  }, [router])

  if (!checked || !authorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-muted p-6 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-plum" aria-hidden />
        <p className="mt-3 text-sm text-muted-foreground">Verifying Studio Admin session...</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-muted md:flex-row">
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto p-5 md:p-8">{children}</main>
      <Toaster position="top-center" />
    </div>
  )
}
