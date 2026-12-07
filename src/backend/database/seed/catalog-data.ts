import 'server-only'
import type { Category, Product } from '@/shared/types/catalog'
import type { SiteContent } from '@/shared/types/site'

export const categories: Category[] = [
  {
    slug: 'best-seller',
    label: '👑 Best Seller',
    name: 'Best Seller',
    blurb: 'Our most-loved bouquets and gifts, chosen by hundreds of happy customers.',
  },
  {
    slug: 'cake',
    label: '🎂 Cake',
    name: 'Cake',
    blurb: 'Freshly paired cakes to go alongside your bouquet or hamper.',
  },
  {
    slug: 'trending',
    label: '🔥 Trending',
    name: 'Trending',
    blurb: 'The designs everyone is ordering right now — fresh, fun, and photo-ready.',
  },
  {
    slug: 'hamper',
    label: '🎁 Hamper',
    name: 'Hamper',
    blurb: 'Curated gift boxes for every occasion — accessories, chocolates, and more.',
  },
  {
    slug: 'artificial',
    label: '✨ Artificial',
    name: 'Artificial',
    blurb: 'Long-lasting artificial arrangements that stay beautiful for years.',
  },
  {
    slug: 'chocolate',
    label: '🍫 Chocolate',
    name: 'Chocolate',
    blurb: 'Handmade chocolate bouquets — as delicious as they are gorgeous.',
  },
  {
    slug: 'for-mans',
    label: "🤵 For Man's",
    name: "For Man's",
    blurb: 'Thoughtful bouquets and hampers made for the men in your life.',
  },
  {
    slug: 'real',
    label: '🌹 Real',
    name: 'Real',
    blurb: 'Fresh, real flower bouquets, handcrafted the moment you order.',
  },
  {
    slug: 'single-rose',
    label: '🥀 Single Rose',
    name: 'Single Rose',
    blurb: 'One perfect rose, beautifully wrapped — simple and unforgettable.',
  },
  {
    slug: 'girls',
    label: '🎀 Girls',
    name: 'Girls',
    blurb: "Pretty, personalised picks she'll love.",
  },
  {
    slug: 'crochet',
    label: '🧶 Crochet',
    name: 'Crochet',
    blurb: 'Handmade crochet flowers that never wilt — a keepsake that lasts forever.',
  },
  {
    slug: 'money-bouquet',
    label: '💸 Money Bouquet',
    name: 'Money Bouquet',
    blurb: 'A creative, memorable way to gift cash for any celebration.',
  },
  {
    slug: 'wedding-nikah',
    label: '💍 Wedding / Nikah Specials',
    name: 'Wedding / Nikah Specials',
    blurb: 'Elegant arrangements designed for your big day.',
  },
  {
    slug: 'valentine-s-special',
    label: "💖 Valentine's Special",
    name: "Valentine's Special",
    blurb: 'Romantic roses, chocolates, and love-note gifts curated for special dates.',
  },
]

export const products: Product[] = [
  {
    slug: 'mini-premium-girls-hamper',
    name: "Mini Premium Girl's Hamper",
    price: 1099,
    originalPrice: 1299,
    images: ['/products/girls-hamper.png', '/products/pink-bouquet.png'],
    categories: ['hamper', 'girls', 'best-seller'],
    description:
      "Mini Premium Girl's Hamper — a curated box of accessories, chocolates, and a mini blush bouquet, wrapped in premium paper with a satin ribbon. Perfect for birthdays & just-because surprises.",
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'ladies-accessories-bouquet',
    name: 'Ladies Accessories Bouquet',
    price: 1599,
    images: ['/products/girls-hamper.png', '/products/mixed-bouquet.png'],
    categories: ['girls', 'trending', 'hamper'],
    description:
      'Ladies Accessories Bouquet — handcrafted with a mix of pretty accessories arranged like blooms, wrapped in blush paper with gold ribbon. Perfect for birthdays & anniversaries.',
    availability: 'made-to-order',
  },
  {
    slug: 'chocolate-teddy-combo',
    name: 'Chocolate + Bouquet & Teddy Bear Combo',
    price: 1499,
    originalPrice: 1899,
    images: ['/products/teddy-combo.png', '/products/chocolate-bouquet.png'],
    categories: ['chocolate', 'hamper', 'best-seller'],
    description:
      'Chocolate + Bouquet & Teddy Bear Combo — a flower bouquet, assorted chocolates, and a soft teddy bear tied together, wrapped in premium paper. Perfect for anniversaries & proposals.',
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'wedding-bag-bouquet',
    name: 'Wedding Bag Bouquet',
    price: 1499,
    originalPrice: 1799,
    images: ['/products/wedding-bouquet.png', '/products/mixed-bouquet.png'],
    categories: ['wedding-nikah', 'trending'],
    description:
      "Wedding Bag Bouquet — handcrafted with fresh roses & baby's breath in an elegant carry bag, wrapped in premium paper with satin ribbon. Perfect for weddings & nikah ceremonies.",
    availability: 'made-to-order',
  },
  {
    slug: 'premium-hijab-bouquet',
    name: 'Premium Hijab Bouquet',
    price: 1299,
    images: ['/products/mixed-bouquet.png', '/products/wedding-bouquet.png'],
    categories: ['wedding-nikah', 'girls', 'trending'],
    description:
      'Premium Hijab Bouquet — a graceful arrangement of a premium hijab styled with flowers, wrapped in elegant paper. Perfect for nikah ceremonies & thoughtful gifting.',
    availability: 'made-to-order',
  },
  {
    slug: 'premium-mesh-bouquet',
    name: 'Premium Mesh Bouquet',
    price: 1199,
    images: ['/products/mixed-bouquet.png', '/products/pink-bouquet.png'],
    categories: ['artificial', 'trending'],
    description:
      'Premium Mesh Bouquet — handcrafted with artificial blooms in soft mesh wrapping and a satin ribbon. Perfect for long-lasting décor & keepsake gifting.',
    availability: 'in-stock',
  },
  {
    slug: 'blue-rose-bouquet',
    name: 'Blue Rose Bouquet',
    price: 199,
    images: ['/products/single-rose.png'],
    categories: ['single-rose', 'real', 'trending'],
    description:
      'Blue Rose Bouquet — a striking blue-tinted rose wrapped in premium black paper with a ribbon. Perfect for a unique, budget-friendly surprise.',
    availability: 'in-stock',
  },
  {
    slug: 'red-lighting-bouquet',
    name: 'Red Lighting Bouquet',
    price: 799,
    images: ['/products/red-rose-bouquet.png'],
    categories: ['real', 'best-seller', 'trending'],
    description:
      'Red Lighting Bouquet — fresh red roses arranged with soft fairy lights, wrapped in premium black paper with gold ribbon. Perfect for proposals & anniversaries.',
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'mini-premium-mens-hamper',
    name: "Mini Premium Men's Hamper",
    price: 999,
    images: ['/products/teddy-combo.png', '/products/chocolate-bouquet.png'],
    categories: ['for-mans', 'hamper'],
    description:
      "Mini Premium Men's Hamper — a smart box of chocolates and thoughtful add-ons paired with a compact bouquet. Perfect for the men in your life on birthdays & anniversaries.",
    availability: 'in-stock',
  },
  {
    slug: 'premium-chocolate-bouquet',
    name: 'Premium Chocolate Bouquet',
    price: 1299,
    images: ['/products/chocolate-bouquet.png', '/products/teddy-combo.png'],
    categories: ['chocolate', 'best-seller'],
    description:
      'Premium Chocolate Bouquet — handcrafted with assorted premium chocolates arranged like flowers, wrapped in premium black paper with gold ribbon. Perfect for celebrations & sweet surprises.',
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'double-shade-bouquet',
    name: 'Double Shade Bouquet',
    price: 899,
    images: ['/products/pink-bouquet.png', '/products/red-rose-bouquet.png'],
    categories: ['real', 'trending'],
    description:
      "Double Shade Bouquet — fresh roses in two blended shades with baby's breath, wrapped in premium paper with satin ribbon. Perfect for anniversaries & birthdays.",
    availability: 'in-stock',
  },
  {
    slug: 'classic-red-rose-bouquet',
    name: 'Classic Red Rose Bouquet',
    price: 899,
    images: ['/products/red-rose-bouquet.png'],
    categories: ['real', 'best-seller', 'single-rose'],
    description:
      "Classic Red Rose Bouquet — a dozen fresh red roses & baby's breath, wrapped in premium black paper with satin ribbon. Perfect for anniversaries & proposals.",
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'blush-pink-bouquet',
    name: 'Blush Pink Bouquet',
    price: 749,
    images: ['/products/pink-bouquet.png'],
    categories: ['real', 'girls', 'trending'],
    description:
      'Blush Pink Bouquet — soft pink roses wrapped in blush paper with a satin ribbon. Perfect for birthdays & gentle, romantic gestures.',
    availability: 'in-stock',
  },
  {
    slug: 'money-bouquet-special',
    name: 'Money Bouquet Special',
    price: 1499,
    images: ['/products/money-bouquet.png'],
    categories: ['money-bouquet', 'trending', 'best-seller'],
    description:
      'Money Bouquet Special — crisp currency notes folded into blooms with greenery, wrapped elegantly. Perfect for graduations, weddings & milestone celebrations.',
    availability: 'made-to-order',
  },
  {
    slug: 'crochet-flower-bouquet',
    name: 'Crochet Flower Bouquet',
    price: 999,
    images: ['/products/mixed-bouquet.png'],
    categories: ['crochet', 'artificial', 'girls'],
    description:
      'Crochet Flower Bouquet — hand-knitted crochet flowers that never wilt, wrapped with a ribbon. Perfect as a lasting keepsake for someone special.',
    availability: 'made-to-order',
  },
  {
    slug: 'single-red-rose',
    name: 'Single Red Rose',
    price: 149,
    images: ['/products/single-rose.png'],
    categories: ['single-rose', 'real'],
    description:
      'Single Red Rose — one perfect red rose wrapped in black paper with a gold ribbon. Perfect for a simple, heartfelt gesture.',
    availability: 'in-stock',
  },
  {
    slug: 'nikah-white-bouquet',
    name: 'Nikah White Bouquet',
    price: 1399,
    images: ['/products/wedding-bouquet.png'],
    categories: ['wedding-nikah', 'best-seller'],
    description:
      "Nikah White Bouquet — pristine white roses & baby's breath tied with white satin ribbon. Perfect for nikah ceremonies & elegant weddings.",
    availability: 'made-to-order',
    bestSeller: true,
  },
  {
    slug: 'celebration-cake-combo',
    name: 'Celebration Cake & Bouquet Combo',
    price: 1299,
    images: ['/products/teddy-combo.png', '/products/pink-bouquet.png'],
    categories: ['cake', 'hamper', 'trending'],
    description:
      'Celebration Cake & Bouquet Combo — a freshly paired cake with a matching bouquet, wrapped for gifting. Perfect for birthdays & anniversaries.',
    availability: 'made-to-order',
  },
]

export const defaultSiteContent: SiteContent = {
  heroHeadline: 'Handmade bouquets & gifts, crafted with love',
  heroSubtext:
    'Fresh flowers, chocolate bouquets, hampers and more — handcrafted in Mumbra Kausa and delivered with care.',
  heroImage: '/products/studio.png',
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

export const defaultHamperConfigs = [
  {
    slug: 'signature-custom-hamper',
    title: 'Signature Boutique Custom Hamper',
    description:
      'Choose a centerpiece bouquet or hamper box, pair chocolates or single roses, and include a printed personal message card.',
    baseProductSlugs: [
      'mini-premium-girls-hamper',
      'mini-premium-mens-hamper',
      'chocolate-teddy-combo',
      'classic-red-rose-bouquet',
      'nikah-white-bouquet',
    ],
    allowedAddonSlugs: [
      'single-red-rose',
      'blue-rose-bouquet',
      'blush-pink-bouquet',
      'red-lighting-bouquet',
      'crochet-flower-bouquet',
      'premium-chocolate-bouquet',
    ],
    basePackagingFee: 0,
    discountPercent: 0,
    maxAddons: 5,
    allowPersonalisation: true,
    active: true,
    featured: true,
  },
]
