import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { ADMIN_COOKIE_NAME, verifyAdminToken } from "@/backend/auth/admin-token"

export function proxy(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value
  if (!verifyAdminToken(token)) {
    return NextResponse.redirect(new URL("/admin", request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/admin/dashboard/:path*"],
}
