import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Playfair_Display, Poppins } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import { CartProvider } from '@/components/cart/cart-context'
import { CartDrawer } from '@/components/cart/cart-drawer'
import './globals.css'

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-playfair',
  display: 'swap',
})

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  variable: '--font-poppins',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Bloom Blossom — Thane\'s #1 Handmade Bouquet Studio',
  description:
    'Handmade bouquets, hampers, and personalised gifts for birthdays, anniversaries, proposals, and every moment worth celebrating. Based in Thane, India. Order on WhatsApp.',
  generator: 'v0.app',
  keywords: [
    'Bloom Blossom',
    'handmade bouquet',
    'Thane florist',
    'chocolate bouquet',
    'gift hamper',
    'wedding flowers',
  ],
  openGraph: {
    title: 'Bloom Blossom — Handmade Bouquets & Gifts',
    description:
      'Handmade bouquets, hampers, and personalised gifts, crafted in Thane and delivered with love.',
    type: 'website',
  },
}

export const viewport: Viewport = {
  themeColor: '#fff8f3',
  colorScheme: 'light',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${playfair.variable} ${poppins.variable} bg-background`}>
      <body className="antialiased">
        <CartProvider>
          {children}
          <CartDrawer />
        </CartProvider>
        <Toaster position="top-center" />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
