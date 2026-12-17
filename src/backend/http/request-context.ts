import { AsyncLocalStorage } from 'node:async_hooks'

export type CookieSerializeOptions = {
  httpOnly?: boolean
  secure?: boolean
  sameSite?: 'lax' | 'strict' | 'none'
  path?: string
  maxAge?: number
}

type RequestStore = {
  req: Request
  setCookies: string[]
}

const requestContextStorage = new AsyncLocalStorage<RequestStore>()

/**
 * Serializes a Set-Cookie header value without any framework dependency.
 */
export function serializeCookie(
  name: string,
  value: string,
  options: CookieSerializeOptions = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`]
  parts.push(`Path=${options.path || '/'}`)
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`)
    if (options.maxAge <= 0) {
      parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT')
    }
  }
  if (options.httpOnly !== false) {
    parts.push('HttpOnly')
  }
  const sameSite = options.sameSite ?? 'lax'
  const sameSiteCap =
    sameSite === 'strict' ? 'Strict' : sameSite === 'none' ? 'None' : 'Lax'
  parts.push(`SameSite=${sameSiteCap}`)
  if (options.secure || sameSite === 'none') {
    parts.push('Secure')
  }
  return parts.join('; ')
}

/**
 * Parses a single named cookie from either an explicit Request or the active ALS context.
 */
export function getRequestCookie(name: string, explicitReq?: Request): string | undefined {
  const req = explicitReq ?? requestContextStorage.getStore()?.req
  const header = req?.headers.get('cookie')
  if (!header) return undefined
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim())
      } catch {
        return part.slice(eq + 1).trim()
      }
    }
  }
  return undefined
}

/**
 * Returns the active request headers when inside a standalone backend HTTP request.
 */
export function getActiveRequestHeaders(): Headers | undefined {
  return requestContextStorage.getStore()?.req.headers
}

/**
 * Queues a Set-Cookie header onto the active HTTP response if running inside runWithRequestContext.
 */
export function queueResponseCookie(
  name: string,
  value: string,
  options: CookieSerializeOptions = {},
): string {
  const serialized = serializeCookie(name, value, options)
  const store = requestContextStorage.getStore()
  if (store) {
    store.setCookies.push(serialized)
  }
  return serialized
}

/**
 * Returns all queued Set-Cookie headers for cloning onto a Response.
 */
export function appendQueuedCookies(res: Response, cookiesToAppend: string[]): Response {
  if (cookiesToAppend.length === 0) return res
  const headers = new Headers(res.headers)
  const existingCookies =
    typeof (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
      ? (headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : []
  const existingNames = new Set(
    existingCookies
      .map((line) => line.split('=')[0]?.trim())
      .filter(Boolean),
  )
  for (const c of cookiesToAppend) {
    const cookieName = c.split('=')[0]?.trim()
    if (cookieName && existingNames.has(cookieName)) continue
    headers.append('Set-Cookie', c)
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  })
}

/**
 * Runs a Web Request -> Response handler with AsyncLocalStorage request cookie/response support.
 */
export async function runWithRequestContext(
  req: Request,
  handler: () => Promise<Response>,
): Promise<Response> {
  const store: RequestStore = { req, setCookies: [] }
  const res = await requestContextStorage.run(store, handler)
  return appendQueuedCookies(res, store.setCookies)
}
