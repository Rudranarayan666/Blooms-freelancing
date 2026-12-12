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
  const progressiveIdentifier = `admin_login_lock_${ip}`

  const [rl, progressiveLock] = await Promise.all([
    distributedRateLimit(identifier, 5, 5 * 60 * 1000),
    distributedRateLimit(progressiveIdentifier, 12, 30 * 60 * 1000),
  ])
  if (!rl.allowed || !progressiveLock.allowed) {
    const wait = !progressiveLock.allowed ? progressiveLock.remainingSeconds : rl.remainingSeconds
    return { error: `Too many login attempts. Please try again in ${wait} seconds.` }
  }

  const password = String(formData.get("password") ?? "")

  if (!checkPassword(password)) {
    if (isDbEnabled()) {
      await logAdminAction({
        action: "auth.login_failed",
        entityType: "admin_auth",
        entityId: ip,
        summary: "Failed admin login attempt",
        ip,
      }).catch(() => null)
    }
    return { error: "Invalid credentials. Please try again." }
  }
  await createSession()
  if (isDbEnabled()) {
    await logAdminAction({
      action: "auth.login_success",
      entityType: "admin_auth",
      entityId: ip,
      summary: "Admin signed in",
      ip,
    }).catch(() => null)
  }
  redirect("/admin/dashboard")
}

export async function logout() {
  const reqHeaders = await headers()
  const ip = getClientIp(reqHeaders)
  await destroySession()
  if (isDbEnabled()) {
    await logAdminAction({
      action: "auth.logout",
      entityType: "admin_auth",
      entityId: ip,
      summary: "Admin signed out",
      ip,
    }).catch(() => null)
  }
  redirect("/admin")
}
