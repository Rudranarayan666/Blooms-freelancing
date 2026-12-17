import fs from 'node:fs'
import path from 'node:path'

const rawApi = (process.env.NEXT_PUBLIC_API_BASE_URL || '').trim()
let apiOrigin = ''
if (rawApi) {
  try {
    apiOrigin = new URL(rawApi).origin
  } catch {
    apiOrigin = ''
  }
}

const connectSrc = [
  "'self'",
  ...(apiOrigin ? [apiOrigin] : []),
  'https://api.razorpay.com',
  'https://lumberjack.razorpay.com',
  'https://res.cloudinary.com',
  'https://cloudflareinsights.com',
  'https://challenges.cloudflare.com',
].join(' ')

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://static.cloudflareinsights.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://res.cloudinary.com https://*.googleapis.com https://*.gstatic.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src ${connectSrc}`,
  "frame-src 'self' https://www.google.com https://maps.google.com https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')

const headersFile = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  X-DNS-Prefetch-Control: off
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cross-Origin-Opener-Policy: same-origin-allow-popups
  X-Permitted-Cross-Domain-Policies: none
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  Content-Security-Policy: ${csp}

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable

/logo/*
  Cache-Control: public, max-age=604800

/admin
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-store, private, max-age=0

/admin/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-store, private, max-age=0

/account
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-store, private, max-age=0

/account/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-store, private, max-age=0

/checkout
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-store, private, max-age=0

/checkout/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-store, private, max-age=0
`

fs.writeFileSync(path.resolve(process.cwd(), 'public/_headers'), headersFile, 'utf8')
console.info(`[cloudflare-headers] wrote public/_headers (connect-src apiOrigin=${apiOrigin || 'same-origin'})`)
