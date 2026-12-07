import type { Metadata } from "next"
import type { ReactNode } from "react"
import { redirect } from "next/navigation"
import { isAuthenticated } from "@/backend/auth/admin-auth"
import { AdminSidebar } from "@/frontend/features/admin/components/sidebar"
import { Toaster } from "@/frontend/components/ui/sonner"

export const metadata: Metadata = {
  title: "Dashboard — Bloom Blossom Admin",
  robots: { index: false, follow: false },
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  if (!(await isAuthenticated())) {
    redirect("/admin")
  }

  return (
    <div className="flex min-h-screen flex-col bg-muted md:flex-row">
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto p-5 md:p-8">{children}</main>
      <Toaster position="top-center" />
    </div>
  )
}
