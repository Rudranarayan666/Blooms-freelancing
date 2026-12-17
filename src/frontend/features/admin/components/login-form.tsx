"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Lock } from "lucide-react"
import { adminLogin } from "@/frontend/lib/admin-api"
import { Input } from "@/frontend/components/ui/input"
import { Label } from "@/frontend/components/ui/label"

export function LoginForm() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setPending(true)
    try {
      const fd = new FormData(e.currentTarget)
      const username = String(fd.get("username") ?? "").trim()
      const password = String(fd.get("password") ?? "")
      const res = await adminLogin(username, password)
      if (!res.ok) {
        setError(res.error || "Invalid credentials. Please try again.")
        return
      }
      router.replace("/admin/dashboard")
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="username">Username (Optional for Studio Owner)</Label>
        <Input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          placeholder="Leave blank for Owner or enter staff ID"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          placeholder="••••••••"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        <Lock className="h-4 w-4" aria-hidden />
        {pending ? "Checking..." : "Log in"}
      </button>
    </form>
  )
}
