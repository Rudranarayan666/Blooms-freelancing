import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Playfair_Display, Poppins } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import { CartProvider } from '@/features/cart/cart-context'
import { CartDrawerHost } from '@/features/cart/components/cart-drawer-host'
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
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://blossomblooms.vercel.app'),
  title: 'Bloom Blossom — Thane\'s #1 Handmade Bouquet Boutique',
  description:
    'Handmade bouquets, hampers, and personalised gifts for birthdays, anniversaries, proposals, and every moment worth celebrating. Based in Thane, India. Order on WhatsApp.',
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
          <CartDrawerHost />
        </CartProvider>
        <Toaster position="top-center" />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
