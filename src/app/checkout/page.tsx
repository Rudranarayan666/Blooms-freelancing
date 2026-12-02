import { getCustomerSession } from '@/server/auth/customer-auth'
import { CheckoutClient } from '@/features/checkout/components/checkout-client'
import { redirect } from 'next/navigation'

export const metadata = {
  title: 'Checkout — Bloom Blossom',
}

export default async function CheckoutPage() {
  const session = await getCustomerSession()

  return (
    <div className="min-h-screen bg-bg-alt">
      <div className="mx-auto max-w-7xl px-4 py-12 md:px-8">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground md:text-4xl text-center mb-10">
          Checkout
        </h1>
        <CheckoutClient session={session} />
      </div>
    </div>
  )
}
