import 'server-only'
import { revalidatePath, updateTag } from 'next/cache'
import { connectToDatabase } from '@/server/database/mongodb'
import { ProductModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import { computeShippingFee } from '@/lib/format'
import {
  CATALOG_CACHE_TAGS,
  getLiveProductForCheckout,
  getSiteContent,
} from '@/server/services/catalog-service'
import type { OrderItem } from '@/types/order'

export type VerifiedCheckoutCalculation =
  | {
      ok: true
      items: OrderItem[]
      subtotal: number
      shippingFee: number
      totalAmount: number
    }
  | { ok: false; status: number; error: string }

/**
 * Validates cart items cumulatively on the server against live DB price & stock,
 * and computes authoritative subtotal, shippingFee, and totalAmount.
 */
export async function verifyAndPriceCartItems(
  rawItems: Array<{ slug: string; qty: number }>,
): Promise<VerifiedCheckoutCalculation> {
  const aggregatedBySlug = new Map<string, number>()
  for (const item of rawItems) {
    aggregatedBySlug.set(item.slug, (aggregatedBySlug.get(item.slug) ?? 0) + item.qty)
  }

  const verifiedItems: OrderItem[] = []
  let subtotal = 0

  for (const [slug, totalQty] of aggregatedBySlug) {
    if (totalQty > 50) {
      return {
        ok: false,
        status: 400,
        error: `Maximum quantity per product is 50 ("${slug}").`,
      }
    }
    const product = await getLiveProductForCheckout(slug)
    if (!product) {
      return { ok: false, status: 400, error: `Product "${slug}" not found.` }
    }
    if (product.inStock === false) {
      return {
        ok: false,
        status: 400,
        error: `"${product.name}" is currently out of stock.`,
      }
    }
    if (
      typeof product.stockQuantity === 'number' &&
      product.stockQuantity > 0 &&
      totalQty > product.stockQuantity
    ) {
      return {
        ok: false,
        status: 400,
        error: `Only ${product.stockQuantity} left for "${product.name}".`,
      }
    }

    verifiedItems.push({
      slug: product.slug,
      name: product.name,
      price: product.price,
      quantity: totalQty,
      image: product.images[0] || '/products/red-rose-bouquet.png',
    })
    subtotal += product.price * totalQty
  }

  const content = await getSiteContent()
  const shippingFee = computeShippingFee(
    subtotal,
    content.deliveryFee ?? 0,
    content.freeDeliveryAbove ?? 999,
  )

  return {
    ok: true,
    items: verifiedItems,
    subtotal,
    shippingFee,
    totalAmount: subtotal + shippingFee,
  }
}

/**
 * Atomically decrements stockQuantity for tracked products upon order confirmation.
 */
export async function decrementTrackedStock(items: OrderItem[]) {
  if (!isDbEnabled()) return
  try {
    await connectToDatabase()
    let updatedAny = false
    for (const item of items) {
      const doc = await ProductModel.findOneAndUpdate(
        { slug: item.slug, stockQuantity: { $gte: item.quantity } },
        { $inc: { stockQuantity: -item.quantity } },
        { new: true },
      )
      if (doc && typeof doc.stockQuantity === 'number' && doc.stockQuantity <= 0) {
        await ProductModel.updateOne(
          { _id: doc._id },
          { $set: { stockQuantity: 0, inStock: false } },
        )
      }
      if (doc) updatedAny = true
    }
    if (updatedAny) {
      updateTag(CATALOG_CACHE_TAGS.products)
      revalidatePath('/')
      revalidatePath('/shop')
      revalidatePath('/gift-finder')
      revalidatePath('/build-hamper')
      for (const item of items) {
        revalidatePath(`/product/${item.slug}`)
      }
    }
  } catch (error) {
    console.error('[checkout] decrementTrackedStock error:', error)
  }
}
