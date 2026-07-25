export type Category = {
  slug: string
  /** Full display label including the icon, exactly as the client uses it. */
  label: string
  /** Label without the trailing icon, for compact contexts. */
  name: string
  icon?: string
  blurb: string
}

export const categories: Category[] = [
  {
    slug: 'best-seller',
    label: 'Best Seller',
    name: 'Best Seller',
    icon: '/icons/best-seller.svg',
    blurb: 'Our most-loved bouquets and gifts, chosen by hundreds of happy customers.',
  },
  {
    slug: 'cake',
    label: 'Cake',
    name: 'Cake',
    icon: '',
    blurb: 'Freshly paired cakes to go alongside your bouquet or hamper.',
  },
  {
    slug: 'trending',
    label: 'Trending',
    name: 'Trending',
    icon: '',
    blurb: 'The designs everyone is ordering right now — fresh, fun, and photo-ready.',
  },
  {
    slug: 'hamper',
    label: 'Hamper',
    name: 'Hamper',
    icon: '',
    blurb: 'Curated gift boxes for every occasion — accessories, chocolates, and more.',
  },
  {
    slug: 'artificial',
    label: 'Artificial',
    name: 'Artificial',
    icon: '',
    blurb: 'Long-lasting artificial arrangements that stay beautiful for years.',
  },
  {
    slug: 'chocolate',
    label: 'Chocolate',
    name: 'Chocolate',
    icon: '',
    blurb: 'Handmade chocolate bouquets — as delicious as they are gorgeous.',
  },
  {
    slug: 'for-mans',
    label: "For Man's",
    name: "For Man's",
    icon: '',
    blurb: 'Thoughtful bouquets and hampers made for the men in your life.',
  },
  {
    slug: 'real',
    label: 'Real',
    name: 'Real',
    icon: '/icons/real.svg',
    blurb: 'Fresh, real flower bouquets, handcrafted the moment you order.',
  },
  {
    slug: 'single-rose',
    label: 'Single Rose',
    name: 'Single Rose',
    icon: '',
    blurb: 'One perfect rose, beautifully wrapped — simple and unforgettable.',
  },
  {
    slug: 'girls',
    label: 'Girls',
    name: 'Girls',
    icon: '/icons/girls.svg',
    blurb: "Pretty, personalised picks she'll love.",
  },
  {
    slug: 'crochet',
    label: 'Crochet',
    name: 'Crochet',
    icon: '',
    blurb: 'Handmade crochet flowers that never wilt — a keepsake that lasts forever.',
  },
  {
    slug: 'money-bouquet',
    label: 'Money Bouquet',
    name: 'Money Bouquet',
    icon: '',
    blurb: 'A creative, memorable way to gift cash for any celebration.',
  },
  {
    slug: 'wedding-nikah',
    label: 'Wedding / Nikah Specials',
    name: 'Wedding / Nikah Specials',
    icon: '/icons/wedding.svg',
    blurb: 'Elegant arrangements designed for your big day.',
  },
]

const bySlug = new Map(categories.map((c) => [c.slug, c]))
export const getCategory = (slug: string) => bySlug.get(slug)

const byLabel = new Map(categories.map((c) => [c.label, c]))
export const getCategoryByLabel = (label: string) => byLabel.get(label)
