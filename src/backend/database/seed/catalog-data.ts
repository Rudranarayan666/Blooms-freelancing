import 'server-only'
import type { Category, Product } from '@/shared/types/catalog'
import type { HamperConfig } from '@/shared/types/commerce'
import type { SiteContent } from '@/shared/types/site'

export const categories: Category[] = []

export const products: Product[] = []

export const defaultSiteContent: SiteContent = {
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
    'PREPAID ORDERS VIA UPI & WHATSAPP',
    'PERSONALISED GIFT NOTES INCLUDED FREE',
  ],
  banners: [],
  contactPhone: '7208912982',
  contactEmail: 'bloomblossom.customercare@gmail.com',
  contactAddress: 'Bloom Blossom, Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
  deliveryFee: 0,
  freeDeliveryAbove: 999,
  showFloatingWhatsApp: true,
  promiseTitle: 'Our Promise to You ♡',
  promiseBody:
    'Every bouquet and hamper is handcrafted at our Mumbra Kausa, Thane studio — with same-day fresh bouquet delivery across Mumbai & Thane, and safe pan-India dispatch for Hampers & Crochet Keepsakes.',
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
  policyOverrides: [],
}

export const defaultHamperConfigs: HamperConfig[] = []
