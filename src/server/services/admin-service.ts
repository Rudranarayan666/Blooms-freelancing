import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { CategoryModel, ProductModel, SiteContentModel, OrderModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import { uploadImage } from '@/server/integrations/cloudinary'
import { seedDatabase } from '@/server/seed/seed-service'
import {
  isSafeImageSource,
  orderFulfillmentSchema,
  orderStatusSchema,
} from '@/server/validation/schemas'
import { defaultSiteContent } from '@/server/seed/catalog-data'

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

export async function upsertProductFromForm(formData: FormData): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled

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

    const originalPriceRaw = formData.get('originalPrice')
    const originalPrice = originalPriceRaw ? Number(originalPriceRaw) : undefined
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()
    const inStock = formData.get('inStock') === 'true'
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

    const slug = originalSlug || slugify(name)
    if (!slug) {
      return { ok: false, message: 'Product name must include letters or numbers to create a URL slug.' }
    }

    await ProductModel.updateOne(
      { slug },
      {
        $set: {
          slug,
          name,
          price,
          originalPrice,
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
          active: true,
        },
      },
      { upsert: true },
    )

    return { ok: true, message: originalSlug ? 'Product updated.' : 'Product added.', slug }
  } catch (error) {
    console.error('[admin] saveProduct error:', error)
    return { ok: false, message: 'Something went wrong saving the product.' }
  }
}

export async function removeProductBySlug(slug: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    await ProductModel.deleteOne({ slug })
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
    const blurb = String(formData.get('blurb') || '').trim()
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()

    if (!name) return { ok: false, message: 'Category name is required.' }

    const slug = originalSlug || slugify(name)
    if (!slug) {
      return { ok: false, message: 'Category name must include letters or numbers to create a URL slug.' }
    }
    const label = name

    if (rawIcon && !isSafeImageSource(rawIcon)) {
      return { ok: false, message: 'Invalid icon image or file exceeds 5MB (JPG, PNG, WebP only).' }
    }

    const icon = rawIcon.startsWith('data:') ? await uploadImage(rawIcon, 'bloom-blossom/categories') : rawIcon

    await CategoryModel.updateOne(
      { slug },
      { $set: { slug, name, icon, label, blurb, seoTitle, seoDescription } },
      { upsert: true },
    )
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
    await CategoryModel.deleteOne({ slug })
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

    for (const img of rawBanners) {
      if (!isSafeImageSource(img)) {
        return { ok: false, message: 'One or more banner images are invalid or exceed 5MB (JPG, PNG, WebP only).' }
      }
    }

    const banners = await Promise.all(
      rawBanners.map((img) => (img.startsWith('data:') ? uploadImage(img, 'bloom-blossom/banners') : img)),
    )

    const existing = await SiteContentModel.findOne({ key: 'site' }).select('value').lean<{ value?: Record<string, unknown> }>()
    const contactPhone = String(formData.get('contactPhone') || '').trim().slice(0, 30)
    const contactEmail = String(formData.get('contactEmail') || '').trim().slice(0, 120)
    const contactAddress = String(formData.get('contactAddress') || '').trim().slice(0, 400)
    if (!contactPhone || !contactEmail || !contactAddress) {
      return { ok: false, message: 'Phone, email, and studio address are required.' }
    }

    const value = {
      ...defaultSiteContent,
      ...(existing?.value ?? {}),
      heroHeadline: String(formData.get('heroHeadline') || '').trim().slice(0, 160),
      heroSubtext: String(formData.get('heroSubtext') || '').trim().slice(0, 400),
      aboutTitle: String(formData.get('aboutTitle') || '').trim().slice(0, 160),
      aboutBody: String(formData.get('aboutBody') || '').trim().slice(0, 3000),
      announcement: String(formData.get('announcement') || '').trim().slice(0, 180),
      announcementEnabled: formData.get('announcementEnabled') === 'true',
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

export async function upsertSettingsFromForm(formData: FormData): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const contactPhone = String(formData.get('contactPhone') || '').trim()
    const contactEmail = String(formData.get('contactEmail') || '').trim()
    const contactAddress = String(formData.get('contactAddress') || '').trim()
    const deliveryFee = Number(formData.get('deliveryFee') || 0)
    const freeDeliveryAbove = Number(formData.get('freeDeliveryAbove') || 0)
    const showFloatingWhatsApp = formData.get('showFloatingWhatsApp') === 'true'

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
  const disabled = requireDb()
  if (disabled) return disabled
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

export async function setOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  const disabled = requireDb()
  if (disabled) return disabled
  const parsedStatus = orderStatusSchema.safeParse(status)
  if (!parsedStatus.success) {
    return { ok: false, message: 'Invalid order status.' }
  }
  try {
    await connectToDatabase()
    await OrderModel.updateOne({ orderNumber }, { $set: { status: parsedStatus.data } })
    return { ok: true, message: 'Order status updated.' }
  } catch (error) {
    console.error('[admin] updateOrderStatus error:', error)
    return { ok: false, message: 'Could not update the order.' }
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
