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

export const defaultSiteContent = {
  heroHeadline: 'Handmade bouquets & gifts, crafted with love',
  heroSubtext:
    'Fresh flowers, chocolate bouquets, hampers and more — handcrafted in Mumbra Kausa and delivered with care.',
  heroImage: '',
  aboutTitle: 'Crafted with patience, delivered with love',
  aboutBody:
    'Bloom Blossom began as a small home boutique in Mumbra Kausa with a simple belief: every gift should feel personal. Today we handcraft bouquets, hampers, and keepsakes for birthdays, weddings, and every little celebration in between.',
  announcement: 'Free delivery on orders above ₹999 in Mumbra & Kausa',
  announcementEnabled: true,
  announcementHighlights: [
    'HANDCRAFTED FRESH TO ORDER IN THANE',
    'PREPAID VIA RAZORPAY & OPTIONAL ADVANCE',
    'PERSONALISED GIFT NOTES INCLUDED FREE',
  ],
  banners: [] as string[],
  contactPhone: '7208912982',
  contactEmail: 'bloomblossom.customercare@gmail.com',
  contactAddress:
    'Bloom Blossom, Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
  deliveryFee: 0,
  freeDeliveryAbove: 999,
  showFloatingWhatsApp: true,
  promiseTitle: 'Our Promise to You ♡',
  promiseBody:
    'Every bouquet and hamper is handcrafted at our Mumbra Kausa, Thane studio — with fresh bouquet delivery across Mumbai & Thane in 24–48 hours (same-day on request via WhatsApp), and safe pan-India dispatch for hampers and keepsake gifts.',
  promiseFooter: 'Unique Gifts. Special Moments. ♡',
  instagramUrl: 'https://www.instagram.com/bloomblossom12',
  youtubeUrl: 'https://www.youtube.com/@BloomBlossom-12',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=19.1672,73.0280',
  mapEmbedUrl:
    'https://www.google.com/maps?q=loc:19.1672,73.0280+(Bloom+Blossom+Boutique,+Halima+Apt,+Mumbra+Kausa,+Thane+400612)&z=16&iwloc=A&output=embed',
  featuredSectionTitle: 'The popular picks',
  showCollections: true,
  showGiftDiscovery: true,
  trustPillars: [
    {
      title: 'Crafted fresh to order',
      body: 'Nothing sits pre-packed on a shelf. Each bouquet and hamper is arranged after your order is confirmed.',
    },
    {
      title: 'Transparent flower substitutions',
      body: 'If a seasonal flower or ribbon shade runs low, we substitute with equal or higher value—or confirm with you first.',
    },
    {
      title: 'Mumbai fresh & pan-India gifts',
      body: 'Fresh bouquets dispatch within Mumbai & Thane in 24–48 hours. Hampers and crochet keepsakes ship across India.',
    },
  ],
  aboutHighlights: [
    {
      title: 'Handmade to Order',
      body: 'Nothing sits on a shelf. Every bouquet and hamper is crafted the moment your prepaid order is confirmed.',
    },
    {
      title: 'For Every Occasion',
      body: 'Birthdays, anniversaries, proposals, weddings, and nikah ceremonies — curated bouquets and hampers designed for the moment.',
    },
    {
      title: 'Direct Studio Care',
      body: 'Message our Thane team on WhatsApp for custom ribbon themes, colour requests, or express Mumbai delivery slots.',
    },
  ],
  policyOverrides: [] as { slug: string; title: string; body: string }[],
}
