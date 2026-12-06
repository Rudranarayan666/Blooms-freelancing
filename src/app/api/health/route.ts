import { NextResponse } from 'next/server'
import { isDbEnabled } from '@/config/env'
import { connectToDatabase } from '@/server/database/mongodb'
import mongoose from 'mongoose'

export const dynamic = 'force-dynamic'

/** Health check endpoint for Render web service and uptime monitors. */
export async function GET() {
  if (!isDbEnabled()) {
    return NextResponse.json(
      { ok: true, db: 'disabled', timestamp: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    await connectToDatabase()
    const ready = mongoose.connection.readyState === 1
    return NextResponse.json(
      { ok: ready, db: ready ? 'connected' : 'connecting', timestamp: new Date().toISOString() },
      { status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return NextResponse.json(
      { ok: false, db: 'error', timestamp: new Date().toISOString() },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
