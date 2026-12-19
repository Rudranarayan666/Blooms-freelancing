export type RazorpaySuccessResponse = {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

export type RazorpayFailedResponse = {
  error?: {
    code?: string
    description?: string
    reason?: string
  }
}

export type RazorpayConstructor = new (options: {
  key: string
  amount: number
  currency: string
  name: string
  description: string
  order_id: string
  prefill?: { name?: string; contact?: string }
  theme?: { color?: string }
  handler: (response: RazorpaySuccessResponse) => void
  modal?: { ondismiss?: () => void }
}) => {
  open: () => void
  on?: (event: 'payment.failed', cb: (response: RazorpayFailedResponse) => void) => void
}

let inflightLoad: Promise<boolean> | null = null

/** Dynamically loads the Razorpay Checkout SDK once in the browser. */
export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if ((window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay) {
    return Promise.resolve(true)
  }
  if (inflightLoad) return inflightLoad

  inflightLoad = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true })
      existing.addEventListener(
        'error',
        () => {
          existing.remove()
          inflightLoad = null
          resolve(false)
        },
        { once: true },
      )
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => {
      script.remove()
      inflightLoad = null
      resolve(false)
    }
    document.body.appendChild(script)
  })

  return inflightLoad
}
