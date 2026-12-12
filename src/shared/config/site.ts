export const DEFAULT_PRODUCT_IMAGE = '/logo/bloom-blossom-logo.png'

export const site = {
  name: 'Bloom Blossom',
  tagline: 'Unique Gifts. Special Moments.',
  phone: '7208912982',
  phoneIntl: '917208912982',
  email: 'bloomblossom.customercare@gmail.com',
  address: 'Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=19.1672,73.0280',
  mapEmbedUrl:
    'https://www.google.com/maps?q=loc:19.1672,73.0280+(Bloom+Blossom+Boutique,+Halima+Apt,+Mumbra+Kausa,+Thane+400612)&z=16&iwloc=A&output=embed',
  socials: {
    instagram: 'https://www.instagram.com/bloomblossom12',
    youtube: 'https://www.youtube.com/@BloomBlossom-12',
    maps: 'https://www.google.com/maps/search/?api=1&query=19.1672,73.0280',
  },
} as const

/** Normalizes an Indian/international phone string to digits with country code. */
export function normalizeWhatsAppDigits(phone?: string): string {
  const digits = (phone || site.phoneIntl).replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  if (digits.length > 10) return digits
  return site.phoneIntl
}

/** Build a wa.me click-to-chat deep link using live studio phone or site fallback. */
export function whatsappLink(message: string, phoneOverride?: string) {
  const target = normalizeWhatsAppDigits(phoneOverride)
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`
}

export const DEFAULT_WHATSAPP_MESSAGE =
  "Hi Bloom Blossom, I'd like to know more about your bouquets and gifts."

export function productInquiryMessage(productName: string) {
  return `Hi, I'm interested in ${productName}. Could you share the details?`
}

/**
 * Validates that an embed URL points to HTTPS Google Maps and upgrades legacy
 * unpinned Thane street queries to the coordinate-pinned boutique marker URL.
 */
export function safeGoogleMapsEmbedUrl(raw?: string): string {
  if (!raw) return site.mapEmbedUrl
  try {
    const parsed = new URL(raw)
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.google.com' ||
        parsed.hostname === 'maps.google.com' ||
        parsed.hostname === 'google.com')
    ) {
      const normalized = parsed.toString()
      const hasCoordinates =
        /loc:[-\d.]+,[-\d.]+/i.test(normalized) ||
        /[?&]ll=[-\d.]+,[-\d.]+/i.test(normalized) ||
        /!1d[-\d.]+/i.test(normalized) ||
        /\/maps\/embed/i.test(parsed.pathname)
      if (!hasCoordinates && /halima/i.test(normalized)) {
        return site.mapEmbedUrl
      }
      return normalized
    }
  } catch {
    // fallback to default boutique map
  }
  return site.mapEmbedUrl
}

/**
 * Ensures external anchor targets use explicit https:// protocol, blocking javascript: or data: URIs.
 */
export function safeExternalHttpsUrl(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback
  try {
    const parsed = new URL(raw.trim())
    return parsed.protocol === 'https:' ? parsed.toString() : fallback
  } catch {
    return fallback
  }
}
