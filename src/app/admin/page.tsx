import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { isAuthenticated } from "@/backend/auth/admin-auth"
import { LoginForm } from "@/frontend/features/admin/components/login-form"

export const metadata: Metadata = {
  title: "Bloom Blossom Admin",
  robots: { index: false, follow: false },
}

export default async function AdminLoginPage() {
  if (await isAuthenticated()) {
    redirect("/admin/dashboard")
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-sm">
        <div className="mb-6 text-center">
          <h1 className="font-serif text-2xl text-foreground">Bloom Blossom Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Enter the shared password to continue.</p>
        </div>
        <LoginForm />
      </div>
    </main>
  )
}
