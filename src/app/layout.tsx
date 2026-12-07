import type { Metadata, Viewport } from 'next'
import { Assistant } from 'next/font/google'
import { Toaster } from '@/frontend/components/ui/sonner'
import { CookieConsentManager } from '@/frontend/components/shared/cookie-consent'
import { CartProvider } from '@/frontend/features/cart/cart-context'
import { CartDrawerHost } from '@/frontend/features/cart/components/cart-drawer-host'
import { WishlistProvider } from '@/frontend/features/wishlist/wishlist-context'
import { WishlistDrawerHost } from '@/frontend/features/wishlist/components/wishlist-drawer-host'
import './globals.css'

const assistant = Assistant({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-assistant',
  display: 'swap',
})

const siteOrigin =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  process.env.CF_PAGES_URL ||
  'https://bloomblossom.in'

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: 'Bloom Blossom — Unique Gifts. Special Moments.',
  description:
    'Unique Gifts. Special Moments. Handmade bouquets, gift hampers, chocolate combos, and personalised gifts handcrafted in Thane, India.',
  keywords: [
    'Bloom Blossom',
    'handmade bouquet',
    'Thane florist',
    'chocolate bouquet',
    'gift hamper',
    'wedding flowers',
  ],
  authors: [{ name: 'Bloom Blossom Team' }],
  openGraph: {
    title: 'Bloom Blossom — Unique Gifts. Special Moments.',
    description:
      'Unique Gifts. Special Moments. Handmade bouquets, hampers, and personalised gifts crafted in Thane, India.',
    type: 'website',
    images: [{ url: '/logo/bloom-blossom-logo.png', width: 452, height: 316, alt: 'Bloom Blossom' }],
  },
}

export const viewport: Viewport = {
  themeColor: '#ffffff',
  colorScheme: 'light',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${assistant.variable} bg-background`}>
      <body className="min-h-screen antialiased selection:bg-blush-banner selection:text-plum">
        <CartProvider>
          <WishlistProvider>
            {children}
            <CartDrawerHost />
            <WishlistDrawerHost />
          </WishlistProvider>
        </CartProvider>
        <Toaster position="top-center" />
        <CookieConsentManager />
      </body>
    </html>
  )
}
