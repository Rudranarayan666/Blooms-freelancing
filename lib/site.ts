export const site = {
  name: 'Bloom Blossom',
  tagline: 'Crafted With Patels, delivered With Love.',
  phone: '7208912982',
  phoneIntl: '917208912982',
  email: 'bloomblossom.customercare@gmail.com',
  address: 'Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Halima+Apt,+104,+Near+Gazi+Tower,+Kismat+Colony,+Mumbra+Kausa,+Thane+400612',
  mapEmbedUrl:
    'https://www.google.com/maps?q=Halima+Apt,+104,+Near+Gazi+Tower,+Kismat+Colony,+Mumbra+Kausa,+Thane+400612&output=embed',
  socials: {
    instagram: 'https://www.instagram.com/bloomblossom12',
    youtube: 'https://www.youtube.com/@BloomBlossom-12',
    maps: 'https://www.google.com/maps/search/?api=1&query=Halima+Apt,+104,+Near+Gazi+Tower,+Kismat+Colony,+Mumbra+Kausa,+Thane+400612',
  },
} as const

/** Build a wa.me click-to-chat deep link with a pre-filled message. */
export function whatsappLink(message: string) {
  return `https://wa.me/${site.phoneIntl}?text=${encodeURIComponent(message)}`
}

export const DEFAULT_WHATSAPP_MESSAGE =
  "Hi Bloom Blossom, I'd like to know more about your bouquets and gifts."

export function productInquiryMessage(productName: string) {
  return `Hi, I'm interested in ${productName}. Could you share the details?`
}
