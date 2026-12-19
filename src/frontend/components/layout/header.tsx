'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { Search, Menu, X, ChevronDown, ChevronRight, User } from 'lucide-react'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import type { Category, Product } from '@/shared/types/catalog'
import { VIRTUAL_COLLECTIONS } from '@/shared/config/collections'
import { site, whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/shared/config/site'
import { formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { useLiveCatalogData } from '@/frontend/lib/live-catalog-client'
import { cn } from '@/frontend/lib/utils'
import { CartButton } from '@/frontend/features/cart/components/cart-button'
import { WishlistButton } from '@/frontend/features/wishlist/components/wishlist-button'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'

export type SearchProductSummary = {
  slug: string
  name: string
  price: number
  image: string
  categories: string[]
}

const navLinks = [
  { label: 'ALL PRODUCTS', href: '/shop' },
  { label: 'GIFT FINDER', href: '/gift-finder' },
  { label: 'BUILD HAMPER', href: '/build-hamper' },
  { label: 'CONTACT', href: '/contact' },
]

const EMPTY_PRODUCTS: Product[] = []

const FALLBACK_HEADER_CATEGORIES: Category[] = Object.entries(VIRTUAL_COLLECTIONS).map(
  ([slug, meta], order) => ({
    slug,
    name: meta.name,
    label: meta.name,
    blurb: meta.blurb,
    order,
    showOnHomepage: true,
  }),
)

export function Header({
  categories: initialCategories = [],
  searchProducts: initialSearchProducts = [],
  contactPhone,
}: {
  categories?: Category[]
  searchProducts?: SearchProductSummary[]
  contactPhone?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { open: openWishlist } = useWishlist()
  const liveCatalog = useLiveCatalogData({
    products: EMPTY_PRODUCTS,
    categories: initialCategories,
  })
  const categories =
    liveCatalog.categories.length > 0 ? liveCatalog.categories : FALLBACK_HEADER_CATEGORIES
  const searchProducts = useMemo<SearchProductSummary[]>(() => {
    if (liveCatalog.products.length > 0) {
      return liveCatalog.products.map((p) => ({
        slug: p.slug,
        name: p.name,
        price: p.price,
        image: p.images[0] || '',
        categories: p.categories,
      }))
    }
    return initialSearchProducts
  }, [liveCatalog.products, initialSearchProducts])

  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus()
    }
  }, [searchOpen])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false)
        setMenuOpen(false)
        setCatOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const liveMatches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return { matchedCategories: [], matchedProducts: [] }
    const matchedCategories = categories
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 4)
    const matchedProducts = searchProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categories.some((slug) => slug.includes(q)),
      )
      .slice(0, 5)
    return { matchedCategories, matchedProducts }
  }, [query, categories, searchProducts])

  function submitSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    router.push(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop')
    setSearchOpen(false)
    setMenuOpen(false)
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[120] focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
        {/* Desktop 2-row header */}
        <div className="hidden lg:block">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center pb-2 pt-3.5">
            <div />
            <Link
              href="/"
              className="flex flex-col items-center justify-center"
              aria-label="Bloom Blossom — Unique Gifts. Special Moments."
            >
              <Image
                src="/logo/bloom-blossom-logo.png"
                alt="Bloom Blossom boutique logo"
                width={106}
                height={74}
                priority
                sizes="106px"
                className="h-14 w-auto object-contain"
              />
              <span className="sr-only">Bloom Blossom</span>
            </Link>
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                aria-label="Search products"
                onClick={() => setSearchOpen((v) => !v)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-blush-soft"
              >
                <Search className="h-5 w-5" strokeWidth={1.5} />
              </button>
              <Link
                href="/account"
                aria-label="My account and orders"
                className="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-blush-soft"
              >
                <User className="h-5 w-5" strokeWidth={1.5} />
              </Link>
              <WishlistButton />
              <CartButton />
            </div>
          </div>

          <nav
            aria-label="Primary navigation"
            className="flex items-center justify-center gap-5 pb-3 pt-1 xl:gap-7"
          >
            <Link
              href="/"
              className={cn(
                'py-1 text-[13px] font-bold uppercase tracking-[0.04em] text-foreground/85 transition-colors hover:text-foreground',
                pathname === '/' && 'text-foreground underline underline-offset-4',
              )}
            >
              HOME
            </Link>

            <div
              className="relative"
              onMouseEnter={() => setCatOpen(true)}
              onMouseLeave={() => setCatOpen(false)}
            >
              <button
                type="button"
                onClick={() => setCatOpen((v) => !v)}
                aria-expanded={catOpen}
                className={cn(
                  'flex items-center gap-1 py-1 text-[13px] font-bold uppercase tracking-[0.04em] text-foreground/85 transition-colors hover:text-foreground',
                  pathname.startsWith('/shop/') && 'text-foreground underline underline-offset-4',
                )}
              >
                COLLECTIONS
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              {catOpen && (
                <div className="absolute left-1/2 top-full z-50 grid w-[28rem] -translate-x-1/2 grid-cols-2 gap-0.5 border border-border bg-white p-3 shadow-soft-lg">
                  {categories.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/shop/${c.slug}`}
                      onClick={() => setCatOpen(false)}
                      className="px-3 py-2 text-sm text-foreground/85 transition-colors hover:bg-blush-soft hover:text-foreground"
                    >
                      {c.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'py-1 text-[13px] font-bold uppercase tracking-[0.04em] text-foreground/85 transition-colors hover:text-foreground',
                  pathname === link.href && 'text-foreground underline underline-offset-4',
                )}
              >
                {link.label}
              </Link>
            ))}

            <button
              type="button"
              onClick={openWishlist}
              className="py-1 text-[13px] font-bold uppercase tracking-[0.04em] text-foreground/85 transition-colors hover:text-foreground"
            >
              MY WISHLIST
            </button>
          </nav>
        </div>

        {/* Mobile compact 3-col layout (tightened for 320px screens) */}
        <div className="grid h-[64px] grid-cols-[auto_1fr_auto] items-center gap-1 lg:hidden">
          <button
            type="button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => {
              setSearchOpen(false)
              setMenuOpen((v) => !v)
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full text-foreground hover:bg-blush-soft sm:h-10 sm:w-10"
          >
            {menuOpen ? (
              <X className="h-5 w-5" strokeWidth={1.6} />
            ) : (
              <Menu className="h-5 w-5" strokeWidth={1.6} />
            )}
          </button>

          <Link
            href="/"
            className="flex min-w-0 items-center justify-center"
            aria-label="Bloom Blossom home"
          >
            <Image
              src="/logo/bloom-blossom-logo.png"
              alt="Bloom Blossom logo"
              width={86}
              height={60}
              priority
              sizes="86px"
              className="h-10 w-auto object-contain sm:h-11"
            />
            <span className="sr-only">Bloom Blossom</span>
          </Link>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Search products"
              onClick={() => {
                setMenuOpen(false)
                setSearchOpen((v) => !v)
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-foreground hover:bg-blush-soft min-[360px]:h-9 min-[360px]:w-9"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>
            <Link
              href="/account"
              aria-label="My account"
              className="hidden h-8 w-8 items-center justify-center rounded-full text-foreground hover:bg-blush-soft min-[350px]:flex min-[360px]:h-9 min-[360px]:w-9"
            >
              <User className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </Link>
            <WishlistButton />
            <CartButton />
          </div>
        </div>
      </div>

      {/* Expandable Search Bar with Live Suggestions */}
      {searchOpen && (
        <div className="border-t border-border bg-white shadow-soft animate-in fade-in duration-150">
          <form
            onSubmit={submitSearch}
            className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-3 md:px-10"
          >
            <Search className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bouquets, hampers, chocolate combos..."
              className="w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-black/85"
            >
              Search
            </button>
            <button
              type="button"
              aria-label="Close search"
              onClick={() => setSearchOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-blush-soft hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </form>

          {query.trim() && (
            <div className="mx-auto max-w-[1280px] border-t border-border/70 px-4 py-3 md:px-10">
              {liveMatches.matchedCategories.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {liveMatches.matchedCategories.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/shop/${c.slug}`}
                      onClick={() => setSearchOpen(false)}
                      className="rounded-full border border-border bg-blush-soft px-3 py-1 text-xs font-medium text-plum hover:border-foreground"
                    >
                      Collection: {c.name}
                    </Link>
                  ))}
                </div>
              )}

              {liveMatches.matchedProducts.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {liveMatches.matchedProducts.map((item) => (
                    <Link
                      key={item.slug}
                      href={`/product/${item.slug}`}
                      onClick={() => setSearchOpen(false)}
                      className="flex items-center gap-3 border border-border/70 p-2 transition-colors hover:bg-blush-soft/70"
                    >
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden bg-blush-soft">
                        <Image
                          src={item.image}
                          alt={item.name}
                          fill
                          unoptimized={isUnoptimizedImageSrc(item.image)}
                          sizes="48px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-foreground">{item.name}</p>
                        <p className="text-xs font-semibold text-sale">
                          {formatPrice(item.price)}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No direct matches yet. Try pressing Search or open{' '}
                  <Link
                    href="/gift-finder"
                    onClick={() => setSearchOpen(false)}
                    className="font-semibold text-foreground underline"
                  >
                    Gift Finder
                  </Link>
                  .
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {menuOpen && (
        <>
          <div
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 top-[65px] z-[90] bg-black/35 lg:hidden animate-in fade-in duration-150"
          />
          <aside className="fixed inset-y-0 left-0 top-[65px] z-[95] flex w-[85%] max-w-xs flex-col border-r border-border bg-white shadow-soft-lg lg:hidden animate-in slide-in-from-left duration-200">
            <nav className="flex flex-1 flex-col overflow-y-auto py-3">
              <Link
                href="/"
                onClick={() => setMenuOpen(false)}
                className={cn(
                  'px-6 py-3.5 text-base font-medium text-foreground transition-colors hover:bg-blush-soft',
                  pathname === '/' && 'bg-[#f5f5f5] font-semibold',
                )}
              >
                Home
              </Link>

              <button
                type="button"
                onClick={() => setMobileCatsOpen((v) => !v)}
                className="flex w-full items-center justify-between px-6 py-3.5 text-left text-base font-medium text-foreground transition-colors hover:bg-blush-soft"
              >
                <span>Collections</span>
                <ChevronRight
                  className={cn(
                    'h-4 w-4 transition-transform',
                    mobileCatsOpen && 'rotate-90',
                  )}
                />
              </button>
              {mobileCatsOpen && (
                <div className="bg-blush-soft/60 py-1">
                  {categories.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/shop/${c.slug}`}
                      onClick={() => setMenuOpen(false)}
                      className="block px-9 py-2.5 text-sm text-foreground/85 hover:text-foreground"
                    >
                      {c.name}
                    </Link>
                  ))}
                </div>
              )}

              <Link
                href="/shop"
                onClick={() => setMenuOpen(false)}
                className={cn(
                  'px-6 py-3.5 text-base font-medium text-foreground transition-colors hover:bg-blush-soft',
                  pathname === '/shop' && 'bg-[#f5f5f5] font-semibold',
                )}
              >
                All Products
              </Link>
              <Link
                href="/gift-finder"
                onClick={() => setMenuOpen(false)}
                className={cn(
                  'px-6 py-3.5 text-base font-medium text-plum transition-colors hover:bg-blush-soft',
                  pathname === '/gift-finder' && 'bg-[#f5f5f5] font-semibold',
                )}
              >
                Gift Finder
              </Link>
              <Link
                href="/build-hamper"
                onClick={() => setMenuOpen(false)}
                className={cn(
                  'px-6 py-3.5 text-base font-medium text-plum transition-colors hover:bg-blush-soft',
                  pathname === '/build-hamper' && 'bg-[#f5f5f5] font-semibold',
                )}
              >
                Build a Custom Hamper
              </Link>
              <Link
                href="/contact"
                onClick={() => setMenuOpen(false)}
                className={cn(
                  'px-6 py-3.5 text-base font-medium text-foreground transition-colors hover:bg-blush-soft',
                  pathname === '/contact' && 'bg-[#f5f5f5] font-semibold',
                )}
              >
                Contact us
              </Link>
              <Link
                href="/about"
                onClick={() => setMenuOpen(false)}
                className={cn(
                  'px-6 py-3.5 text-base font-medium text-foreground transition-colors hover:bg-blush-soft',
                  pathname === '/about' && 'bg-[#f5f5f5] font-semibold',
                )}
              >
                About us
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  openWishlist()
                }}
                className="px-6 py-3.5 text-left text-base font-medium text-foreground transition-colors hover:bg-blush-soft"
              >
                My wishlist
              </button>
            </nav>

            <div className="border-t border-border bg-[#fafafa] p-4">
              <div className="flex items-center justify-between gap-3">
                <Link
                  href="/account"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center gap-2.5 px-2 py-2 text-sm font-medium text-foreground"
                >
                  <User className="h-4 w-4" strokeWidth={1.6} />
                  My Account &amp; Orders
                </Link>
                <a
                  href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE, contactPhone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-whatsapp px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              </div>
              <p className="mt-2 px-2 text-xs text-muted-foreground">{contactPhone || site.phone}</p>
            </div>
          </aside>
        </>
      )}
    </header>
  )
}
