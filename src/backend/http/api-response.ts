import 'server-only'
import { NextResponse } from 'next/server'

export class AppError extends Error {
  readonly status: number
  readonly code: string

  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
  }
}

export function apiSuccess<T extends Record<string, unknown>>(
  data: T,
  status = 200,
  headers?: HeadersInit,
) {
  return NextResponse.json({ ok: true, ...data }, { status, headers })
}

export function apiError(
  message: string,
  status = 400,
  code = 'REQUEST_FAILED',
  extra?: Record<string, unknown>,
) {
  return NextResponse.json(
    { ok: false, error: message, code, ...(extra ?? {}) },
    { status },
  )
}
