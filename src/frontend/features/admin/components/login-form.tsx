"use client"

import { useActionState } from "react"
import { Lock } from "lucide-react"
import { login, type LoginState } from "@/app/admin/actions"
import { Input } from "@/frontend/components/ui/input"
import { Label } from "@/frontend/components/ui/label"

const initialState: LoginState = {}

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState)

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Enter Password</Label>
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

      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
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
