"use server"

import { redirect } from "next/navigation"
import { headers } from "next/headers"
import {
  authenticateAdminCredentials,
  createSession,
  destroySession,
  getAdminSession,
} from "@/backend/auth/admin-auth"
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

  const username = String(formData.get("username") ?? "").trim()
  const password = String(formData.get("password") ?? "")

  const authResult = await authenticateAdminCredentials(username, password)
  if (!authResult.ok) {
    if (isDbEnabled()) {
      await logAdminAction({
        action: "auth.login_failed",
        entityType: "admin_auth",
        entityId: username || ip,
        summary: "Failed admin login attempt",
        ip,
      }).catch(() => null)
    }
    return { error: "Invalid credentials. Please try again." }
  }

  await createSession({
    adminRole: authResult.adminRole,
    adminId: authResult.adminId,
  })

  if (isDbEnabled()) {
    await logAdminAction({
      action: "auth.login_success",
      entityType: "admin_auth",
      entityId: authResult.adminId,
      actorRole: authResult.adminRole,
      actorId: authResult.adminId,
      summary: `${authResult.displayName} (${authResult.adminRole}) signed in`,
      ip,
    }).catch(() => null)
  }
  redirect("/admin/dashboard")
}

export async function logout() {
  const reqHeaders = await headers()
  const ip = getClientIp(reqHeaders)
  const session = await getAdminSession().catch(() => null)
  await destroySession()
  if (isDbEnabled()) {
    await logAdminAction({
      action: "auth.logout",
      entityType: "admin_auth",
      entityId: session?.adminId || ip,
      actorRole: session?.adminRole,
      actorId: session?.adminId,
      summary: `Admin signed out${session ? ` (${session.adminRole})` : ""}`,
      ip,
    }).catch(() => null)
  }
  redirect("/admin")
}
