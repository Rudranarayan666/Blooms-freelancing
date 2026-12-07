"use server"

import { redirect } from "next/navigation"
import { headers } from "next/headers"
import { checkPassword, createSession, destroySession } from "@/backend/auth/admin-auth"
import { getClientIp, rateLimit, getRemainingTime } from "@/backend/security/rate-limit"

export type LoginState = { error?: string }

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const reqHeaders = await headers()
  const ip = getClientIp(reqHeaders)
  const identifier = `admin_login_${ip}`

  if (!rateLimit(identifier, 5, 5 * 60 * 1000)) { // 5 attempts per 5 minutes per IP
    const remaining = getRemainingTime(identifier)
    return { error: `Too many login attempts. Please try again in ${remaining} seconds.` }
  }
  if (!rateLimit('admin_login_global', 25, 10 * 60 * 1000)) { // Global spray guard
    return { error: 'Too many failed login attempts across the admin portal. Please wait a few minutes.' }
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
