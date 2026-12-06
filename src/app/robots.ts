import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://blossomblooms.vercel.app').replace(
    /\/+$/,
    '',
  )

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api', '/account', '/checkout'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  }
}
