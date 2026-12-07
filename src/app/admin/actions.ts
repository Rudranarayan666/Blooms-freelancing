"use server"

import { redirect } from "next/navigation"
import { headers } from "next/headers"
import { checkPassword, createSession, destroySession } from "@/backend/auth/admin-auth"
import { distributedRateLimit, getClientIp } from "@/backend/security/rate-limit"

export type LoginState = { error?: string }

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const reqHeaders = await headers()
  const ip = getClientIp(reqHeaders)
  const identifier = `admin_login_${ip}`

  const rl = await distributedRateLimit(identifier, 5, 5 * 60 * 1000)
  if (!rl.allowed) {
    return { error: `Too many login attempts. Please try again in ${rl.remainingSeconds} seconds.` }
  }

  const password = String(formData.get("password") ?? "")

  if (!checkPassword(password)) {
    return { error: "Incorrect password. Please try again." }
  }
  await createSession()
  redirect("/admin/dashboard")
}

export async function logout() {
  await destroySession()
  redirect("/admin")
}
