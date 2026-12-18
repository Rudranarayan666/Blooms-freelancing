import mongoose, { type ClientSession } from 'mongoose'
import { connectToDatabase } from '@/backend/database/mongodb'
import { ProductModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'

export type StockReservationItem = {
  slug: string
  quantity: number
}

/**
 * Extracts and aggregates all SKU quantities from order items, including nested custom hamper add-ons.
 */
export function extractOrderStockItems(
  items: Iterable<{
    slug: string
    quantity: number
    hamperDetails?: {
      addons?: Iterable<{ slug?: string | null; quantity?: number | null }> | null
    } | null
  }>,
): StockReservationItem[] {
  const qtyBySlug = new Map<string, number>()
  for (const item of items) {
    qtyBySlug.set(item.slug, (qtyBySlug.get(item.slug) ?? 0) + item.quantity)
    for (const addon of item.hamperDetails?.addons ?? []) {
      const addonSlug = addon.slug ?? ''
      const totalAddonQty = (addon.quantity ?? 0) * item.quantity
      if (addonSlug && totalAddonQty > 0) {
        qtyBySlug.set(addonSlug, (qtyBySlug.get(addonSlug) ?? 0) + totalAddonQty)
      }
    }
  }
  return Array.from(qtyBySlug.entries()).map(([slug, quantity]) => ({ slug, quantity }))
}

/**
 * Runs work inside a MongoDB transaction when supported (Atlas / replica sets),
 * gracefully falling back when running against standalone mongod instances.
 */
export async function withOptionalTransaction<T>(
  work: (session?: ClientSession) => Promise<T>,
): Promise<T> {
  await connectToDatabase()
  const session = await mongoose.startSession()
  try {
    let result!: T
    try {
      await session.withTransaction(async () => {
        result = await work(session)
      })
      return result
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      const code = (err as { code?: number } | null)?.code
      const unsupportedTxn =
        code === 20 ||
        msg.includes('Transaction numbers are only allowed on a replica set') ||
        msg.includes('does not support transactions')
      if (!unsupportedTxn) {
        throw err
      }
      return await work(undefined)
    }
  } finally {
    await session.endSession()
  }
}

/**
 * Atomically validates and decrements stock for tracked products.
 * Products with `trackInventory: false` only require `inStock !== false`.
 * Compensates already-reserved tracked items if any subsequent SKU fails.
 */
export async function reserveStockBatch(
  items: StockReservationItem[],
  session?: ClientSession,
): Promise<StockReservationItem[]> {
  if (items.length === 0) return []
  await connectToDatabase()

  const slugs = items.map((i) => i.slug)
  const docs = await ProductModel.find(
    { slug: { $in: slugs }, active: { $ne: false }, status: { $nin: ['draft', 'archived'] } },
    null,
    session ? { session } : undefined,
  )
    .select('slug name inStock stockQuantity trackInventory availability')
    .lean()

  const bySlug = new Map(docs.map((d) => [d.slug, d]))
  const decremented: StockReservationItem[] = []

  try {
    for (const item of items) {
      const product = bySlug.get(item.slug)
      if (!product) {
        throw new AppError(`Product "${item.slug}" not found.`, 400, 'PRODUCT_NOT_FOUND')
      }
      if (product.inStock === false) {
        throw new AppError(`"${product.name}" is currently out of stock.`, 409, 'OUT_OF_STOCK')
      }

      const enforceStrictStock =
        Boolean(product.trackInventory) ||
        (typeof product.stockQuantity === 'number' && product.stockQuantity > 0)

      if (!enforceStrictStock) {
        continue
      }

      const updated = await ProductModel.findOneAndUpdate(
        {
          slug: item.slug,
          active: { $ne: false },
          status: { $nin: ['draft', 'archived'] },
          inStock: { $ne: false },
          stockQuantity: { $gte: item.quantity },
        },
        { $inc: { stockQuantity: -item.quantity } },
        { returnDocument: 'after', ...(session ? { session } : {}) },
      ).lean()

      if (!updated) {
        throw new AppError(
          `Only ${Math.max(0, product.stockQuantity ?? 0)} left for "${product.name}".`,
          409,
          'INSUFFICIENT_STOCK',
        )
      }

      decremented.push({ slug: item.slug, quantity: item.quantity })

      if (updated.stockQuantity <= 0 && enforceStrictStock) {
        await ProductModel.updateOne(
          { slug: item.slug, stockQuantity: { $lte: 0 } },
          { $set: { inStock: false } },
          session ? { session } : undefined,
        )
      }
    }

    return decremented
  } catch (err) {
    if (!session && decremented.length > 0) {
      await releaseStockBatch(decremented, undefined, true).catch((rollbackErr) => {
        console.error('[inventory] rollback compensation error:', rollbackErr)
      })
    }
    throw err
  }
}

export async function releaseStockBatch(
  items: StockReservationItem[],
  session?: ClientSession,
  exactReserved = false,
): Promise<void> {
  if (items.length === 0) return
  await connectToDatabase()

  for (const item of items) {
    if (item.quantity <= 0) continue
    const trackedUpdate = await ProductModel.updateOne(
      { slug: item.slug, trackInventory: true },
      {
        $inc: { stockQuantity: item.quantity },
        $set: { inStock: true },
      },
      session ? { session } : undefined,
    )
    if (trackedUpdate.matchedCount === 0) {
      await ProductModel.updateOne(
        exactReserved
          ? { slug: item.slug, trackInventory: { $ne: true } }
          : { slug: item.slug, trackInventory: { $ne: true }, stockQuantity: { $gt: 0 } },
        exactReserved
          ? {
              $inc: { stockQuantity: item.quantity },
              $set: { inStock: true },
            }
          : {
              $inc: { stockQuantity: item.quantity },
            },
        session ? { session } : undefined,
      )
    }
  }
}
