import type { Metadata } from "next"
import Image from "next/image"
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
    <main className="flex min-h-screen items-center justify-center bg-blush px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-white p-8 shadow-soft">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/logo/bloom-blossom-logo.png"
            alt="Bloom Blossom"
            width={52}
            height={52}
            className="h-13 w-13 rounded-full object-cover"
          />
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground">
            Bloom Blossom Admin
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in with your studio password to manage the storefront.
          </p>
        </div>
        <LoginForm />
      </div>
    </main>
  )
}
