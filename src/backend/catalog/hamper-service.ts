import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { HamperConfigModel, ProductModel } from '@/backend/database/models'
import { defaultHamperConfigs, products as seedProducts } from '@/backend/database/seed/catalog-data'
import { toProduct } from '@/backend/catalog/catalog-service'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { AppError } from '@/backend/http/api-response'
import type { HamperConfig } from '@/shared/types/commerce'
import type { Product } from '@/shared/types/catalog'
import type { HamperOrderDetails, OrderPersonalisation, SubstitutionPreference } from '@/shared/types/order'

type RawHamperConfigDoc = {
  slug: string
  title: string
  description?: string
  baseProductSlugs?: string[]
  allowedAddonSlugs?: string[]
  basePackagingFee?: number
  discountPercent?: number
  maxAddons?: number
  allowPersonalisation?: boolean
  active?: boolean
  featured?: boolean
}

function toHamperConfig(doc: RawHamperConfigDoc): HamperConfig {
  return {
    slug: doc.slug,
    title: doc.title,
    description: doc.description ?? '',
    baseProductSlugs: doc.baseProductSlugs ?? [],
    allowedAddonSlugs: doc.allowedAddonSlugs ?? [],
    basePackagingFee: doc.basePackagingFee ?? 0,
    discountPercent: doc.discountPercent ?? 0,
    maxAddons: doc.maxAddons ?? 5,
    allowPersonalisation: doc.allowPersonalisation ?? true,
    active: doc.active ?? true,
    featured: Boolean(doc.featured),
  }
}

export async function getActiveHamperConfigs(): Promise<HamperConfig[]> {
  if (!isDbEnabled()) return defaultHamperConfigs.map(toHamperConfig)
  await connectToDatabase()
  const docs = await HamperConfigModel.find({ active: true })
    .select('-__v')
    .sort({ featured: -1, createdAt: -1 })
    .lean<RawHamperConfigDoc[]>()
  return docs.map(toHamperConfig)
}

export async function getHamperCatalogOptions(): Promise<{
  configs: HamperConfig[]
  bases: Product[]
  addons: Product[]
}> {
  const configs = await getActiveHamperConfigs()
  let allInStock: Product[]
  if (!isDbEnabled()) {
    allInStock = seedProducts.filter((p) => p.inStock !== false)
  } else {
    await connectToDatabase()
    const docs = await ProductModel.find({
      active: { $ne: false },
      status: { $nin: ['draft', 'archived'] },
      inStock: { $ne: false },
    })
      .select('-__v -costPrice')
      .sort({ bestSeller: -1, price: 1 })
      .lean()
    allInStock = docs.map((d) => toProduct(d))
  }

  const bases = allInStock.filter(
    (p) =>
      p.isHamperBase ||
      p.categories.some((c) => ['hamper', 'best-seller', 'real', 'chocolate', 'wedding-nikah'].includes(c)),
  )
  const addons = allInStock.filter((p) => p.isHamperAddon !== false)

  return {
    configs,
    bases: bases.length ? bases : allInStock,
    addons,
  }
}

export type HamperQuoteResult = {
  configSlug?: string
  baseProduct: Product
  addons: Array<{ product: Product; quantity: number; lineTotal: number }>
  basePrice: number
  addonsSubtotal: number
  packagingFee: number
  bundleDiscount: number
  unitPrice: number
  quantity: number
  totalPrice: number
  stockDeductions: Array<{ slug: string; quantity: number }>
  involvedProducts: Product[]
  hamperDetails: HamperOrderDetails
  personalisation: OrderPersonalisation
  substitutionPreference: SubstitutionPreference
}

export async function validateAndPriceHamper(input: {
  configSlug?: string
  baseSlug: string
  addons?: Array<{ slug: string; qty: number }>
  quantity?: number
  personalisation?: OrderPersonalisation
  substitutionPreference?: SubstitutionPreference
}): Promise<HamperQuoteResult> {
  const settings = await getLiveSiteSettings()
  if (!settings.customHamperEnabled) {
    throw new AppError('Custom hamper builder is currently unavailable.', 403, 'HAMPER_DISABLED')
  }

  const quantity = Math.max(1, Math.min(20, input.quantity ?? 1))
  const configs = await getActiveHamperConfigs()
  const config = input.configSlug
    ? configs.find((c) => c.slug === input.configSlug)
    : configs[0]

  if (input.configSlug && !config) {
    throw new AppError(`Hamper configuration "${input.configSlug}" not found.`, 404, 'HAMPER_CONFIG_NOT_FOUND')
  }

  // Aggregate addon quantities cleanly
  const addonQtyBySlug = new Map<string, number>()
  for (const addon of input.addons ?? []) {
    if (addon.slug === input.baseSlug) {
      throw new AppError('Add-on item cannot duplicate the centerpiece base item.', 400, 'INVALID_ADDON')
    }
    addonQtyBySlug.set(addon.slug, (addonQtyBySlug.get(addon.slug) ?? 0) + addon.qty)
  }

  const totalAddonUnits = Array.from(addonQtyBySlug.values()).reduce((a, b) => a + b, 0)
  const maxAddons = config?.maxAddons ?? 5
  if (totalAddonUnits > maxAddons) {
    throw new AppError(
      `Maximum ${maxAddons} add-on items allowed per hamper.`,
      400,
      'MAX_ADDONS_EXCEEDED',
    )
  }

  const allSlugs = [input.baseSlug, ...Array.from(addonQtyBySlug.keys())]
  let productDocs: Product[]

  if (!isDbEnabled()) {
    productDocs = seedProducts.filter((p) => allSlugs.includes(p.slug))
  } else {
    await connectToDatabase()
    const raw = await ProductModel.find({
      slug: { $in: allSlugs },
      active: { $ne: false },
      status: { $nin: ['draft', 'archived'] },
    })
      .select('-__v -costPrice')
      .lean()
    productDocs = raw.map((d) => toProduct(d))
  }

  const bySlug = new Map(productDocs.map((p) => [p.slug, p]))
  const baseProduct = bySlug.get(input.baseSlug)
  if (!baseProduct) {
    throw new AppError(`Base product "${input.baseSlug}" not found.`, 400, 'BASE_PRODUCT_NOT_FOUND')
  }
  if (baseProduct.inStock === false) {
    throw new AppError(`"${baseProduct.name}" is currently out of stock.`, 409, 'OUT_OF_STOCK')
  }
  let baseEligible = config?.baseProductSlugs.length
    ? config.baseProductSlugs.includes(baseProduct.slug)
    : Boolean(baseProduct.isHamperBase) ||
      baseProduct.categories.some((c) =>
        ['hamper', 'best-seller', 'real', 'chocolate', 'wedding-nikah'].includes(c),
      )

  if (!baseEligible && !config?.baseProductSlugs.length && isDbEnabled()) {
    const defaultBaseExists = await ProductModel.exists({
      active: { $ne: false },
      status: { $nin: ['draft', 'archived'] },
      inStock: { $ne: false },
      $or: [
        { isHamperBase: true },
        { categories: { $in: ['hamper', 'best-seller', 'real', 'chocolate', 'wedding-nikah'] } },
      ],
    })
    if (!defaultBaseExists) {
      baseEligible = true
    }
  }

  if (!baseEligible) {
    throw new AppError(
      `"${baseProduct.name}" is not eligible as a hamper centerpiece base.`,
      400,
      'INELIGIBLE_BASE',
    )
  }

  const enforceBaseStock =
    Boolean(baseProduct.trackInventory) || (baseProduct.stockQuantity ?? 0) > 0
  if (enforceBaseStock && quantity > (baseProduct.stockQuantity ?? 0)) {
    throw new AppError(
      `Only ${baseProduct.stockQuantity ?? 0} left for "${baseProduct.name}".`,
      409,
      'INSUFFICIENT_STOCK',
    )
  }

  const resolvedAddons: Array<{ product: Product; quantity: number; lineTotal: number }> = []
  const stockDeductions: Array<{ slug: string; quantity: number }> = [
    { slug: baseProduct.slug, quantity },
  ]

  for (const [slug, perHamperQty] of addonQtyBySlug) {
    const addon = bySlug.get(slug)
    if (!addon) {
      throw new AppError(`Add-on product "${slug}" not found.`, 400, 'ADDON_NOT_FOUND')
    }
    if (addon.inStock === false) {
      throw new AppError(`Add-on "${addon.name}" is currently out of stock.`, 409, 'OUT_OF_STOCK')
    }
    const addonAllowed = config?.allowedAddonSlugs.length
      ? config.allowedAddonSlugs.includes(addon.slug)
      : addon.isHamperAddon !== false
    if (!addonAllowed) {
      throw new AppError(
        `"${addon.name}" is not available as a hamper add-on.`,
        400,
        'INELIGIBLE_ADDON',
      )
    }
    const neededQty = perHamperQty * quantity
    const enforceAddonStock =
      Boolean(addon.trackInventory) || (addon.stockQuantity ?? 0) > 0
    if (enforceAddonStock && neededQty > (addon.stockQuantity ?? 0)) {
      throw new AppError(
        `Only ${addon.stockQuantity ?? 0} left for add-on "${addon.name}".`,
        409,
        'INSUFFICIENT_STOCK',
      )
    }

    resolvedAddons.push({
      product: addon,
      quantity: perHamperQty,
      lineTotal: addon.price * perHamperQty,
    })
    stockDeductions.push({ slug: addon.slug, quantity: neededQty })
  }

  const basePrice = baseProduct.price
  const addonsSubtotal = resolvedAddons.reduce((sum, a) => sum + a.lineTotal, 0)
  const packagingFee = config?.basePackagingFee ?? 0
  const grossUnit = basePrice + addonsSubtotal + packagingFee
  const bundleDiscount =
    config && config.discountPercent > 0 && totalAddonUnits >= 1
      ? Math.round((grossUnit * config.discountPercent) / 100)
      : 0
  const unitPrice = Math.max(1, grossUnit - bundleDiscount)

  const hamperDetails: HamperOrderDetails = {
    ...(config?.slug ? { configSlug: config.slug } : {}),
    baseSlug: baseProduct.slug,
    baseName: baseProduct.name,
    addons: resolvedAddons.map((a) => ({
      slug: a.product.slug,
      name: a.product.name,
      quantity: a.quantity,
      unitPrice: a.product.price,
    })),
    packagingFee,
    bundleDiscount,
  }

  return {
    ...(config?.slug ? { configSlug: config.slug } : {}),
    baseProduct,
    addons: resolvedAddons,
    basePrice,
    addonsSubtotal,
    packagingFee,
    bundleDiscount,
    unitPrice,
    quantity,
    totalPrice: unitPrice * quantity,
    stockDeductions,
    involvedProducts: [baseProduct, ...resolvedAddons.map((a) => a.product)],
    hamperDetails,
    personalisation: config?.allowPersonalisation === false ? {} : (input.personalisation ?? {}),
    substitutionPreference: input.substitutionPreference ?? 'confirm-whatsapp',
  }
}
