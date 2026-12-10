"use server"

import { redirect } from "next/navigation"
import { headers } from "next/headers"
import { checkPassword, createSession, destroySession } from "@/backend/auth/admin-auth"
import { distributedRateLimit, getClientIp } from "@/backend/security/rate-limit"
import { isDbEnabled } from "@/backend/config/env"
import { logAdminAction } from "@/backend/admin/audit-service"

export type LoginState = { error?: string }

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const reqHeaders = await headers()
  const ip = getClientIp(reqHeaders)
  const identifier = `admin_login_${ip}`

  const rl = await distributedRateLimit(identifier, 5, 5 * 60 * 1000) // 5 attempts per 5 minutes per IP
  if (!rl.allowed) {
    return { error: `Too many login attempts. Please try again in ${rl.remainingSeconds} seconds.` }
  }

  const password = String(formData.get("password") ?? "")

  if (!checkPassword(password)) {
    const globalFail = await distributedRateLimit("admin_login_global_fail", 50, 10 * 60 * 1000)
    if (isDbEnabled()) {
      await logAdminAction({
        action: "auth.login_failed",
        entityType: "admin_auth",
        entityId: ip,
        summary: "Failed admin login attempt",
        ip,
      }).catch(() => null)
    }
    if (!globalFail.allowed) {
      return {
        error: `Admin login temporarily cooled down due to excessive failed attempts. Try again in ${globalFail.remainingSeconds} seconds.`,
      }
    }
    return { error: "Incorrect password. Please try again." }
  }
  await createSession()
  redirect("/admin/dashboard")
}

export async function logout() {
  await destroySession()
  redirect("/admin")
}
