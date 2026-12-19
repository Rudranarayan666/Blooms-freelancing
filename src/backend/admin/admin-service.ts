import { connectToDatabase } from '@/backend/database/mongodb'
import {
  CategoryModel,
  HamperConfigModel,
  PaymentModel,
  ProductModel,
  ShipmentModel,
  SiteContentModel,
} from '@/backend/database/models'
import { isDbEnabled } from '@/backend/config/env'
import { deleteCloudinaryAssets, extractCloudinaryPublicId, uploadImage } from '@/backend/media/cloudinary'
import { seedDatabase } from '@/backend/database/seed/seed-service'
import { isSafeImageSource, orderFulfillmentSchema, orderStatusSchema } from '@/backend/validation/schemas'
import { defaultSiteContent } from '@/backend/database/seed/catalog-data'
import { extractOrderStockItems, releaseStockBatch } from '@/backend/catalog/inventory-service'
import { incrementCouponUsage, releaseCouponUsage } from '@/backend/catalog/pricing-service'
import { updateOrderStatusChecked } from '@/backend/orders/order-service'
import { AppError } from '@/backend/http/api-response'
import { logAdminAction } from '@/backend/admin/audit-service'
import {
  approveOrderForDispatch,
  createAndDispatchShiprocketShipment,
  syncShipmentTracking,
} from '@/backend/shipping/shipment-service'
import { OrderModel } from '@/backend/database/models'
import type { OrderStatus } from '@/shared/types/order'

export type ActionResult = { ok: boolean; message: string; slug?: string }

function requireDb(): ActionResult | null {
  if (!isDbEnabled()) {
    return {
      ok: false,
      message: 'Connect MongoDB (set MONGODB_URI) to save changes. Preview uses read-only seed data.',
    }
  }
  return null
}

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export async function upsertProductFromForm(
  formData: FormData,
  actor?: { adminRole?: string; adminId?: string; ip?: string },
): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled

  try {
    await connectToDatabase()
    const canManageCostAndPricing = actor?.adminRole !== 'staff'
    const originalSlug = String(formData.get('originalSlug') || '')
    const name = String(formData.get('name') || '').trim()
    const price = Number(formData.get('price') || 0)
    const costPriceRaw = formData.get('costPrice')
    const costPriceStr = costPriceRaw === null ? '' : String(costPriceRaw).trim()
    const costPrice = costPriceStr ? Number(costPriceStr) : undefined
    const description = String(formData.get('description') || '').trim()
    const pleaseNote = String(formData.get('pleaseNote') || '').trim()
    const availability = String(formData.get('availability') || 'in-stock')
    const bestSeller = formData.get('bestSeller') === 'on' || formData.get('bestSeller') === 'true'
    const rawStatus = String(formData.get('status') || '').trim().toLowerCase()
    const status =
      rawStatus === 'draft' || rawStatus === 'archived' || rawStatus === 'published'
        ? rawStatus
        : formData.get('active') === 'false'
          ? 'archived'
          : 'published'
    const active = status === 'published' && formData.get('active') !== 'false'
    const customSlugRaw = String(formData.get('customSlug') || '').trim()
    const categories = String(formData.get('categories') || '')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
    const subcategories = String(formData.get('subcategories') || '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean)
    const tags = String(formData.get('tags') || '')
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 15)
    const displayOrderRaw = Number(formData.get('displayOrder') || 0)
    const displayOrder = Number.isFinite(displayOrderRaw) ? Math.trunc(displayOrderRaw) : 0
    const productDetails = String(formData.get('productDetails') || '')
      .split('\n')
      .map((d) => d.trim())
      .filter(Boolean)

    const originalPriceRaw = formData.get('originalPrice')
    const originalPriceStr = originalPriceRaw === null ? '' : String(originalPriceRaw).trim()
    const originalPrice = originalPriceStr ? Number(originalPriceStr) : undefined
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()
    const inStock = formData.get('inStock') === 'true'
    const stockQuantity = Math.trunc(Number(formData.get('stockQuantity') || 0))
    const trackInventory = formData.get('trackInventory') === 'true'
    const lowStockThreshold = Math.trunc(Number(formData.get('lowStockThreshold') || 3))
    const shippingTypeRaw = String(formData.get('shippingType') || 'pan-india')
    const shippingType = shippingTypeRaw === 'local-fresh' ? 'local-fresh' : 'pan-india'
    const sku = String(formData.get('sku') || '').trim().slice(0, 64)
    const weightGrams = Math.trunc(Number(formData.get('weightGrams') || 500))
    const isHamperBase = formData.get('isHamperBase') === 'true'
    const isHamperAddon = formData.get('isHamperAddon') === 'true'
    const partialPaymentEnabled = formData.get('partialPaymentEnabled') === 'true'
    const minAdvanceRaw = Number(formData.get('minAdvancePercent') || 50)
    const minAdvancePercent =
      Number.isFinite(minAdvanceRaw) && minAdvanceRaw >= 10 && minAdvanceRaw <= 100
        ? Math.trunc(minAdvanceRaw)
        : 50

    let variants: Array<{
      id: string
      name: string
      sku?: string
      colour?: string
      price?: number
      originalPrice?: number
      inStock?: boolean
      stockQuantity?: number
    }> = []
    const variantsJson = String(formData.get('variantsJson') || '').trim()
    if (variantsJson) {
      try {
        const parsed = JSON.parse(variantsJson)
        if (Array.isArray(parsed)) {
          variants = parsed
            .filter((v) => v && typeof v === 'object' && typeof v.name === 'string' && v.name.trim())
            .slice(0, 20)
            .map((v, idx) => ({
              id: String(v.id || `v-${idx + 1}`).trim().slice(0, 60),
              name: String(v.name).trim().slice(0, 100),
              ...(typeof v.sku === 'string' && v.sku.trim() ? { sku: v.sku.trim().slice(0, 64) } : {}),
              ...(typeof v.colour === 'string' && v.colour.trim()
                ? { colour: v.colour.trim().slice(0, 60) }
                : {}),
              ...(Number.isFinite(Number(v.price)) && Number(v.price) > 0
                ? { price: Number(v.price) }
                : {}),
              ...(Number.isFinite(Number(v.originalPrice)) && Number(v.originalPrice) > 0
                ? { originalPrice: Number(v.originalPrice) }
                : {}),
              inStock: v.inStock !== false,
              ...(Number.isFinite(Number(v.stockQuantity)) && Number(v.stockQuantity) >= 0
                ? { stockQuantity: Math.trunc(Number(v.stockQuantity)) }
                : {}),
            }))
        }
      } catch {
        return { ok: false, message: 'Invalid variants JSON format.' }
      }
    }

    if (!name || !Number.isFinite(price) || price <= 0 || price > 1_000_000) {
      return { ok: false, message: 'Valid product name and price are required.' }
    }
    if (
      canManageCostAndPricing &&
      costPrice !== undefined &&
      (!Number.isFinite(costPrice) || costPrice < 0 || costPrice > 1_000_000)
    ) {
      return { ok: false, message: 'Internal cost price must be a non-negative number.' }
    }
    if (originalPrice !== undefined && (!Number.isFinite(originalPrice) || originalPrice < 0 || originalPrice > 1_000_000)) {
      return { ok: false, message: 'Original price must be a positive number.' }
    }
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0 || stockQuantity > 100_000) {
      return { ok: false, message: 'Stock quantity must be between 0 and 100,000.' }
    }
    if (!Number.isFinite(lowStockThreshold) || lowStockThreshold < 0) {
      return { ok: false, message: 'Low stock threshold cannot be negative.' }
    }
    if (!Number.isFinite(weightGrams) || weightGrams < 1 || weightGrams > 100_000) {
      return { ok: false, message: 'Weight must be between 1g and 100,000g.' }
    }

    const discountAmount =
      originalPrice !== undefined && originalPrice > price
        ? Math.round((originalPrice - price) * 100) / 100
        : undefined
    const discountPercent =
      originalPrice !== undefined && originalPrice > price && discountAmount !== undefined
        ? Math.min(95, Math.round((discountAmount / originalPrice) * 100))
        : undefined

    const rawImages = String(formData.get('images') || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12)

    for (const img of rawImages) {
      if (!isSafeImageSource(img)) {
        return { ok: false, message: 'Invalid image format or file exceeds 5MB (JPG, PNG, WebP only).' }
      }
    }

    const images = await Promise.all(
      rawImages.map((img) => (img.startsWith('data:') ? uploadImage(img, 'bloom-blossom/products') : img)),
    )
    const expectedCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined
    const imagePublicIds = images
      .map((u) => extractCloudinaryPublicId(u, expectedCloud))
      .filter((id): id is string => Boolean(id))

    const normalizedOriginalSlug = originalSlug ? slugify(originalSlug) : ''
    const slug = normalizedOriginalSlug || (customSlugRaw ? slugify(customSlugRaw) : slugify(name))
    if (!slug) {
      return { ok: false, message: 'Product name must include letters or numbers to create a URL slug.' }
    }

    const existingBeforeSave = await ProductModel.findOne({ slug })
      .select('price originalPrice stockQuantity costPrice status images imagePublicIds variants')
      .lean<{
        price?: number
        originalPrice?: number
        stockQuantity?: number
        costPrice?: number
        status?: string
        images?: string[]
        imagePublicIds?: string[]
        variants?: Array<{ id: string; price?: number; originalPrice?: number }>
      }>()

    if (!normalizedOriginalSlug && existingBeforeSave) {
      return {
        ok: false,
        message: `A product with slug "${slug}" already exists. Choose a unique name or custom slug.`,
      }
    }

    const safeVariants = canManageCostAndPricing
      ? variants
      : variants.map((v) => {
          const prevV = existingBeforeSave?.variants?.find((pv) => pv.id === v.id)
          const base = {
            id: v.id,
            name: v.name,
            ...(v.sku ? { sku: v.sku } : {}),
            ...(v.colour ? { colour: v.colour } : {}),
            inStock: v.inStock,
            ...(typeof v.stockQuantity === 'number' ? { stockQuantity: v.stockQuantity } : {}),
          }
          return {
            ...base,
            ...(typeof prevV?.price === 'number' ? { price: prevV.price } : {}),
            ...(typeof prevV?.originalPrice === 'number' ? { originalPrice: prevV.originalPrice } : {}),
          }
        })

    const setFields: Record<string, unknown> = {
      slug,
      name,
      description,
      productDetails,
      pleaseNote,
      availability,
      inStock: trackInventory && stockQuantity === 0 ? false : inStock,
      stockQuantity,
      trackInventory,
      lowStockThreshold,
      shippingType,
      weightGrams,
      isHamperBase,
      isHamperAddon,
      bestSeller,
      categories,
      subcategories,
      tags,
      ...(formData.has('displayOrder') || !existingBeforeSave ? { displayOrder } : {}),
      status,
      variants: safeVariants,
      seoTitle,
      seoDescription,
      ...(formData.has('images') || images.length ? { images, imagePublicIds } : {}),
      active,
    }
    if (canManageCostAndPricing) {
      setFields.price = price
      setFields.partialPaymentEnabled = partialPaymentEnabled
      if (formData.has('minAdvancePercent') || !existingBeforeSave) {
        setFields.minAdvancePercent = minAdvancePercent
      }
      if (originalPrice !== undefined && originalPrice > 0) setFields.originalPrice = originalPrice
      if (costPrice !== undefined) setFields.costPrice = costPrice
      if (discountAmount !== undefined) setFields.discountAmount = discountAmount
      if (discountPercent !== undefined) setFields.discountPercent = discountPercent
    } else if (!existingBeforeSave) {
      setFields.price = price
    }
    if (sku) setFields.sku = sku

    const unsetFields: Record<string, 1> = {}
    if (canManageCostAndPricing && (originalPrice === undefined || originalPrice <= 0)) {
      unsetFields.originalPrice = 1
      unsetFields.discountAmount = 1
      unsetFields.discountPercent = 1
    } else if (canManageCostAndPricing && originalPrice !== undefined && originalPrice <= price) {
      unsetFields.discountAmount = 1
      unsetFields.discountPercent = 1
    }
    if (canManageCostAndPricing && costPrice === undefined && costPriceRaw !== null) {
      unsetFields.costPrice = 1
    }
    if (!sku) unsetFields.sku = 1

    await ProductModel.updateOne(
      { slug },
      {
        $set: setFields,
        ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
      },
      { upsert: true },
    )

    if ((formData.has('images') || images.length) && existingBeforeSave?.images?.length) {
      const nextUrlSet = new Set(images)
      const nextPublicIdSet = new Set(imagePublicIds)
      const removedPrevUrls = existingBeforeSave.images.filter((u) => !nextUrlSet.has(u))
      const removedCandidateIds = removedPrevUrls
        .map((u) => extractCloudinaryPublicId(u, expectedCloud))
        .filter((id): id is string => Boolean(id && !nextPublicIdSet.has(id)))
      const safeToDelete: string[] = []
      for (const id of removedCandidateIds) {
        const stillReferenced = await ProductModel.exists({
          slug: { $ne: slug },
          $or: [
            { imagePublicIds: id },
            { images: { $in: removedPrevUrls.filter((u) => extractCloudinaryPublicId(u, expectedCloud) === id) } },
          ],
        })
        if (!stillReferenced) safeToDelete.push(id)
      }
      if (safeToDelete.length > 0) {
        await deleteCloudinaryAssets(safeToDelete).catch(() => null)
      }
    }

    await logAdminAction({
      action: originalSlug ? 'product.update' : 'product.create',
      entityType: 'product',
      entityId: slug,
      actorRole: actor?.adminRole,
      actorId: actor?.adminId,
      ip: actor?.ip,
      metadata: {
        prevPrice: existingBeforeSave?.price,
        nextPrice: canManageCostAndPricing ? price : existingBeforeSave?.price,
        prevStock: existingBeforeSave?.stockQuantity,
        nextStock: stockQuantity,
        status,
      },
      summary: `${originalSlug ? 'Updated' : 'Created'} product "${name}" (${status}, stock ${stockQuantity})`,
    })

    return { ok: true, message: originalSlug ? 'Product updated.' : 'Product added.', slug }
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return {
        ok: false,
        message: 'A product with the same slug or SKU already exists. Please use a unique value.',
      }
    }
    console.error('[admin] saveProduct error:', error)
    return { ok: false, message: 'Something went wrong saving the product.' }
  }
}

export async function removeProductBySlug(slug: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const existing = await ProductModel.findOne({ slug })
      .select({ images: 1, imagePublicIds: 1 })
      .lean()
    await Promise.all([
      ProductModel.deleteOne({ slug }),
      HamperConfigModel.updateMany(
        { $or: [{ baseProductSlugs: slug }, { allowedAddonSlugs: slug }] },
        { $pull: { baseProductSlugs: slug, allowedAddonSlugs: slug } },
      ),
    ])
    if (existing) {
      const expectedCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined
      const publicIds = Array.from(
        new Set([
          ...(Array.isArray(existing.imagePublicIds) ? existing.imagePublicIds : []),
          ...(Array.isArray(existing.images)
            ? existing.images
                .map((u) => extractCloudinaryPublicId(u, expectedCloud))
                .filter((id): id is string => Boolean(id))
            : []),
        ]),
      )
      const unreferencedIds: string[] = []
      for (const id of publicIds) {
        const stillUsedByCloneOrSibling = await ProductModel.exists({
          slug: { $ne: slug },
          $or: [
            { imagePublicIds: id },
            ...(Array.isArray(existing.images) && existing.images.length
              ? [
                  {
                    images: {
                      $in: existing.images.filter(
                        (u) => extractCloudinaryPublicId(u, expectedCloud) === id,
                      ),
                    },
                  },
                ]
              : []),
          ],
        })
        if (!stillUsedByCloneOrSibling) {
          unreferencedIds.push(id)
        }
      }
      await deleteCloudinaryAssets(unreferencedIds)
    }
    await logAdminAction({
      action: 'product.delete',
      entityType: 'product',
      entityId: slug,
      summary: `Deleted product "${slug}"`,
    })
    return { ok: true, message: 'Product deleted.' }
  } catch (error) {
    console.error('[admin] deleteProduct error:', error)
    return { ok: false, message: 'Could not delete the product.' }
  }
}

export async function upsertCategoryFromForm(formData: FormData): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const originalSlug = String(formData.get('originalSlug') || '')
    const name = String(formData.get('name') || '').trim()
    const rawIcon = String(formData.get('icon') || '').trim()
    const rawLabel = String(formData.get('label') || '').trim()
    const blurb = String(formData.get('blurb') || '').trim()
    const parentSlug = String(formData.get('parentSlug') || '').trim().toLowerCase()
    const featured = formData.get('featured') === 'true'
    const showOnHomepage = formData.get('showOnHomepage') !== 'false'
    const order = Number(formData.get('order') || 0)
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()

    if (!name) return { ok: false, message: 'Category name is required.' }
    if (!Number.isFinite(order)) return { ok: false, message: 'Display order must be a valid number.' }

    const normalizedOriginalSlug = originalSlug ? slugify(originalSlug) : ''
    const slug = normalizedOriginalSlug || slugify(name)
    if (!slug) {
      return { ok: false, message: 'Category name must include letters or numbers to create a URL slug.' }
    }
    const label = rawLabel || name

    if (rawIcon && !isSafeImageSource(rawIcon)) {
      return { ok: false, message: 'Invalid icon image or file exceeds 5MB (JPG, PNG, WebP only).' }
    }

    if (parentSlug && parentSlug === slug) {
      return { ok: false, message: 'A category cannot be its own parent.' }
    }

    const prevCategory = await CategoryModel.findOne({ slug }).select('icon').lean<{ icon?: string }>()
    if (!normalizedOriginalSlug && prevCategory) {
      return {
        ok: false,
        message: `A category with slug "${slug}" already exists. Choose a different name.`,
      }
    }
    const icon = rawIcon.startsWith('data:') ? await uploadImage(rawIcon, 'bloom-blossom/categories') : rawIcon

    await CategoryModel.updateOne(
      { slug },
      {
        $set: {
          slug,
          name,
          icon,
          label,
          blurb,
          parentSlug,
          featured,
          showOnHomepage,
          order,
          seoTitle,
          seoDescription,
        },
      },
      { upsert: true },
    )
    if (prevCategory?.icon && prevCategory.icon !== icon) {
      const expectedCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined
      const oldId = extractCloudinaryPublicId(prevCategory.icon, expectedCloud)
      if (oldId && !(await CategoryModel.exists({ slug: { $ne: slug }, icon: prevCategory.icon }))) {
        await deleteCloudinaryAssets([oldId]).catch(() => null)
      }
    }
    await logAdminAction({
      action: originalSlug ? 'category.update' : 'category.create',
      entityType: 'category',
      entityId: slug,
      summary: `${originalSlug ? 'Updated' : 'Created'} category "${name}"`,
    })
    return { ok: true, message: originalSlug ? 'Category updated.' : 'Category added.' }
  } catch (error) {
    console.error('[admin] saveCategory error:', error)
    return { ok: false, message: 'Something went wrong saving the category.' }
  }
}

export async function removeCategoryBySlug(slug: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const prevCategory = await CategoryModel.findOne({ slug }).select('icon').lean<{ icon?: string }>()
    await Promise.all([
      CategoryModel.deleteOne({ slug }),
      CategoryModel.updateMany({ parentSlug: slug }, { $set: { parentSlug: '' } }),
      ProductModel.updateMany({ categories: slug }, { $pull: { categories: slug } }),
    ])
    if (prevCategory?.icon) {
      const expectedCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined
      const oldId = extractCloudinaryPublicId(prevCategory.icon, expectedCloud)
      if (oldId && !(await CategoryModel.exists({ icon: prevCategory.icon }))) {
        await deleteCloudinaryAssets([oldId]).catch(() => null)
      }
    }
    await logAdminAction({
      action: 'category.delete',
      entityType: 'category',
      entityId: slug,
      summary: `Deleted category "${slug}" and detached product links`,
    })
    return { ok: true, message: 'Category deleted.' }
  } catch (error) {
    console.error('[admin] deleteCategory error:', error)
    return { ok: false, message: 'Could not delete the category.' }
  }
}

export async function upsertSiteContentFromForm(formData: FormData): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const rawBanners = String(formData.get('banners') || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12)

    for (const img of rawBanners) {
      if (!isSafeImageSource(img)) {
        return { ok: false, message: 'One or more banner images are invalid or exceed 5MB (JPG, PNG, WebP only).' }
      }
    }

    const banners = await Promise.all(
      rawBanners.map((img) => (img.startsWith('data:') ? uploadImage(img, 'bloom-blossom/banners') : img)),
    )

    const existing = await SiteContentModel.findOne({ key: 'site' }).select('value').lean<{ value?: Record<string, unknown> }>()
    const prev = existing?.value ?? {}

    const rawHeroImg = String(formData.get('heroImage') || '').trim()
    if (rawHeroImg && !isSafeImageSource(rawHeroImg)) {
      return { ok: false, message: 'Hero image is invalid or exceeds 5MB (JPG, PNG, WebP only).' }
    }
    const heroImage = rawHeroImg
      ? rawHeroImg.startsWith('data:')
        ? await uploadImage(rawHeroImg, 'bloom-blossom/banners')
        : rawHeroImg
      : formData.has('heroImage')
        ? ''
        : String(prev.heroImage || defaultSiteContent.heroImage || '')

    const announcementHighlights = String(formData.get('announcementHighlights') || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8)

    const trustPillars = [0, 1, 2]
      .map((idx) => ({
        title: String(formData.get(`trustTitle${idx}`) || '').trim().slice(0, 100),
        body: String(formData.get(`trustBody${idx}`) || '').trim().slice(0, 300),
      }))
      .filter((item) => item.title && item.body)

    const aboutHighlights = [0, 1, 2]
      .map((idx) => ({
        title: String(formData.get(`aboutCardTitle${idx}`) || '').trim().slice(0, 100),
        body: String(formData.get(`aboutCardBody${idx}`) || '').trim().slice(0, 300),
      }))
      .filter((item) => item.title && item.body)

    const policyOverridesRaw = String(formData.get('policyOverridesJson') || '').trim()
    let policyOverrides = prev.policyOverrides ?? []
    if (policyOverridesRaw) {
      try {
        const parsed = JSON.parse(policyOverridesRaw)
        if (Array.isArray(parsed)) {
          policyOverrides = parsed
            .map((p) => ({
              slug: String(p?.slug || '').trim().slice(0, 80),
              title: String(p?.title || '').trim().slice(0, 120),
              body: String(p?.body || '').trim().slice(0, 8000),
            }))
            .filter((p) => p.slug && p.body)
        }
      } catch {
        return { ok: false, message: 'Invalid policy overrides format.' }
      }
    }

    const pickStr = (key: string, fallback: unknown) =>
      formData.has(key) ? String(formData.get(key) ?? '').trim() : String(fallback ?? '')

    const socialLinks = {
      instagramUrl: pickStr('instagramUrl', prev.instagramUrl || defaultSiteContent.instagramUrl || '').slice(0, 300),
      youtubeUrl: pickStr('youtubeUrl', prev.youtubeUrl || defaultSiteContent.youtubeUrl || '').slice(0, 300),
      mapsUrl: pickStr('mapsUrl', prev.mapsUrl || defaultSiteContent.mapsUrl || '').slice(0, 500),
      mapEmbedUrl: pickStr('mapEmbedUrl', prev.mapEmbedUrl || defaultSiteContent.mapEmbedUrl || '').slice(0, 800),
    }
    for (const link of Object.values(socialLinks)) {
      if (link && !link.startsWith('https://')) {
        return { ok: false, message: 'Instagram, YouTube, and map links must start with https://.' }
      }
    }

    const value = {
      ...defaultSiteContent,
      ...prev,
      heroHeadline: pickStr('heroHeadline', prev.heroHeadline || defaultSiteContent.heroHeadline) || defaultSiteContent.heroHeadline,
      heroSubtext: pickStr('heroSubtext', prev.heroSubtext || defaultSiteContent.heroSubtext),
      heroImage,
      aboutTitle: pickStr('aboutTitle', prev.aboutTitle || defaultSiteContent.aboutTitle),
      aboutBody: pickStr('aboutBody', prev.aboutBody || defaultSiteContent.aboutBody),
      announcement: pickStr('announcement', prev.announcement || defaultSiteContent.announcement),
      announcementEnabled: formData.get('announcementEnabled') === 'true',
      announcementHighlights: formData.has('announcementHighlights')
        ? announcementHighlights
        : prev.announcementHighlights,
      banners,
      contactPhone: pickStr('contactPhone', prev.contactPhone || defaultSiteContent.contactPhone) || defaultSiteContent.contactPhone,
      contactEmail: pickStr('contactEmail', prev.contactEmail || defaultSiteContent.contactEmail) || defaultSiteContent.contactEmail,
      contactAddress: pickStr('contactAddress', prev.contactAddress || defaultSiteContent.contactAddress),
      promiseTitle: pickStr('promiseTitle', prev.promiseTitle || defaultSiteContent.promiseTitle || ''),
      promiseBody: pickStr('promiseBody', prev.promiseBody || defaultSiteContent.promiseBody || ''),
      promiseFooter: pickStr('promiseFooter', prev.promiseFooter || defaultSiteContent.promiseFooter || ''),
      featuredSectionTitle: pickStr(
        'featuredSectionTitle',
        prev.featuredSectionTitle || defaultSiteContent.featuredSectionTitle || '',
      ),
      showCollections: formData.get('showCollections') !== 'false',
      showGiftDiscovery: formData.get('showGiftDiscovery') !== 'false',
      ...(formData.has('trustPillars') || formData.has('trustTitle0') || trustPillars.length > 0
        ? { trustPillars }
        : {}),
      ...(formData.has('aboutHighlights') || formData.has('aboutCardTitle0') || aboutHighlights.length > 0
        ? { aboutHighlights }
        : {}),
      policyOverrides,
      ...socialLinks,
    }

    await SiteContentModel.findOneAndUpdate({ key: 'site' }, { value }, { upsert: true })
    await logAdminAction({
      action: 'site_content.update',
      entityType: 'site_content',
      entityId: 'site',
      summary: 'Updated storefront hero, banners, announcement, or studio copy',
    })
    return { ok: true, message: 'Changes saved successfully.' }
  } catch (error) {
    console.error('[admin] saveSiteContent error:', error)
    return { ok: false, message: 'Something went wrong saving your content.' }
  }
}

export async function setOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  const parsedStatus = orderStatusSchema.safeParse(status)
  if (!parsedStatus.success) {
    return { ok: false, message: 'Invalid order status.' }
  }
  try {
    await updateOrderStatusChecked(
      orderNumber,
      parsedStatus.data as OrderStatus,
      'admin',
      'Updated via admin dashboard',
    )
    await logAdminAction({
      action: 'order.status',
      entityType: 'order',
      entityId: orderNumber,
      summary: `Updated order #${orderNumber} status to ${parsedStatus.data}`,
    })
    return { ok: true, message: 'Order status updated.' }
  } catch (error) {
    console.error('[admin] updateOrderStatus error:', error)
    const msg = error instanceof AppError ? error.message : 'Could not update the order.'
    return { ok: false, message: msg }
  }
}

export async function seedCatalogAction(): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    const result = await seedDatabase()
    return {
      ok: true,
      message: `Seeded ${result.products} products and ${result.categories} categories.`,
    }
  } catch (error) {
    console.error('[admin] runSeed error:', error)
    return { ok: false, message: 'Seeding failed. Check your MongoDB connection.' }
  }
}

export async function quickUpdateProductBySlug(
  slug: string,
  patch: { inStock?: boolean; bestSeller?: boolean; active?: boolean },
): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const update: Record<string, unknown> = {}
    if (typeof patch.inStock === 'boolean') update.inStock = patch.inStock
    if (typeof patch.bestSeller === 'boolean') update.bestSeller = patch.bestSeller
    if (typeof patch.active === 'boolean') {
      update.active = patch.active
      update.status = patch.active ? 'published' : 'archived'
    }
    const res = await ProductModel.updateOne({ slug }, { $set: update })
    if (res.matchedCount === 0) {
      return { ok: false, message: `Product "${slug}" not found.` }
    }
    await logAdminAction({
      action: 'product.quick_update',
      entityType: 'product',
      entityId: slug,
      metadata: update,
      summary: `Quick-updated product "${slug}"`,
    })
    return { ok: true, message: 'Product updated.' }
  } catch (error) {
    console.error('[admin] quickUpdateProduct error:', error)
    return { ok: false, message: 'Could not update product status.' }
  }
}

export async function cloneProductBySlug(slug: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const source = await ProductModel.findOne({ slug }).lean()
    if (!source) return { ok: false, message: 'Source product not found.' }
    const newSlug = `${source.slug}-copy-${Date.now().toString().slice(-4)}`
    await ProductModel.create({
      slug: newSlug,
      name: `${source.name} (Copy)`,
      price: source.price,
      ...(source.originalPrice ? { originalPrice: source.originalPrice } : {}),
      ...(source.costPrice !== undefined ? { costPrice: source.costPrice } : {}),
      images: source.images ?? [],
      imagePublicIds: source.imagePublicIds ?? [],
      categories: source.categories ?? [],
      subcategories: source.subcategories ?? [],
      tags: source.tags ?? [],
      variants: source.variants ?? [],
      description: source.description ?? '',
      productDetails: source.productDetails ?? [],
      pleaseNote: source.pleaseNote ?? '',
      inStock: source.inStock ?? true,
      stockQuantity: source.stockQuantity ?? 0,
      trackInventory: Boolean(source.trackInventory),
      lowStockThreshold: source.lowStockThreshold ?? 3,
      shippingType: source.shippingType ?? 'pan-india',
      weightGrams: source.weightGrams ?? 500,
      ...(source.dimensionsCm ? { dimensionsCm: source.dimensionsCm } : {}),
      ...(source.sku ? { sku: `${source.sku}-COPY-${newSlug.slice(-4).toUpperCase()}` } : {}),
      seoTitle: source.seoTitle ?? '',
      seoDescription: source.seoDescription ?? '',
      partialPaymentEnabled: Boolean(source.partialPaymentEnabled),
      minAdvancePercent: source.minAdvancePercent ?? 50,
      displayOrder: source.displayOrder ?? 100,
      isHamperBase: Boolean(source.isHamperBase),
      isHamperAddon: Boolean(source.isHamperAddon),
      availability: source.availability ?? 'in-stock',
      bestSeller: false,
      status: 'draft',
      active: false,
    })
    await logAdminAction({
      action: 'product.clone',
      entityType: 'product',
      entityId: newSlug,
      summary: `Cloned product "${slug}" into "${newSlug}"`,
    })
    return { ok: true, message: `Duplicated as "${source.name} (Copy)".`, slug: newSlug }
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return { ok: false, message: 'Could not duplicate product due to a duplicate slug or SKU. Please retry.' }
    }
    console.error('[admin] cloneProduct error:', error)
    return { ok: false, message: 'Failed to duplicate product.' }
  }
}

export async function reorderCategoriesInOrder(orderedSlugs: string[]): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    await Promise.all(
      orderedSlugs.map((slug, idx) => CategoryModel.updateOne({ slug }, { $set: { order: idx } })),
    )
    await logAdminAction({
      action: 'category.reorder',
      entityType: 'category',
      entityId: 'order',
      summary: `Reordered ${orderedSlugs.length} categories`,
    })
    return { ok: true, message: 'Category display order updated.' }
  } catch (error) {
    console.error('[admin] reorderCategories error:', error)
    return { ok: false, message: 'Could not reorder categories.' }
  }
}

export async function setOrderFulfillment(
  orderNumber: string,
  payload: Record<string, unknown>,
  actor?: { adminRole?: string },
): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  const parsed = orderFulfillmentSchema.safeParse(payload)
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || 'Invalid fulfillment details.' }
  }
  try {
    await connectToDatabase()
    const order = await OrderModel.findOne({ orderNumber })
    if (!order) return { ok: false, message: 'Order not found.' }

    const currentPaymentStatus = order.paymentStatus ?? 'pending'
    const paymentStatusChanged =
      Boolean(parsed.data.paymentStatus) && parsed.data.paymentStatus !== currentPaymentStatus

    if (paymentStatusChanged && actor?.adminRole === 'staff') {
      return {
        ok: false,
        message: 'Only an owner or admin can change payment status.',
      }
    }
    if (parsed.data.paymentStatus === 'refunded' && currentPaymentStatus !== 'refunded') {
      return {
        ok: false,
        message: 'Issue a Razorpay refund instead of setting the payment status to refunded.',
      }
    }
    if (
      parsed.data.paymentStatus === 'paid' &&
      (order.status === 'cancelled' ||
        order.status === 'refunded' ||
        currentPaymentStatus === 'refunded' ||
        currentPaymentStatus === 'partially-refunded')
    ) {
      return {
        ok: false,
        message: `Cannot mark a ${currentPaymentStatus === 'refunded' || currentPaymentStatus === 'partially-refunded' ? currentPaymentStatus : order.status} order as paid.`,
      }
    }
    if (
      parsed.data.paymentStatus === 'paid' &&
      currentPaymentStatus !== 'paid' &&
      order.isPartialPaymentOrder
    ) {
      return {
        ok: false,
        message: 'This is a partial-payment order. Use "Record Balance Received" instead.',
      }
    }

    const setFields: Record<string, unknown> = {}
    const trackingPatch: Record<string, unknown> = {}
    if (parsed.data.courierName !== undefined) {
      setFields.courierName = parsed.data.courierName
      trackingPatch.courierName = parsed.data.courierName
    }
    if (parsed.data.awbCode !== undefined) {
      setFields.awbCode = parsed.data.awbCode
      trackingPatch.awbCode = parsed.data.awbCode
    }
    if (parsed.data.trackingUrl !== undefined) {
      setFields.trackingUrl = parsed.data.trackingUrl
      trackingPatch.trackingUrl = parsed.data.trackingUrl
    }
    const unsetFields: Record<string, 1> = {}

    if (parsed.data.paymentStatus && parsed.data.paymentStatus !== order.paymentStatus) {
      if (parsed.data.paymentStatus === 'partially-refunded') {
        return {
          ok: false,
          message: 'Partially refunded status is set automatically by Razorpay refunds.',
        }
      }
      if (order.paymentStatus === 'paid' && parsed.data.paymentStatus !== 'paid') {
        return {
          ok: false,
          message: 'Paid order status cannot be downgraded manually; issue a refund instead.',
        }
      }
      setFields.paymentStatus = parsed.data.paymentStatus
      if (parsed.data.paymentStatus === 'paid' && order.paymentStatus !== 'paid') {
        const totalAmount =
          typeof order.totalAmount === 'number' ? order.totalAmount : (order.subtotal ?? 0)
        setFields.paidAt = new Date()
        setFields.onlinePaidAmount = totalAmount
        setFields.outstandingBalance = 0
        setFields.paymentLedgerStatus = 'PAID'
        unsetFields.expiresAt = 1
        if (order.status === 'pending' || order.status === 'sent-via-whatsapp') {
          setFields.status = 'confirmed'
        }
        if (order.couponCode && !order.couponReserved) {
          const incOk = await incrementCouponUsage(order.couponCode)
            .then(() => true)
            .catch(() => false)
          if (incOk) setFields.couponReserved = true
        }
      }
    }
    if (parsed.data.substitutionNote !== undefined) {
      setFields['substitutionRecord.note'] = parsed.data.substitutionNote
      if (parsed.data.substitutionNote !== '') {
        setFields['substitutionRecord.requested'] = true
      }
      setFields['substitutionRecord.updatedAt'] = new Date()
    }

    if (Object.keys(setFields).length > 0 || Object.keys(unsetFields).length > 0) {
      const markingPaid = parsed.data.paymentStatus === 'paid' && order.paymentStatus !== 'paid'
      const filter: Record<string, unknown> = markingPaid
        ? { orderNumber, paymentStatus: { $nin: ['paid', 'refunded', 'partially-refunded'] } }
        : { orderNumber }
      const updateRes = await OrderModel.updateOne(
        filter,
        {
          ...(Object.keys(setFields).length ? { $set: setFields } : {}),
          ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
          ...(markingPaid
            ? {
                $push: {
                  statusHistory: {
                    status: (setFields.status as string | undefined) || order.status,
                    note: 'Payment status updated to paid via admin fulfillment',
                    updatedBy: 'admin',
                    updatedAt: new Date(),
                  },
                },
              }
            : {}),
        },
      )
      if (markingPaid && updateRes.matchedCount === 0 && setFields.couponReserved && order.couponCode) {
        await releaseCouponUsage(order.couponCode).catch(() => null)
      }
    }

    // Keep ShipmentModel tracking fields aligned with manual admin updates
    if (Object.keys(trackingPatch).length > 0) {
      await ShipmentModel.updateOne({ orderNumber }, { $set: trackingPatch })
    }

    await logAdminAction({
      action: 'order.fulfillment_update',
      entityType: 'order',
      entityId: orderNumber,
      summary: `Updated fulfillment for order #${orderNumber}${parsed.data.awbCode ? ` (AWB ${parsed.data.awbCode})` : ''}`,
    })
    return { ok: true, message: 'Order payment & fulfillment updated.' }
  } catch (error) {
    console.error('[admin] setOrderFulfillment error:', error)
    return { ok: false, message: 'Could not update fulfillment details.' }
  }
}

export async function setOrderPaid(orderNumber: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const order = await OrderModel.findOne({ orderNumber })
      .select('status paymentStatus couponCode couponReserved items subtotal totalAmount onlineAdvanceExpected isPartialPaymentOrder')
      .lean()
    if (!order) return { ok: false, message: 'Order not found.' }
    if (
      order.status === 'cancelled' ||
      order.status === 'refunded' ||
      order.paymentStatus === 'refunded' ||
      order.paymentStatus === 'partially-refunded'
    ) {
      return {
        ok: false,
        message: `Cannot mark a ${order.paymentStatus === 'refunded' || order.paymentStatus === 'partially-refunded' ? order.paymentStatus : order.status} order as paid.`,
      }
    }
    if (order.paymentStatus === 'paid') {
      return { ok: true, message: `Order #${orderNumber} is already paid.` }
    }
    if (order.isPartialPaymentOrder) {
      return {
        ok: false,
        message: 'This is a partial-payment order. Use "Record Balance Received" instead.',
      }
    }
    const nextStatus =
      order.status === 'pending' || order.status === 'sent-via-whatsapp'
        ? 'confirmed'
        : order.status
    let claimedCoupon = false
    if (order.couponCode && !order.couponReserved) {
      claimedCoupon = await incrementCouponUsage(order.couponCode)
        .then(() => true)
        .catch(() => false)
    }
    const totalAmount = order.totalAmount ?? order.subtotal ?? 0
    const updated = await OrderModel.findOneAndUpdate(
      { orderNumber, paymentStatus: { $nin: ['paid', 'refunded', 'partially-refunded'] } },
      {
        $set: {
          paymentStatus: 'paid',
          paidAt: new Date(),
          status: nextStatus,
          onlinePaidAmount: totalAmount,
          outstandingBalance: 0,
          paymentLedgerStatus: 'PAID',
          ...(claimedCoupon ? { couponReserved: true } : {}),
        },
        $unset: { expiresAt: 1 },
        $push: {
          statusHistory: {
            status: nextStatus,
            note: 'Prepaid payment verified and marked paid by admin',
            updatedBy: 'admin',
            updatedAt: new Date(),
          },
        },
      },
      { returnDocument: 'after' },
    )
    if (!updated) {
      if (claimedCoupon && order.couponCode) {
        await releaseCouponUsage(order.couponCode).catch(() => null)
      }
      return { ok: true, message: `Order #${orderNumber} is already paid.` }
    }
    await logAdminAction({
      action: 'order.markPaid',
      entityType: 'order',
      entityId: orderNumber,
      summary: `Marked prepaid order #${orderNumber} as paid`,
    })
    return { ok: true, message: `Order #${orderNumber} marked paid.` }
  } catch (error) {
    console.error('[admin] setOrderPaid error:', error)
    const msg = error instanceof AppError ? error.message : 'Could not mark order as paid.'
    return { ok: false, message: msg }
  }
}

export async function removeOrderByNumber(orderNumber: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const existing = await OrderModel.findOne({ orderNumber }).lean()
    if (!existing) {
      return { ok: false, message: `Order #${orderNumber} not found.` }
    }
    if (
      ['paid', 'partially-refunded', 'refunded'].includes(existing.paymentStatus ?? '') ||
      (existing.onlinePaidAmount ?? 0) > 0 ||
      (existing.offlineCollectedAmount ?? 0) > 0
    ) {
      return {
        ok: false,
        message: 'Orders with recorded payments or refunds cannot be deleted. Retain them for accounting audit.',
      }
    }
    const hasSettledPayment = await PaymentModel.exists({
      orderNumber,
      status: { $in: ['captured', 'partially-refunded', 'refunded'] },
    })
    if (hasSettledPayment) {
      return {
        ok: false,
        message: 'Orders with captured or refunded payment records cannot be deleted.',
      }
    }
    const deleted = await OrderModel.findOneAndDelete({
      orderNumber,
      paymentStatus: { $nin: ['paid', 'partially-refunded', 'refunded'] },
      $and: [
        { $or: [{ onlinePaidAmount: { $exists: false } }, { onlinePaidAmount: { $lte: 0 } }] },
        { $or: [{ offlineCollectedAmount: { $exists: false } }, { offlineCollectedAmount: { $lte: 0 } }] },
      ],
    }).lean()
    if (!deleted) {
      return {
        ok: false,
        message: 'Order state changed or payment was recorded; deletion aborted.',
      }
    }
    if (
      deleted.inventoryReserved &&
      !['delivered', 'cancelled', 'refunded'].includes(deleted.status ?? 'pending')
    ) {
      const hasExact = Array.isArray(deleted.reservedItems) && deleted.reservedItems.length > 0
      const releaseItems = hasExact
        ? deleted.reservedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
        : extractOrderStockItems(deleted.items ?? [])
      await releaseStockBatch(releaseItems, undefined, hasExact)
    }
    if (deleted.couponCode && deleted.couponReserved) {
      await releaseCouponUsage(deleted.couponCode).catch(() => null)
    }
    await Promise.all([
      PaymentModel.deleteMany({
        orderNumber,
        status: { $nin: ['captured', 'partially-refunded', 'refunded'] },
      }),
      ShipmentModel.deleteMany({ orderNumber }),
    ])
    await logAdminAction({
      action: 'order.delete',
      entityType: 'order',
      entityId: orderNumber,
      summary: `Deleted unpaid order #${orderNumber}`,
    })
    return { ok: true, message: `Order #${orderNumber} deleted.` }
  } catch (error) {
    console.error('[admin] deleteOrder error:', error)
    return { ok: false, message: 'Could not delete order.' }
  }
}

export async function pushOrderToShiprocketService(orderNumber: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await approveOrderForDispatch(orderNumber, 'admin-dashboard')
    const shipment = await createAndDispatchShiprocketShipment({
      orderNumber,
      ip: 'admin-dashboard',
    })
    return {
      ok: true,
      message: `Shiprocket shipment synced (AWB: ${shipment.awbCode || 'created'}).`,
    }
  } catch (error) {
    console.error('[admin] pushOrderToShiprocketService error:', error)
    return {
      ok: false,
      message: error instanceof AppError ? error.message : 'Could not push order to Shiprocket.',
    }
  }
}

export async function syncOrderShiprocketTrackingService(
  orderNumber: string,
): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    const shipment = await syncShipmentTracking(orderNumber)
    return { ok: true, message: `Synced Shiprocket status: ${shipment.status}` }
  } catch (error) {
    console.error('[admin] syncOrderShiprocketTrackingService error:', error)
    return {
      ok: false,
      message: error instanceof AppError ? error.message : 'Failed to sync Shiprocket tracking.',
    }
  }
}
