import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { CategoryModel, ProductModel, SiteContentModel, OrderModel } from '@/server/database/models'
import { isDbEnabled, isShiprocketEnabled } from '@/config/env'
import { isAuthenticated } from '@/server/auth/admin-auth'
import { uploadImage } from '@/server/integrations/cloudinary'
import {
  createShiprocketOrder,
  trackShiprocketShipment,
} from '@/server/integrations/shiprocket'
import { getOrderByNumber } from '@/server/services/order-service'
import { deleteReviewById, moderateReviewStatus } from '@/server/services/review-service'
import { seedDatabase } from '@/server/seed/seed-service'
import {
  isSafeImageSource,
  orderFulfillmentSchema,
  orderStatusSchema,
  reviewModerationSchema,
} from '@/server/validation/schemas'
import { defaultSiteContent } from '@/server/seed/catalog-data'

export type ActionResult = { ok: boolean; message: string; slug?: string }

async function requireAdminAndDb(): Promise<ActionResult | null> {
  if (!(await isAuthenticated())) {
    return { ok: false, message: 'Unauthorized.' }
  }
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

export async function upsertProductFromForm(formData: FormData): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked

  try {
    await connectToDatabase()
    const originalSlug = String(formData.get('originalSlug') || '')
    const name = String(formData.get('name') || '').trim()
    const price = Number(formData.get('price') || 0)
    const description = String(formData.get('description') || '').trim()
    const pleaseNote = String(formData.get('pleaseNote') || '').trim()
    const availability = String(formData.get('availability') || 'in-stock')
    const bestSeller = formData.get('bestSeller') === 'on' || formData.get('bestSeller') === 'true'
    const categories = String(formData.get('categories') || '')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
    const productDetails = String(formData.get('productDetails') || '')
      .split('\n')
      .map((d) => d.trim())
      .filter(Boolean)

    const originalPriceRaw = String(formData.get('originalPrice') || '').trim()
    const originalPrice = originalPriceRaw ? Number(originalPriceRaw) : undefined
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()
    const inStock = formData.get('inStock') === 'true'
    const active = formData.get('active') !== 'false'
    const stockQuantity = Number(formData.get('stockQuantity') || 0)

    if (!name || !Number.isFinite(price) || price <= 0) {
      return { ok: false, message: 'Valid product name and price are required.' }
    }
    if (originalPrice !== undefined && (!Number.isFinite(originalPrice) || originalPrice < 0)) {
      return { ok: false, message: 'Original price must be a positive number.' }
    }
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      return { ok: false, message: 'Stock quantity cannot be negative.' }
    }

    const rawImages = String(formData.get('images') || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)

    for (const img of rawImages) {
      if (!isSafeImageSource(img)) {
        return { ok: false, message: 'Invalid image format or file exceeds 5MB (JPG, PNG, WebP only).' }
      }
    }

    const images = await Promise.all(
      rawImages.map((img) => (img.startsWith('data:') ? uploadImage(img, 'bloom-blossom/products') : img)),
    )

    const customSlug = String(formData.get('customSlug') || '').trim()
    const slug = originalSlug || slugify(customSlug || name)
    if (!slug) {
      return { ok: false, message: 'Product name must include letters or numbers to create a URL slug.' }
    }

    const updateDoc: Record<string, unknown> = {
      $set: {
        slug,
        name,
        price,
        ...(originalPrice && originalPrice > 0 ? { originalPrice } : {}),
        description,
        productDetails,
        pleaseNote,
        availability,
        inStock,
        stockQuantity,
        bestSeller,
        categories,
        seoTitle,
        seoDescription,
        ...(images.length ? { images } : {}),
        active,
      },
    }
    if (!originalPrice || originalPrice <= 0) {
      updateDoc.$unset = { originalPrice: '' }
    }

    await ProductModel.updateOne({ slug }, updateDoc, { upsert: true })

    return { ok: true, message: originalSlug ? 'Product updated.' : 'Product added.', slug }
  } catch (error) {
    console.error('[admin] saveProduct error:', error)
    return { ok: false, message: 'Something went wrong saving the product.' }
  }
}

export async function quickUpdateProductBySlug(
  slug: string,
  patch: { inStock?: boolean; bestSeller?: boolean; active?: boolean },
): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    const setFields: Record<string, boolean> = {}
    if (typeof patch.inStock === 'boolean') setFields.inStock = patch.inStock
    if (typeof patch.bestSeller === 'boolean') setFields.bestSeller = patch.bestSeller
    if (typeof patch.active === 'boolean') setFields.active = patch.active
    if (!Object.keys(setFields).length) {
      return { ok: false, message: 'No product fields provided.' }
    }
    const res = await ProductModel.updateOne({ slug }, { $set: setFields })
    if (!res.matchedCount) {
      return { ok: false, message: 'Product not found in database. Run Seed Catalog if previewing.' }
    }
    return { ok: true, message: 'Product updated.', slug }
  } catch (error) {
    console.error('[admin] quickUpdateProduct error:', error)
    return { ok: false, message: 'Could not update product status.' }
  }
}

export async function removeProductBySlug(slug: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    await ProductModel.deleteOne({ slug })
    return { ok: true, message: 'Product deleted.' }
  } catch (error) {
    console.error('[admin] deleteProduct error:', error)
    return { ok: false, message: 'Could not delete the product.' }
  }
}

export async function cloneProductBySlug(slug: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    const src = await ProductModel.findOne({ slug }).lean()
    if (!src) {
      return { ok: false, message: 'Product not found in database. Seed catalog first.' }
    }
    const baseSlug = `${slug}-copy`
    const suffix = Date.now().toString(36).slice(-4)
    const nextSlug = `${baseSlug}-${suffix}`
    await ProductModel.create({
      slug: nextSlug,
      name: `${src.name} (Copy)`,
      price: src.price,
      originalPrice: src.originalPrice,
      images: src.images ?? [],
      categories: src.categories ?? [],
      description: src.description ?? '',
      productDetails: src.productDetails ?? [],
      pleaseNote: src.pleaseNote ?? '',
      availability: src.availability ?? 'in-stock',
      inStock: src.inStock ?? true,
      stockQuantity: src.stockQuantity ?? 0,
      bestSeller: false,
      active: false, // Keep clone hidden as draft until admin publishes
      seoTitle: src.seoTitle ?? '',
      seoDescription: src.seoDescription ?? '',
    })
    return { ok: true, message: `Duplicated as draft "${src.name} (Copy)".`, slug: nextSlug }
  } catch (error) {
    console.error('[admin] cloneProduct error:', error)
    return { ok: false, message: 'Could not duplicate product.' }
  }
}

export async function upsertCategoryFromForm(formData: FormData): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    const originalSlug = String(formData.get('originalSlug') || '')
    const name = String(formData.get('name') || '').trim()
    const rawLabel = String(formData.get('label') || '').trim()
    const rawIcon = String(formData.get('icon') || '').trim()
    const blurb = String(formData.get('blurb') || '').trim()
    const order = Number(formData.get('order') || 0)
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()

    if (!name) return { ok: false, message: 'Category name is required.' }
    if (!Number.isFinite(order)) return { ok: false, message: 'Display order must be a valid number.' }

    const slug = originalSlug || slugify(name)
    if (!slug) {
      return { ok: false, message: 'Category name must include letters or numbers to create a URL slug.' }
    }
    const label = rawLabel || name

    if (rawIcon && !isSafeImageSource(rawIcon)) {
      return { ok: false, message: 'Invalid icon image or file exceeds 5MB (JPG, PNG, WebP only).' }
    }

    const icon = rawIcon.startsWith('data:') ? await uploadImage(rawIcon, 'bloom-blossom/categories') : rawIcon

    await CategoryModel.updateOne(
      { slug },
      { $set: { slug, name, icon, label, blurb, order, seoTitle, seoDescription } },
      { upsert: true },
    )
    return { ok: true, message: originalSlug ? 'Category updated.' : 'Category added.' }
  } catch (error) {
    console.error('[admin] saveCategory error:', error)
    return { ok: false, message: 'Something went wrong saving the category.' }
  }
}

export async function removeCategoryBySlug(slug: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    await CategoryModel.deleteOne({ slug })
    return { ok: true, message: 'Category deleted.' }
  } catch (error) {
    console.error('[admin] deleteCategory error:', error)
    return { ok: false, message: 'Could not delete the category.' }
  }
}

export async function reorderCategoriesInOrder(orderedSlugs: string[]): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    await Promise.all(
      orderedSlugs.map((slug, idx) =>
        CategoryModel.updateOne({ slug }, { $set: { order: idx } }),
      ),
    )
    return { ok: true, message: 'Category display order updated.' }
  } catch (error) {
    console.error('[admin] reorderCategories error:', error)
    return { ok: false, message: 'Could not reorder categories.' }
  }
}

export async function upsertSiteContentFromForm(formData: FormData): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    const rawBanners = String(formData.get('banners') || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)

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

    const contactPhone = String(formData.get('contactPhone') || prev.contactPhone || defaultSiteContent.contactPhone).trim().slice(0, 30)
    const contactEmail = String(formData.get('contactEmail') || prev.contactEmail || defaultSiteContent.contactEmail).trim().slice(0, 120)
    const contactAddress = String(formData.get('contactAddress') || prev.contactAddress || defaultSiteContent.contactAddress).trim().slice(0, 400)
    if (!contactPhone || !contactEmail || !contactAddress) {
      return { ok: false, message: 'Phone, email, and studio address are required.' }
    }

    const rawHeroImg = String(formData.get('heroImage') || '').trim()
    if (rawHeroImg && !isSafeImageSource(rawHeroImg)) {
      return { ok: false, message: 'Hero image is invalid or exceeds 5MB (JPG, PNG, WebP only).' }
    }
    const heroImage = rawHeroImg
      ? rawHeroImg.startsWith('data:')
        ? await uploadImage(rawHeroImg, 'bloom-blossom/banners')
        : rawHeroImg
      : String(prev.heroImage || defaultSiteContent.heroImage || '/products/studio.png')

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

    const value = {
      ...defaultSiteContent,
      ...prev,
      heroHeadline: String(formData.get('heroHeadline') || '').trim().slice(0, 160),
      heroSubtext: String(formData.get('heroSubtext') || '').trim().slice(0, 400),
      heroImage,
      featuredSectionTitle: String(formData.get('featuredSectionTitle') || defaultSiteContent.featuredSectionTitle).trim().slice(0, 100),
      promiseTitle: String(formData.get('promiseTitle') || defaultSiteContent.promiseTitle).trim().slice(0, 120),
      promiseBody: String(formData.get('promiseBody') || defaultSiteContent.promiseBody).trim().slice(0, 1000),
      promiseFooter: String(formData.get('promiseFooter') || defaultSiteContent.promiseFooter).trim().slice(0, 160),
      showCollections: formData.get('showCollections') !== 'false',
      showGiftDiscovery: formData.get('showGiftDiscovery') !== 'false',
      aboutTitle: String(formData.get('aboutTitle') || '').trim().slice(0, 160),
      aboutBody: String(formData.get('aboutBody') || '').trim().slice(0, 3000),
      announcement: String(formData.get('announcement') || '').trim().slice(0, 180),
      announcementEnabled: formData.get('announcementEnabled') === 'true',
      ...(announcementHighlights.length ? { announcementHighlights } : {}),
      ...(trustPillars.length ? { trustPillars } : {}),
      ...(aboutHighlights.length ? { aboutHighlights } : {}),
      policyOverrides,
      banners,
      contactPhone,
      contactEmail,
      contactAddress,
    }

    await SiteContentModel.findOneAndUpdate({ key: 'site' }, { value }, { upsert: true })
    return { ok: true, message: 'Changes saved successfully.' }
  } catch (error) {
    console.error('[admin] saveSiteContent error:', error)
    return { ok: false, message: 'Something went wrong saving your content.' }
  }
}

function normalizeOptionalHttpsUrl(raw: unknown): string {
  const val = String(raw || '').trim().slice(0, 500)
  if (!val) return ''
  return val.startsWith('https://') ? val : ''
}

function normalizeGoogleMapsEmbedUrl(raw: unknown): string {
  const val = String(raw || '').trim().slice(0, 500)
  if (!val) return ''
  try {
    const parsed = new URL(val)
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.google.com' ||
        parsed.hostname === 'maps.google.com' ||
        parsed.hostname === 'google.com')
    ) {
      return parsed.toString()
    }
  } catch {
    // ignore invalid URL
  }
  return ''
}

export async function upsertSettingsFromForm(formData: FormData): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    const contactPhone = String(formData.get('contactPhone') || '').trim()
    const contactEmail = String(formData.get('contactEmail') || '').trim()
    const contactAddress = String(formData.get('contactAddress') || '').trim()
    const deliveryFee = Number(formData.get('deliveryFee') || 0)
    const freeDeliveryAbove = Number(formData.get('freeDeliveryAbove') || 0)
    const showFloatingWhatsApp = formData.get('showFloatingWhatsApp') === 'true'
    const instagramUrl = normalizeOptionalHttpsUrl(formData.get('instagramUrl'))
    const youtubeUrl = normalizeOptionalHttpsUrl(formData.get('youtubeUrl'))
    const mapsUrl = normalizeOptionalHttpsUrl(formData.get('mapsUrl'))
    const rawMapEmbed = String(formData.get('mapEmbedUrl') || '').trim()
    const mapEmbedUrl = normalizeGoogleMapsEmbedUrl(rawMapEmbed)
    if (rawMapEmbed && !mapEmbedUrl) {
      return { ok: false, message: 'Map embed URL must be an https://google.com/maps link.' }
    }

    if (!contactPhone || !contactEmail || !contactAddress) {
      return { ok: false, message: 'Phone, email, and store address are required.' }
    }
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0 || !Number.isFinite(freeDeliveryAbove) || freeDeliveryAbove < 0) {
      return { ok: false, message: 'Delivery fee values cannot be negative.' }
    }

    const existing = await SiteContentModel.findOne({ key: 'site' }).select('value').lean<{ value?: Record<string, unknown> }>()
    const value = {
      ...defaultSiteContent,
      ...(existing?.value ?? {}),
      contactPhone,
      contactEmail,
      contactAddress,
      deliveryFee,
      freeDeliveryAbove,
      showFloatingWhatsApp,
      ...(instagramUrl ? { instagramUrl } : {}),
      ...(youtubeUrl ? { youtubeUrl } : {}),
      ...(mapsUrl ? { mapsUrl } : {}),
      ...(mapEmbedUrl ? { mapEmbedUrl } : {}),
    }

    await SiteContentModel.findOneAndUpdate({ key: 'site' }, { value }, { upsert: true })
    return { ok: true, message: 'Store settings saved.' }
  } catch (error) {
    console.error('[admin] saveSettings error:', error)
    return { ok: false, message: 'Failed to save store settings.' }
  }
}

export async function setOrderFulfillment(
  orderNumber: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  const parsed = orderFulfillmentSchema.safeParse(payload)
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || 'Invalid fulfillment details.' }
  }
  try {
    await connectToDatabase()
    await OrderModel.updateOne(
      { orderNumber },
      {
        $set: {
          ...(parsed.data.paymentStatus ? { paymentStatus: parsed.data.paymentStatus } : {}),
          courierName: parsed.data.courierName,
          awbCode: parsed.data.awbCode,
          trackingUrl: parsed.data.trackingUrl,
          substitutionNote: parsed.data.substitutionNote,
        },
      },
    )
    return { ok: true, message: 'Order payment & fulfillment updated.' }
  } catch (error) {
    console.error('[admin] setOrderFulfillment error:', error)
    return { ok: false, message: 'Could not update fulfillment details.' }
  }
}

export async function setOrderStatus(
  orderNumber: string,
  status: string,
): Promise<ActionResult & { stockRestored?: boolean }> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  const parsedStatus = orderStatusSchema.safeParse(status)
  if (!parsedStatus.success) {
    return { ok: false, message: 'Invalid order status.' }
  }
  try {
    await connectToDatabase()
    const existing = await OrderModel.findOne({ orderNumber }).lean()
    if (!existing) {
      return { ok: false, message: 'Order not found.' }
    }
    await OrderModel.updateOne({ orderNumber }, { $set: { status: parsedStatus.data } })

    let stockRestored = false
    if (existing.status !== 'cancelled' && parsedStatus.data === 'cancelled') {
      for (const item of existing.items ?? []) {
        if (!item?.slug || !item?.quantity) continue
        const prod = await ProductModel.findOne({ slug: item.slug }).select('stockQuantity availability')
        if (prod && prod.availability === 'in-stock') {
          await ProductModel.updateOne(
            { _id: prod._id },
            { $inc: { stockQuantity: Number(item.quantity) }, $set: { inStock: true } },
          )
          stockRestored = true
        }
      }
    }

    return {
      ok: true,
      message: stockRestored ? 'Order cancelled and stock restored.' : 'Order status updated.',
      stockRestored,
    }
  } catch (error) {
    console.error('[admin] updateOrderStatus error:', error)
    return { ok: false, message: 'Could not update the order.' }
  }
}

export async function setOrderPaid(orderNumber: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    const order = await OrderModel.findOne({ orderNumber }).select('status').lean()
    if (!order) return { ok: false, message: 'Order not found.' }
    const nextStatus = order.status === 'pending' ? 'confirmed' : order.status
    await OrderModel.updateOne(
      { orderNumber },
      { $set: { paymentStatus: 'paid', status: nextStatus } },
    )
    return { ok: true, message: `Order #${orderNumber} marked paid.` }
  } catch (error) {
    console.error('[admin] setOrderPaid error:', error)
    return { ok: false, message: 'Could not mark order as paid.' }
  }
}

export async function removeOrderByNumber(orderNumber: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    await connectToDatabase()
    await OrderModel.deleteOne({ orderNumber })
    return { ok: true, message: `Order #${orderNumber} deleted.` }
  } catch (error) {
    console.error('[admin] deleteOrder error:', error)
    return { ok: false, message: 'Could not delete order.' }
  }
}

export async function seedCatalogAction(): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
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

export async function pushOrderToShiprocketService(orderNumber: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  if (!isShiprocketEnabled()) {
    return {
      ok: false,
      message: 'Configure SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in Render to sync shipments.',
    }
  }
  try {
    const order = await getOrderByNumber(orderNumber)
    if (!order) return { ok: false, message: 'Order not found.' }
    if (order.shiprocketOrderId) {
      return {
        ok: true,
        message: `Already pushed to Shiprocket (Order ID: ${order.shiprocketOrderId}).`,
      }
    }
    const res = await createShiprocketOrder(order)
    if (!res.ok) return { ok: false, message: res.message }

    await connectToDatabase()
    await OrderModel.updateOne(
      { orderNumber },
      {
        $set: {
          shiprocketOrderId: res.shiprocketOrderId,
          ...(res.shiprocketShipmentId ? { shiprocketShipmentId: res.shiprocketShipmentId } : {}),
          ...(res.awbCode ? { awbCode: res.awbCode } : {}),
          ...(res.courierName ? { courierName: res.courierName } : {}),
          ...(res.trackingStatus ? { trackingStatus: res.trackingStatus } : {}),
          lastTrackedAt: new Date(),
        },
      },
    )
    return {
      ok: true,
      message: `Created Shiprocket order #${res.shiprocketOrderId}. Assign courier/AWB inside Shiprocket when dispatching manually.`,
    }
  } catch (error) {
    console.error('[admin] pushOrderToShiprocketService error:', error)
    return { ok: false, message: 'Could not push order to Shiprocket.' }
  }
}

export async function syncOrderShiprocketTrackingService(
  orderNumber: string,
): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  if (!isShiprocketEnabled()) {
    return {
      ok: false,
      message: 'Configure SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in Render to sync tracking.',
    }
  }
  try {
    const order = await getOrderByNumber(orderNumber)
    if (!order) return { ok: false, message: 'Order not found.' }
    const track = await trackShiprocketShipment({
      awbCode: order.awbCode,
      shipmentId: order.shiprocketShipmentId,
    })
    if (!track.ok) return { ok: false, message: track.message }

    await connectToDatabase()
    await OrderModel.updateOne(
      { orderNumber },
      {
        $set: {
          ...(track.awbCode ? { awbCode: track.awbCode } : {}),
          ...(track.courierName ? { courierName: track.courierName } : {}),
          ...(track.trackingUrl ? { trackingUrl: track.trackingUrl } : {}),
          trackingStatus: track.currentStatus,
          lastTrackedAt: new Date(),
        },
      },
    )
    return { ok: true, message: `Synced Shiprocket status: ${track.currentStatus}` }
  } catch (error) {
    console.error('[admin] syncOrderShiprocketTrackingService error:', error)
    return { ok: false, message: 'Failed to sync Shiprocket tracking.' }
  }
}

export async function setReviewModerationStatus(
  reviewId: string,
  status: string,
): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  const parsed = reviewModerationSchema.safeParse(status)
  if (!parsed.success) return { ok: false, message: 'Invalid review status.' }
  try {
    const updated = await moderateReviewStatus(reviewId, parsed.data)
    if (!updated) return { ok: false, message: 'Review not found.' }
    return { ok: true, message: `Review marked ${parsed.data}.` }
  } catch (error) {
    console.error('[admin] setReviewModerationStatus error:', error)
    return { ok: false, message: 'Could not update review status.' }
  }
}

export async function removeReviewService(reviewId: string): Promise<ActionResult> {
  const blocked = await requireAdminAndDb()
  if (blocked) return blocked
  try {
    const removed = await deleteReviewById(reviewId)
    if (!removed) return { ok: false, message: 'Review not found.' }
    return { ok: true, message: 'Review deleted.' }
  } catch (error) {
    console.error('[admin] removeReviewService error:', error)
    return { ok: false, message: 'Could not delete review.' }
  }
}
