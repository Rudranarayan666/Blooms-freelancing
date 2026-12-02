'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { useCart } from '@/features/cart/cart-context'
import { formatPrice } from '@/lib/format'
import type { CustomerSession } from '@/types/auth'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

const AuthModal = dynamic(
  () => import('@/features/auth/components/auth-modal').then((m) => m.AuthModal),
  { ssr: false },
)

export function CheckoutClient({ session }: { session: CustomerSession | null }) {
  const { items, subtotal, clear } = useCart()
  const router = useRouter()
  
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  
  const [formData, setFormData] = useState({
    name: session?.name || '',
    address: '',
    city: 'Thane', // default
    pincode: '',
    notes: ''
  })

  const handlePlaceOrder = async () => {
    if (items.length === 0) {
      toast.error('Your cart is empty')
      return
    }

    if (!session) {
      setAuthModalOpen(true)
      return
    }

    if (!formData.name || !formData.address || !formData.city || !formData.pincode) {
      toast.error('Please fill all required fields')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          subtotal,
          customer: {
            ...formData,
            phone: session.phone,
            uid: session.uid
          }
        })
      })

      if (res.ok) {
        const { orderNumber } = await res.json()
        clear()
        toast.success('Order placed successfully!')
        router.push(`/account`)
      } else {
        toast.error('Failed to place order. Please try again.')
      }
    } catch (err) {
      console.error(err)
      toast.error('Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="text-lg text-muted-foreground">Your cart is empty.</p>
        <button
          onClick={() => router.push('/shop')}
          className="mt-6 inline-flex rounded-full bg-brand px-6 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-brand-dark"
        >
          Browse Shop
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="grid gap-12 lg:grid-cols-2">
        <div>
          <h2 className="mb-6 font-serif text-2xl font-semibold text-foreground">
            Shipping Details
          </h2>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                Address *
              </label>
              <input
                type="text"
                required
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">
                  City *
                </label>
                <input
                  type="text"
                  required
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  className="w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">
                  Pincode *
                </label>
                <input
                  type="text"
                  required
                  value={formData.pincode}
                  onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                  className="w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                Order Notes (Optional)
              </label>
              <textarea
                rows={3}
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              />
            </div>
          </div>
        </div>

        <div>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft md:p-8">
            <h2 className="mb-6 font-serif text-2xl font-semibold text-foreground">
              Order Summary
            </h2>
            <ul className="mb-6 flex flex-col gap-4 border-b border-border pb-6">
              {items.map((item) => (
                <li key={item.slug} className="flex gap-4">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                    <Image
                      src={item.image || "/placeholder.svg"}
                      alt={item.name}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-center">
                    <span className="text-sm font-medium text-foreground line-clamp-2">{item.name}</span>
                    <span className="text-sm text-muted-foreground mt-1">Qty: {item.qty}</span>
                  </div>
                  <div className="flex items-center text-sm font-semibold">
                    {formatPrice(item.price * item.qty)}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mb-6 flex items-center justify-between font-serif text-xl font-semibold text-foreground">
              <span>Total</span>
              <span>{formatPrice(subtotal)}</span>
            </div>
            <button
              onClick={handlePlaceOrder}
              disabled={loading}
              className="flex w-full items-center justify-center rounded-full bg-cta px-6 py-4 text-base font-medium text-white shadow-soft transition-colors hover:bg-cta-hover disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Place Order'}
            </button>
            {!session && (
              <p className="mt-4 text-center text-xs text-muted-foreground">
                You will be asked to verify your phone number to complete the order.
              </p>
            )}
          </div>
        </div>
      </div>

      {authModalOpen && (
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={handlePlaceOrder}
        />
      )}
    </>
  )
}
