export const formatPrice = (price: number) => `₹${price.toLocaleString('en-IN')}`

export function getDiscountInfo(price: number, originalPrice?: number) {
  if (!originalPrice || !Number.isFinite(price) || price <= 0 || originalPrice <= price) {
    return { hasDiscount: false, percent: 0, savings: 0 }
  }
  const savings = Math.round(originalPrice - price)
  const percent = Math.round((savings / originalPrice) * 100)
  return {
    hasDiscount: percent >= 1 && savings > 0,
    percent,
    savings,
  }
}

export function computeShippingFee(
  subtotal: number,
  deliveryFee = 0,
  freeDeliveryAbove = 999,
): number {
  if (!deliveryFee || deliveryFee <= 0 || subtotal <= 0) return 0
  if (freeDeliveryAbove > 0 && subtotal >= freeDeliveryAbove) return 0
  return deliveryFee
}

/**
 * Skips Next.js server image proxying for base64 data URLs and non-Cloudinary
 * external HTTPS URLs so admin-pasted URLs never crash or trigger /_next/image SSRF.
 */
export function isUnoptimizedImageSrc(src?: string): boolean {
  if (!src) return false
  if (src.startsWith('data:')) return true
  if (src.startsWith('https://') && !src.startsWith('https://res.cloudinary.com/')) {
    return true
  }
  return src.startsWith('http://')
}

/**
 * Escapes CSV cells while neutralizing leading spreadsheet formula triggers
 * (=, +, -, @, tab, carriage return, including preceded by whitespace/control chars)
 * to prevent CSV formula injection.
 */
export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  let s = String(value ?? '')
  if (/^(?:[\s\x00-\x1f]*[=+\-@]|[\t\r\n])/.test(s)) {
    s = `'${s}`
  }
  return `"${s.replace(/"/g, '""')}"`
}
