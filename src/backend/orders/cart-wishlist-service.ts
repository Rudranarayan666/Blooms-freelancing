import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CartModel, ProductModel, WishlistModel } from '@/backend/database/models'
import { products as seedProducts } from '@/backend/database/seed/catalog-data'
import { toProduct } from '@/backend/catalog/catalog-service'
import { validateAndPriceHamper } from '@/backend/catalog/hamper-service'
import {
  calculateMixedCartPartialPayment,
  type PartialPaymentQuote,
} from '@/backend/payment/partial-payment'
import {
  calculateShippingFee,
  detectShippingZone,
  evaluateCouponForCustomer,
  getLiveSiteSettings,
  validateDeliveryCompatibility,
  type ShippingZone,
} from '@/backend/catalog/pricing-service'
import { AppError } from '@/backend/http/api-response'
import type { Product } from '@/shared/types/catalog'
import type { CartSyncItem } from '@/shared/types/commerce'
import type { OrderItem, SubstitutionPreference } from '@/shared/types/order'

export type HydratedCartLine = OrderItem & {
  inStock: boolean
  stockQuantity: number
  trackInventory: boolean
  shippingType: 'local-fresh' | 'pan-india'
}

export type CartQuoteSummary = {
  items: HydratedCartLine[]
  stockRequirements: Array<{ slug: string; quantity: number }>
  subtotal: number
  discountAmount: number
  couponCode?: string
  couponError?: string
  shippingZone: ShippingZone
  shippingFee: number
  partialPaymentFee: number
  deliveryCompatible: boolean
  incompatibleProducts: string[]
  totalAmount: number
  currency: 'INR'
  partialPayment: PartialPaymentQuote
}

export async function priceCartItems(params: {
  items: CartSyncItem[]
  pincode?: string
  couponCode?: string
  uid?: string
  requestedOnlineAmount?: number
  paymentChoice?: 'full' | 'partial'
}): Promise<CartQuoteSummary> {
  const settings = await getLiveSiteSettings()
  const standardQtyBySlug = new Map<string, CartSyncItem>()
  const hamperItems: CartSyncItem[] = []

  for (const item of params.items) {
    if (item.itemType === 'custom-hamper') {
      hamperItems.push(item)
    } else {
      const existing = standardQtyBySlug.get(item.slug)
      if (existing) {
        existing.qty += item.qty
      } else {
        standardQtyBySlug.set(item.slug, { ...item })
      }
    }
  }

  const standardSlugs = Array.from(standardQtyBySlug.keys())
  let productDocs: Product[] = []

  if (standardSlugs.length > 0) {
    if (!isDbEnabled()) {
      productDocs = seedProducts.filter((p) => standardSlugs.includes(p.slug))
    } else {
      await connectToDatabase()
      const raw = await ProductModel.find({
        slug: { $in: standardSlugs },
        active: { $ne: false },
        status: { $nin: ['draft', 'archived'] },
      })
        .select('-__v -costPrice')
        .lean()
      productDocs = raw.map((d) => toProduct(d))
    }
  }

  const bySlug = new Map(productDocs.map((p) => [p.slug, p]))
  const lines: HydratedCartLine[] = []
  const involvedProducts: Product[] = []
  const stockTotals = new Map<string, number>()

  for (const [slug, item] of standardQtyBySlug) {
    if (item.qty > 50) {
      throw new AppError(`Maximum quantity per product is 50 ("${slug}").`, 400, 'MAX_QTY_EXCEEDED')
    }
    const product = bySlug.get(slug)
    if (!product) {
      throw new AppError(`Product "${slug}" not found.`, 400, 'PRODUCT_NOT_FOUND')
    }
    if (product.inStock === false) {
      throw new AppError(`"${product.name}" is currently out of stock.`, 409, 'OUT_OF_STOCK')
    }

    lines.push({
      slug: product.slug,
      name: product.name,
      price: product.price,
      ...(typeof product.originalPrice === 'number' ? { originalPrice: product.originalPrice } : {}),
      quantity: item.qty,
      image: product.images[0] || DEFAULT_PRODUCT_IMAGE,
      itemType: 'standard',
      ...(item.personalisation ? { personalisation: item.personalisation } : {}),
      ...(item.substitutionPreference ? { substitutionPreference: item.substitutionPreference } : {}),
      inStock: true,
      stockQuantity: product.stockQuantity ?? 0,
      trackInventory: Boolean(product.trackInventory),
      shippingType: product.shippingType ?? 'pan-india',
    })

    involvedProducts.push(product)
    stockTotals.set(product.slug, (stockTotals.get(product.slug) ?? 0) + item.qty)
  }

  for (const hItem of hamperItems) {
    const quote = await validateAndPriceHamper({
      configSlug: hItem.hamperConfigSlug,
      baseSlug: hItem.slug,
      addons: hItem.addonSlugs,
      quantity: hItem.qty,
      personalisation: hItem.personalisation,
      substitutionPreference: hItem.substitutionPreference,
    })

    const hasLocalFresh = quote.involvedProducts.some((p) => p.shippingType === 'local-fresh')
    lines.push({
      slug: quote.baseProduct.slug,
      name: `${quote.baseProduct.name} (Custom Hamper)`,
      price: quote.unitPrice,
      quantity: quote.quantity,
      image: quote.baseProduct.images[0] || DEFAULT_PRODUCT_IMAGE,
      itemType: 'custom-hamper',
      hamperDetails: quote.hamperDetails,
      personalisation: quote.personalisation,
      substitutionPreference: quote.substitutionPreference,
      inStock: true,
      stockQuantity: quote.baseProduct.stockQuantity ?? 0,
      trackInventory: Boolean(quote.baseProduct.trackInventory),
      shippingType: hasLocalFresh ? 'local-fresh' : 'pan-india',
    })

    involvedProducts.push(...quote.involvedProducts)
    for (const d of quote.stockDeductions) {
      stockTotals.set(d.slug, (stockTotals.get(d.slug) ?? 0) + d.quantity)
    }
  }

  // Re-verify aggregated stock across standard items + custom hampers
  for (const [slug, needed] of stockTotals) {
    const p = involvedProducts.find((prod) => prod.slug === slug)
    if (!p) continue
    const enforceStrict = Boolean(p.trackInventory) || (p.stockQuantity ?? 0) > 0
    if (enforceStrict && needed > (p.stockQuantity ?? 0)) {
      throw new AppError(
        `Only ${p.stockQuantity ?? 0} left for "${p.name}".`,
        409,
        'INSUFFICIENT_STOCK',
      )
    }
  }

  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
  const couponEval = await evaluateCouponForCustomer({
    code: params.couponCode,
    subtotal,
    uid: params.uid,
    settings,
  })

  const discountAmount = couponEval.valid ? couponEval.discountAmount : 0
  const discountedSubtotal = Math.max(0, subtotal - discountAmount)
  const shippingZone = detectShippingZone(params.pincode, settings)
  const compat = validateDeliveryCompatibility(involvedProducts, shippingZone)
  const shippingFee = calculateShippingFee(discountedSubtotal, shippingZone, settings)
  const baseTotalAmount = Math.max(0, discountedSubtotal + shippingFee)
  const partialPayment = calculateMixedCartPartialPayment({
    items: lines,
    subtotal,
    discountAmount,
    shippingFee,
    totalAmount: baseTotalAmount,
    catalogBySlug: bySlug,
    settings,
    requestedOnlineAmount: params.requestedOnlineAmount,
    paymentChoice: params.paymentChoice,
  })
  const totalAmount = partialPayment.totalAmount

  return {
    items: lines,
    stockRequirements: Array.from(stockTotals.entries()).map(([slug, quantity]) => ({
      slug,
      quantity,
    })),
    subtotal,
    discountAmount,
    ...(couponEval.valid && couponEval.code ? { couponCode: couponEval.code } : {}),
    ...(!couponEval.valid && couponEval.reason ? { couponError: couponEval.reason } : {}),
    shippingZone,
    shippingFee,
    partialPaymentFee: partialPayment.eligible ? partialPayment.partialPaymentFee : 0,
    deliveryCompatible: compat.compatible,
    incompatibleProducts: compat.incompatibleNames,
    totalAmount,
    currency: 'INR',
    partialPayment,
  }
}

export async function getCustomerCart(uid: string) {
  if (!isDbEnabled()) {
    return {
      items: [] as CartSyncItem[],
      giftNote: '',
      substitutionPreference: 'confirm-whatsapp' as SubstitutionPreference,
      couponCode: '',
      hydrated: [] as Product[],
    }
  }
  await connectToDatabase()
  const doc = await CartModel.findOne({ uid }).select('-__v').lean()
  if (!doc) {
    return {
      items: [] as CartSyncItem[],
      giftNote: '',
      substitutionPreference: 'confirm-whatsapp' as SubstitutionPreference,
      couponCode: '',
      hydrated: [] as Product[],
    }
  }

  const slugs = Array.from(
    new Set([
      ...(doc.items ?? []).map((i) => i.slug),
      ...(doc.items ?? []).flatMap((i) => (i.addonSlugs ?? []).map((a) => a.slug)),
    ]),
  )
  const products = slugs.length
    ? (
        await ProductModel.find({ slug: { $in: slugs }, active: { $ne: false } })
          .select('-__v -costPrice')
          .lean()
      ).map((d) => toProduct(d))
    : []
  const validSet = new Set(products.map((p) => p.slug))

  return {
    items: (doc.items ?? [])
      .filter((i) => validSet.has(i.slug))
      .map((i) => ({
        slug: i.slug,
        qty: i.qty,
        itemType: (i.itemType ?? 'standard') as 'standard' | 'custom-hamper',
        ...(i.hamperConfigSlug ? { hamperConfigSlug: i.hamperConfigSlug } : {}),
        ...(i.addonSlugs?.length
          ? {
              addonSlugs: i.addonSlugs
                .filter((a) => validSet.has(a.slug))
                .map((a) => ({ slug: a.slug, qty: a.qty })),
            }
          : {}),
        ...(i.personalisation
          ? {
              personalisation: {
                giftNote: i.personalisation.giftNote ?? '',
                recipientName: i.personalisation.recipientName ?? '',
                senderName: i.personalisation.senderName ?? '',
              },
            }
          : {}),
        ...(i.substitutionPreference
          ? { substitutionPreference: i.substitutionPreference as SubstitutionPreference }
          : {}),
      })),
    giftNote: doc.giftNote ?? '',
    substitutionPreference: (doc.substitutionPreference ?? 'confirm-whatsapp') as SubstitutionPreference,
    couponCode: doc.couponCode ?? '',
    hydrated: products,
  }
}

export async function saveCustomerCart(
  uid: string,
  payload: {
    items: CartSyncItem[]
    giftNote: string
    substitutionPreference: SubstitutionPreference
    couponCode: string
  },
) {
  if (!isDbEnabled()) {
    throw new AppError('Database unavailable', 503, 'DB_DISABLED')
  }
  await connectToDatabase()

  const slugs = Array.from(
    new Set([
      ...payload.items.map((i) => i.slug),
      ...payload.items.flatMap((i) => (i.addonSlugs ?? []).map((a) => a.slug)),
    ]),
  )
  const validProducts = slugs.length
    ? await ProductModel.find({ slug: { $in: slugs }, active: { $ne: false } })
        .select('slug')
        .lean()
    : []
  const validSet = new Set(validProducts.map((p) => p.slug))

  const cleanItems = payload.items
    .filter((i) => validSet.has(i.slug))
    .map((i) => ({
      ...i,
      ...(i.addonSlugs
        ? { addonSlugs: i.addonSlugs.filter((a) => validSet.has(a.slug) && a.slug !== i.slug) }
        : {}),
    }))

  await CartModel.findOneAndUpdate(
    { uid },
    {
      $set: {
        uid,
        items: cleanItems,
        giftNote: payload.giftNote,
        substitutionPreference: payload.substitutionPreference,
        couponCode: payload.couponCode.toUpperCase(),
      },
    },
    { upsert: true, returnDocument: 'after' },
  )

  return getCustomerCart(uid)
}

export async function clearCustomerCart(uid: string) {
  if (!isDbEnabled()) return
  await connectToDatabase()
  await CartModel.updateOne(
    { uid },
    { $set: { items: [], giftNote: '', couponCode: '' } },
  )
}

export async function getCustomerWishlist(uid: string): Promise<{ slugs: string[]; products: Product[] }> {
  if (!isDbEnabled()) return { slugs: [], products: [] }
  await connectToDatabase()
  const doc = await WishlistModel.findOne({ uid }).select('slugs').lean()
  const slugs = Array.from(new Set(doc?.slugs ?? []))
  if (!slugs.length) return { slugs: [], products: [] }

  const raw = await ProductModel.find({ slug: { $in: slugs }, active: { $ne: false } })
    .select('-__v -costPrice')
    .lean()
  const bySlug = new Map(raw.map((d) => [d.slug, toProduct(d)]))
  const ordered = slugs.map((s) => bySlug.get(s)).filter((p): p is Product => Boolean(p))
  return { slugs: ordered.map((p) => p.slug), products: ordered }
}

export async function setCustomerWishlist(uid: string, slugs: string[]) {
  if (!isDbEnabled()) throw new AppError('Database unavailable', 503, 'DB_DISABLED')
  await connectToDatabase()

  const uniqueSlugs = Array.from(new Set(slugs)).slice(0, 100)
  const valid = uniqueSlugs.length
    ? await ProductModel.find({ slug: { $in: uniqueSlugs }, active: { $ne: false } })
        .select('slug')
        .lean()
    : []
  const validSet = new Set(valid.map((p) => p.slug))
  const filtered = uniqueSlugs.filter((s) => validSet.has(s))

  await WishlistModel.findOneAndUpdate(
    { uid },
    { $set: { uid, slugs: filtered } },
    { upsert: true },
  )
  return getCustomerWishlist(uid)
}

export async function toggleCustomerWishlistItem(uid: string, slug: string) {
  if (!isDbEnabled()) throw new AppError('Database unavailable', 503, 'DB_DISABLED')
  await connectToDatabase()

  const product = await ProductModel.findOne({ slug, active: { $ne: false } })
    .select('slug')
    .lean()
  if (!product) {
    throw new AppError(`Product "${slug}" not found.`, 404, 'PRODUCT_NOT_FOUND')
  }

  const existing = await WishlistModel.findOne({ uid }).select('slugs').lean()
  const current = existing?.slugs ?? []
  const exists = current.includes(slug)
  const next = exists ? current.filter((s) => s !== slug) : [slug, ...current].slice(0, 100)

  await WishlistModel.findOneAndUpdate(
    { uid },
    { $set: { uid, slugs: next } },
    { upsert: true },
  )
  return { added: !exists, ...(await getCustomerWishlist(uid)) }
}
