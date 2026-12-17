"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { apiFetch } from "@/frontend/lib/api-client"
import { LoginForm } from "@/frontend/features/admin/components/login-form"

export function AdminLoginClient() {
  const router = useRouter()

  useEffect(() => {
    let active = true
    apiFetch("/api/admin/session")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean } | null) => {
        if (active && data?.authenticated) {
          router.replace("/admin/dashboard")
        }
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [router])

  return (
    <main className="flex min-h-screen items-center justify-center bg-blush px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-white p-8 shadow-soft">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/logo/bloom-blossom-logo.png"
            alt="Bloom Blossom"
            width={116}
            height={81}
            className="h-16 w-auto object-contain"
          />
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground">
            Studio Admin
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
