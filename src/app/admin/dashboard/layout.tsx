import type { Metadata } from "next"
import type { ReactNode } from "react"
import { AdminDashboardShell } from "@/frontend/features/admin/components/admin-dashboard-shell"

export const metadata: Metadata = {
  title: "Dashboard — Bloom Blossom Admin",
  robots: { index: false, follow: false },
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <AdminDashboardShell>{children}</AdminDashboardShell>
}
