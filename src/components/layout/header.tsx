'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Search, Menu, X, ChevronDown, User } from 'lucide-react'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { categories as seedCategories, type Category } from '@/lib/categories'
import { site, whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/lib/site'
import { cn } from '@/lib/utils'
import { CartButton } from '@/features/cart/components/cart-button'
import { AuthModal } from '@/features/auth/components/auth-modal'

const navLinks = [
  { label: 'Home', href: '/' },
  { label: 'Shop', href: '/shop' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
]

export function Header({ categories = seedCategories }: { categories?: Category[] }) {
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [authOpen, setAuthOpen] = useState(false)

  function submitSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    router.push(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop')
    setSearchOpen(false)
    setMenuOpen(false)
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:h-20 md:px-8">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2" aria-label="Bloom Blossom home">
          <Image
            src="/logo/bloom-blossom-logo.png"
            alt="Bloom Blossom logo"
            width={44}
            height={44}
            className="h-10 w-10 rounded-full object-cover md:h-11 md:w-11"
            priority
          />
          <span className="font-serif text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            Bloom Blossom
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-7 lg:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-foreground/80 transition-colors hover:text-brand"
            >
              {link.label}
            </Link>
          ))}
          {/* Categories dropdown */}
          <div
            className="relative"
            onMouseEnter={() => setCatOpen(true)}
            onMouseLeave={() => setCatOpen(false)}
          >
            <button
              className="flex items-center gap-1 text-sm font-medium text-foreground/80 transition-colors hover:text-brand"
              onClick={() => setCatOpen((v) => !v)}
              aria-expanded={catOpen}
            >
              Categories
              <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <AnimatePresence>
              {catOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.2 }}
                  className="absolute left-1/2 top-full grid w-[30rem] -translate-x-1/2 grid-cols-2 gap-1 rounded-2xl border border-border bg-popover p-3 shadow-soft-lg"
                >
                  {categories.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/shop/${c.slug}`}
                      className="rounded-lg px-3 py-2 text-sm text-foreground/80 transition-colors hover:bg-muted hover:text-brand"
                    >
                      {c.label}
                    </Link>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          <button
            aria-label="Search"
            onClick={() => setSearchOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-muted hover:text-brand"
          >
            <Search className="h-5 w-5" strokeWidth={1.5} />
          </button>

          <button
            aria-label="Log in or account"
            onClick={() => setAuthOpen(true)}
            className="hidden items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-brand sm:flex"
          >
            <User className="h-5 w-5" strokeWidth={1.5} />
            Log In
          </button>
          <button
            aria-label="Log in"
            onClick={() => setAuthOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-muted hover:text-brand sm:hidden"
          >
            <User className="h-5 w-5" strokeWidth={1.5} />
          </button>

          <CartButton />

          <a
            href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-2 rounded-full bg-whatsapp px-4 py-2 text-sm font-medium text-white transition-transform hover:scale-105 sm:flex"
          >
            <WhatsAppIcon className="h-4 w-4" />
            Chat on WhatsApp
          </a>

          <button
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-muted lg:hidden"
          >
            <Menu className="h-6 w-6" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Search bar */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden border-t border-border bg-background"
          >
            <form
              onSubmit={submitSearch}
              className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 md:px-8"
            >
              <Search className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search bouquets, hampers, gifts..."
                className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
              <button
                type="submit"
                className="rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-primary-foreground"
              >
                Search
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile menu */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-[100] bg-foreground/40 lg:hidden"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              className="fixed inset-y-0 right-0 z-[101] flex h-[100dvh] w-[82%] max-w-xs flex-col border-l border-border bg-[#fffcf9] p-6 shadow-soft-lg lg:hidden"
            >
              <div className="mb-6 flex items-center justify-between">
                <span className="font-serif text-xl font-semibold">Menu</span>
                <button
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted"
                >
                  <X className="h-6 w-6" strokeWidth={1.5} />
                </button>
              </div>
              <nav className="flex flex-col gap-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg px-3 py-3 text-base font-medium text-foreground/90 hover:bg-muted"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <p className="mt-4 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Categories
              </p>
              <div className="mt-1 flex-1 overflow-y-auto">
                {categories.map((c) => (
                  <Link
                    key={c.slug}
                    href={`/shop/${c.slug}`}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'block rounded-lg px-3 py-2 text-sm text-foreground/80 hover:bg-muted hover:text-brand',
                    )}
                  >
                    {c.label}
                  </Link>
                ))}
              </div>
              <a
                href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex items-center justify-center gap-2 rounded-full bg-whatsapp px-4 py-3 text-sm font-medium text-white"
              >
                <WhatsAppIcon className="h-4 w-4" />
                Chat on WhatsApp
              </a>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                {site.phone}
              </p>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      {/* Auth Modal */}
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </header>
  )
}
