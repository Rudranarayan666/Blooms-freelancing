import { NextResponse } from 'next/server'
import { isDbEnabled, isProduction } from '@/backend/config/env'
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

  const healthy = isProduction() ? dbConfigured && dbConnected : !dbConfigured || dbConnected

  return NextResponse.json(
    {
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      ...(!isProduction()
        ? {
            services: {
              database: dbConfigured ? (dbConnected ? 'connected' : 'unreachable') : 'disabled',
            },
          }
        : {}),
    },
    { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
