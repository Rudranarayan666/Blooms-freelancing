export const site = {
  name: 'Bloom Blossom',
  tagline: 'Crafted With Petals, Delivered With Love.',
  phone: '7208912982',
  phoneIntl: '917208912982',
  email: 'bloomblossom.customercare@gmail.com',
  address: 'Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Halima+Apt,+Near+Gazi+Tower,+Mumbra,+Thane',
  mapEmbedUrl:
    'https://www.google.com/maps?q=Halima+Apt,+Near+Gazi+Tower,+Mumbra,+Thane&output=embed',
  socials: {
    instagram: 'https://www.instagram.com/bloomblossom12',
    youtube: 'https://www.youtube.com/@BloomBlossom-12',
    maps: 'https://www.google.com/maps/search/?api=1&query=Halima+Apt,+104,+Near+Gazi+Tower,+Kismat+Colony,+Mumbra+Kausa,+Thane+400612',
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
