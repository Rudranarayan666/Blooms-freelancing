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

export function jsonResponse(
  data: unknown,
  init: { status?: number; headers?: HeadersInit } = {},
): Response {
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json; charset=utf-8')
  }
  return new Response(JSON.stringify(data), {
    status: init.status ?? 200,
    headers,
  })
}

export function redirectResponse(location: string | URL, status: 301 | 302 | 303 | 307 | 308 = 307): Response {
  const headers = new Headers({
    Location: typeof location === 'string' ? location : location.toString(),
  })
  return new Response(null, { status, headers })
}

export function apiSuccess<T extends Record<string, unknown>>(
  data: T,
  status = 200,
  headers?: HeadersInit,
): Response {
  return jsonResponse({ ok: true, ...data }, { status, headers })
}

export function apiError(
  message: string,
  status = 400,
  code = 'REQUEST_FAILED',
  extra?: Record<string, unknown>,
): Response {
  return jsonResponse(
    { ok: false, error: message, code, ...(extra ?? {}) },
    { status },
  )
}
