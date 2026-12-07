import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Assistant } from 'next/font/google'
import { Toaster } from '@/frontend/components/ui/sonner'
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

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://blossomblooms.vercel.app'),
  title: 'Bloom Blossom — Handmade Bouquets, Hampers & Personalised Gifts',
  description:
    'Handmade bouquets, gift hampers, chocolate combos, and personalised gifts for birthdays, anniversaries, proposals, and every moment worth celebrating. Handcrafted in Thane, India.',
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
    title: 'Bloom Blossom — Handmade Bouquets & Gifts',
    description:
      'Handmade bouquets, hampers, and personalised gifts, crafted in Thane and delivered with love.',
    type: 'website',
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
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
