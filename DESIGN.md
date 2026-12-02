# Bloom Blossom — Storefront Design System (`DESIGN.md`)

## 1. Visual Direction & Benchmark Alignment
- **Reference Experience:** Modern editorial-retail flower & gift boutique composition modeled after Bold Petals (`https://www.boldpetals.in/`) — immediate above-the-fold product merchandising, crisp alternating white and soft-blush section bands, clean hairline retail cards, high-legibility Indian Rupee (`₹`) discount pricing, tactile pill CTAs, and an uncluttered cart drawer with milestone rewards.
- **Brand Ownership:** Exclusively Bloom Blossom's palette tokens, watercolor floral logo (`/logo/bloom-blossom-logo.png`), original photography (`/products/*` and Cloudinary), Mumbra Kausa / Thane story, and WhatsApp concierge.

## 2. Surface & Color Tokens
- **Primary Page Blush Ground (`--bg-blush` / `--background`):** `#F6EBF1` (soft rose-blush retail surface for featured merchandising bands)
- **Crisp White Surface (`--card` / `--surface-white`):** `#FFFFFF` (header, product cards, collections band, cart drawer, footer)
- **Warm Editorial Pink Banner (`--blush-banner`):** `#F8DCE8` soft gradient surface with `#54263D` deep plum heading ink and `#B63770` accent underline
- **Rewards Panel Tint (`--blush-soft`):** `#FDF4F7`
- **Announcement Marquee Bar:** `#121212` obsidian strip positioned directly below `<header>` with `#FFFFFF` tracked uppercase highlights separated by `✦`
- **Primary Ink (`--foreground`):** `#121212` (headings, nav, primary retail buttons `#121212` fill / `#FFFFFF` text)
- **Muted Body Ink (`--muted-foreground`):** `#555555` (descriptions, subtitles, compare-at strikethrough `#767676`)
- **Sale & Rose Accent (`--cta` / `--sale`):** `#E5005A` (sale prices, wishlist heart badge, active rose accents); subtle warm bronze `#8C2D4F` for milestone badges
- **WhatsApp Action (`--whatsapp`):** `#25D366` (floating concierge & explicit inquiry actions only, hidden when drawers are open)
- **Borders & Hairlines (`--border`):** `#EAE0E5`

## 3. Typography & Hierarchy
- **Primary Family:** `Assistant` (`400`, `500`, `600`, `700`) via `next/font/google` (`--font-sans`), delivering clean, compact retail scannability across all product titles, `₹` prices, nav links, and form inputs.
- **Type Scale:**
  - Announcement marquee: `11px`–`12px`, semibold, uppercase, `tracking-[0.06em]`
  - Desktop Nav: `13px`, semibold/bold, uppercase, `tracking-[0.05em]`
  - Section H2 (`The Popular Picks`, `Collections`, etc.): `24px` mobile / `28px` desktop, regular-medium (`400`–`500`), `#121212`
  - Product Card Title: `15px` (`700` bold on desktop, `14px` bold on 2-col mobile), left-aligned
  - Price: `15px`–`16px` `font-bold text-[#E5005A]` paired inline with `text-sm line-through text-[#767676]`
  - Card CTA Pills: `12px`–`13px`, `rounded-full`, `min-h-[36px]`, crisp `1px solid #121212`

## 4. Layout & Responsive Grid Rules
- **Container Max Width:** `max-w-[1280px]` centered (`px-4 md:px-10`), section rhythm alternating `#F6EBF1` and `#FFFFFF`.
- **Homepage Flow:**
  1. White Stacked Header (`<header>` — Logo + Utility Icons top; Centered Nav bottom on desktop; 3-col compact bar on mobile)
  2. Slim Black Marquee Announcement Bar (directly under `<header>`)
  3. **The Popular Picks** (`#F6EBF1`) — 2-col horizontal swipe / 4-col desktop shelf + `< 1/N >` / `"View all"` pill
  4. **Collections** (`#FFFFFF`) — 6-col desktop square visual grid / 2-col horizontal slider on mobile with `1:1` photography + `Label →` + `"View all"`
  5. **Customize Your Gift & Hampers** (`#F6EBF1`) — Hampers & personalised gift showcase (6-col desktop grid / 2-col mobile slider)
  6. **Chocolates & Combos** (`#F6EBF1`) — Curated chocolate & teddy gifts
  7. **Everlasting & Fresh Blooms** (`#FFFFFF`) — Real roses, single stems & crochet keepsakes
  8. **Wedding & Nikah Specials** (`#F6EBF1`) — Occasion bouquets & money gifts
  9. **Our Promise to You ♡** (`#F8DCE8` soft rose container) — Authentic Bloom Blossom Thane story + `"Explore Store"` pill
  10. **Trusted by Customers & Visit Boutique** (`#FFFFFF`) — Compact testimonials + Thane boutique map
  11. **Minimal White Footer (`#FFFFFF`)** — Centered updates signup box + clean policy & contact row

## 5. Touch Targets, Drawers & Accessibility
- Minimum `44x44px` interactive icon hit targets on mobile header/gallery/drawer controls.
- Consistent `aspect-[4/5]` / `aspect-square` product card media so all cards share uniform baseline alignment.
- Dark modal scrim when mobile menu, search bar, wishlist drawer, or cart drawer is open, hiding floating WhatsApp FAB while drawers are active.
