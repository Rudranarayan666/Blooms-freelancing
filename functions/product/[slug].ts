/**
 * Cloudflare Pages Function: dynamic fallback for /product/<slug>.
 *
 * Pre-rendered static product HTML is served directly from the CDN for fast SEO.
 * If a product was added after the last build (or the build snapshot was empty),
 * Cloudflare serves the static /product/catalog-sync shell with HTTP 200 so the
 * browser URL stays /product/<slug> and LiveProductView fetches live data from /api/catalog/<slug>.
 */

type AssetFetcher = {
  fetch: (input: Request | string) => Promise<Response>
}

type PagesContext = {
  request: Request
  env: { ASSETS?: AssetFetcher }
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const assets = context.env.ASSETS
  if (!assets) {
    return new Response('Assets binding unavailable', { status: 500 })
  }

  const assetRes = await assets.fetch(context.request)
  if (assetRes.status !== 404) {
    return assetRes
  }

  const url = new URL(context.request.url)
  // Do not substitute HTML for Next.js RSC payload (.txt) or static asset requests.
  if (/\.(txt|json|xml|js|css|png|jpe?g|webp|svg|ico)$/i.test(url.pathname)) {
    return assetRes
  }

  const fallbackUrl = new URL('/product/catalog-sync', url.origin)
  const fallbackRes = await assets.fetch(
    new Request(fallbackUrl.toString(), { method: 'GET' }),
  )
  if (!fallbackRes.ok) {
    return assetRes
  }

  const headers = new Headers(fallbackRes.headers)
  headers.set('Cache-Control', 'public, max-age=60, s-maxage=300')
  return new Response(fallbackRes.body, {
    status: 200,
    headers,
  })
}
