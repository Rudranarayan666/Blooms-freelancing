export type Category = {
  slug: string
  /** Full display label exactly as the client uses it (now with emojis). */
  label: string
  /** Label without emojis, for compact contexts. */
  name: string
  icon?: string
  blurb: string
  seoTitle?: string
  seoDescription?: string
}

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
]

const bySlug = new Map(categories.map((c) => [c.slug, c]))
export const getCategory = (slug: string) => bySlug.get(slug)

const byLabel = new Map(categories.map((c) => [c.label, c]))
export const getCategoryByLabel = (label: string) => byLabel.get(label)
