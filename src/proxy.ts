import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminToken } from '@/backend/auth/admin-token'
import { applyCorsHeaders, handleCorsPreflight } from '@/backend/security/cors'

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith('/api/')) {
    if (request.method === 'OPTIONS') {
      return handleCorsPreflight(request)
    }
    return applyCorsHeaders(NextResponse.next(), request)
  }

  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value
  if (!verifyAdminToken(token)) {
    return NextResponse.redirect(new URL('/admin', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/admin/dashboard/:path*', '/api/:path*'],
}
