import { NextResponse } from 'next/server'
import {
  isCloudinaryEnabled,
  isDbEnabled,
  isFirebaseAdminEnabled,
  isRazorpayEnabled,
  isShiprocketEnabled,
} from '@/backend/config/env'
import { pingDatabase } from '@/backend/database/mongodb'

export const dynamic = 'force-dynamic'

export async function GET() {
  const dbConfigured = isDbEnabled()
  let dbConnected = false

  if (dbConfigured) {
    try {
      dbConnected = await pingDatabase()
    } catch (error) {
      console.error('[health] database ping failed:', error)
      dbConnected = false
    }
  }

  const healthy = !dbConfigured || dbConnected

  return NextResponse.json(
    {
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        database: dbConfigured ? (dbConnected ? 'connected' : 'unreachable') : 'disabled',
        cloudinary: isCloudinaryEnabled() ? 'configured' : 'disabled',
        firebaseAuth: isFirebaseAdminEnabled() ? 'configured' : 'disabled',
        razorpay: isRazorpayEnabled() ? 'configured' : 'disabled',
        shiprocket: isShiprocketEnabled() ? 'configured' : 'disabled',
      },
    },
    { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
