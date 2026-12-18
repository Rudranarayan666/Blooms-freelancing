import 'dotenv/config'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import mongoose from 'mongoose'
import { assertProductionAuthEnv, isDbEnabled, isProduction } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { dispatchBackendRequest } from '@/server/router'
import { safeCompareStrings } from '@/backend/security/hmac-token'

const MAX_BODY_BYTES = 18 * 1024 * 1024 // Hard cap above largest image upload payload (16MB)

function toWebHeaders(rawHeaders: IncomingMessage['headers']): Headers {
  const headers = new Headers()
  for (const [key, val] of Object.entries(rawHeaders)) {
    if (val === undefined) continue
    if (Array.isArray(val)) {
      for (const item of val) headers.append(key, item)
    } else {
      headers.set(key, val)
    }
  }
  return headers
}

async function readIncomingBody(req: IncomingMessage, maxBytes: number): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (chunk: Buffer) => {
      total += chunk.byteLength
      if (total > maxBytes) {
        req.destroy()
        reject(Object.assign(new Error('Request payload too large'), { status: 413 }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function toWebRequest(req: IncomingMessage): Promise<Request> {
  const rawProto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim().toLowerCase()
  const proto = rawProto === 'https' ? 'https' : 'http'
  const proxySecret = process.env.PROXY_SHARED_SECRET?.trim()
  const providedSecret = String(req.headers['x-bb-proxy-secret'] || '').trim()
  const trustedProxy =
    proxySecret
      ? Boolean(providedSecret && safeCompareStrings(providedSecret, proxySecret))
      : process.env.TRUST_X_FORWARDED_HOST === 'true' || process.env.CLOUDFLARE_PROXY_ENABLED === 'true'
  const candidateHost = String(
    (trustedProxy ? req.headers['x-forwarded-host'] : undefined) || req.headers.host || 'localhost',
  )
    .split(',')[0]
    .trim()
  const host = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(candidateHost) ? candidateHost : 'localhost'
  const path = req.url && req.url.startsWith('/') ? req.url : '/'
  const url = `${proto}://${host}${path}`
  const headers = toWebHeaders(req.headers)
  const body = await readIncomingBody(req, MAX_BODY_BYTES)
  return new Request(url, {
    method: req.method || 'GET',
    headers,
    ...(body && body.byteLength > 0 ? { body: new Uint8Array(body) } : {}),
  })
}

async function writeWebResponse(nodeRes: ServerResponse, webRes: Response): Promise<void> {
  nodeRes.statusCode = webRes.status

  const setCookies =
    typeof (webRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
      ? (webRes.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : []

  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return
    nodeRes.setHeader(key, value)
  })
  if (setCookies.length > 0) {
    nodeRes.setHeader('set-cookie', setCookies)
  }

  if (!webRes.body) {
    nodeRes.end()
    return
  }

  const nodeStream = Readable.fromWeb(webRes.body as unknown as import('node:stream/web').ReadableStream)
  await new Promise<void>((resolve, reject) => {
    nodeStream.on('error', reject)
    nodeRes.on('finish', resolve)
    nodeStream.pipe(nodeRes)
  })
}

export function createBackendServer() {
  const server = http.createServer(async (req, res) => {
    const start = Date.now()
    try {
      const webReq = await toWebRequest(req)
      const webRes = await dispatchBackendRequest(webReq)
      await writeWebResponse(res, webRes)
      const pathname = (req.url || '/').split('?')[0]
      if (pathname !== '/health' && pathname !== '/api/health' && pathname !== '/ready') {
        console.info(
          JSON.stringify({
            ts: new Date().toISOString(),
            method: req.method,
            path: pathname,
            status: webRes.status,
            ms: Date.now() - start,
          }),
        )
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status ?? 500
      console.error('[render-backend] request error:', (err as Error)?.message || 'unknown')
      if (!res.headersSent) {
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(
          JSON.stringify({
            ok: false,
            error: status === 413 ? 'Payload too large' : isProduction() ? 'Internal server error' : ((err as Error)?.message || 'Internal error'),
          }),
        )
      } else {
        res.end()
      }
    }
  })
  // Slowloris / DoS socket hardening + safe keep-alive above Cloudflare proxy window
  server.requestTimeout = 30_000
  server.headersTimeout = 15_000
  server.keepAliveTimeout = 65_000
  return server
}

async function startServer() {
  assertProductionAuthEnv()
  if (isProduction() && process.env.RAZORPAY_KEY_ID?.trim().startsWith('rzp_test_')) {
    console.warn('[render-backend] WARNING: Razorpay is in TEST mode in production. Add live keys before accepting payments.')
  }
  if (isProduction() && process.env.NEXT_PUBLIC_EMAIL_AUTH_ENABLED !== 'false' && !process.env.RESEND_API_KEY?.trim()) {
    console.warn('[render-backend] WARNING: RESEND_API_KEY is not set; email+password signup & reset codes will return 503 until configured.')
  }

  if (isDbEnabled()) {
    await connectToDatabase()
    console.info('[render-backend] MongoDB Atlas connected & indexes verified.')
  } else if (isProduction()) {
    throw new Error('MONGODB_URI is required in production.')
  } else {
    console.warn('[render-backend] MONGODB_URI is not set; running in seed/fallback dev mode.')
  }

  const port = Number(process.env.PORT) || 4000
  const host = '0.0.0.0'
  const server = createBackendServer()

  server.listen(port, host, () => {
    console.info(`[render-backend] listening on http://${host}:${port}`)
  })

  let shuttingDown = false
  const shutdown = async (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
    console.info(`[render-backend] ${signal} received; closing server gracefully...`)
    await new Promise<void>((resolve) => server.close(() => resolve()))
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close().catch(() => null)
    }
    console.info('[render-backend] shutdown complete.')
    process.exit(0)
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[render-backend] startup failed:', (err as Error)?.message || err)
    process.exit(1)
  })
}
