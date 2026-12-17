import type { Metadata } from "next"
import { AdminLoginClient } from "@/frontend/features/admin/components/admin-login-client"

export const metadata: Metadata = {
  title: "Bloom Blossom Admin",
  robots: { index: false, follow: false },
}

export default function AdminLoginPage() {
  return <AdminLoginClient />
}
