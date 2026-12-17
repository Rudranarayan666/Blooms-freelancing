export default function cloudinaryLoader({
  src,
  width,
  quality,
}: {
  src: string
  width: number
  quality?: number
}): string {
  if (!src) return ''
  // Local static assets in /public (brand logo, static placeholders) load directly from Cloudflare Pages
  if (src.startsWith('/') || src.startsWith('data:') || src.startsWith('blob:')) {
    return src
  }

  try {
    const parsed = new URL(src)
    if (parsed.hostname === 'res.cloudinary.com' && parsed.pathname.includes('/image/upload/')) {
      const marker = '/image/upload/'
      const idx = parsed.pathname.indexOf(marker)
      const prefix = parsed.pathname.slice(0, idx + marker.length)
      const rest = parsed.pathname.slice(idx + marker.length)
      // Avoid duplicating transforms if URL already begins with f_auto/w_/c_
      const cleanRest = rest.replace(/^(?:[a-z]_[^/]+,)*[a-z]_[^/]+\/(?=v\d+\/|[^/]+\/)/i, (m) => {
        return /(?:^|,)(?:f_auto|q_auto|w_\d+|c_limit)/.test(m) ? '' : m
      })
      const transforms = ['f_auto', 'c_limit', `w_${width}`, `q_${quality || 'auto'}`].join(',')
      parsed.pathname = `${prefix}${transforms}/${cleanRest}`
      return parsed.toString()
    }
  } catch {
    // Non-URL strings returned untouched
  }

  return src
}
