"use server"

import { redirect } from "next/navigation"
import { headers } from "next/headers"
import { checkPassword, createSession, destroySession } from "@/lib/admin-auth"
import { rateLimit, getRemainingTime } from "@/lib/rate-limit"

export type LoginState = { error?: string }

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const reqHeaders = await headers()
  const ip = reqHeaders.get("x-forwarded-for") ?? "127.0.0.1"
  const identifier = `admin_login_${ip}`

  if (!rateLimit(identifier, 5, 5 * 60 * 1000)) { // 5 attempts per 5 minutes
    const remaining = getRemainingTime(identifier)
    return { error: `Too many login attempts. Please try again in ${remaining} seconds.` }
  }

  const password = String(formData.get("password") ?? "")
  console.log("HASH FROM ENV:", process.env.ADMIN_PASSWORD_HASH)
  console.log("Input:", password)
  console.log("Check:", checkPassword(password))
  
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
