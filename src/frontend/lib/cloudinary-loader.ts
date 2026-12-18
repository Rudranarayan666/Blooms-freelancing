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
      // Strip any chained leading Cloudinary transformation segments so transforms never duplicate
      let cleanRest = rest
      while (/^(?:[a-z]{1,3}_[^/]+,)*[a-z]{1,3}_[^/]+\//i.test(cleanRest)) {
        const match = cleanRest.match(/^((?:[a-z]{1,3}_[^/]+,)*[a-z]{1,3}_[^/]+)\//i)
        if (!match || !/(?:^|,)(?:f_|q_|w_|h_|c_|fl_|ar_|dpr_|e_|g_|t_)/i.test(match[1])) break
        cleanRest = cleanRest.slice(match[0].length)
      }
      const transforms = ['f_auto', 'c_limit', `w_${width}`, `q_${quality || 'auto'}`].join(',')
      parsed.pathname = `${prefix}${transforms}/${cleanRest}`
      return parsed.toString()
    }
  } catch {
    // Non-URL strings returned untouched
  }

  return src
}
