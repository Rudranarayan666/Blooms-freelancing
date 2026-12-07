import 'server-only'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CategoryModel, ProductModel, SiteContentModel } from '@/backend/database/models'
import { isDbEnabled } from '@/backend/config/env'
import { uploadImage } from '@/backend/media/cloudinary'
import { seedDatabase } from '@/backend/database/seed/seed-service'
import { isSafeImageSource, orderStatusSchema } from '@/backend/validation/schemas'
import { updateOrderStatusChecked } from '@/backend/orders/order-service'
import { logAdminAction } from '@/backend/admin/audit-service'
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
    const originalPriceStr = originalPriceRaw === null ? '' : String(originalPriceRaw).trim()
    const originalPrice = originalPriceStr ? Number(originalPriceStr) : undefined
    const seoTitle = String(formData.get('seoTitle') || '').trim()
    const seoDescription = String(formData.get('seoDescription') || '').trim()
    const inStock = formData.get('inStock') === 'true'
    const stockQuantity = Number(formData.get('stockQuantity') || 0)
    const trackInventory = formData.get('trackInventory') === 'true'
    const lowStockThreshold = Number(formData.get('lowStockThreshold') || 3)
    const shippingTypeRaw = String(formData.get('shippingType') || 'pan-india')
    const shippingType = shippingTypeRaw === 'local-fresh' ? 'local-fresh' : 'pan-india'
    const sku = String(formData.get('sku') || '').trim()
    const weightGrams = Number(formData.get('weightGrams') || 500)
    const isHamperBase = formData.get('isHamperBase') === 'true'
    const isHamperAddon = formData.get('isHamperAddon') === 'true'

    if (!name || !Number.isFinite(price) || price <= 0) {
      return { ok: false, message: 'Valid product name and price are required.' }
    }
    if (originalPrice !== undefined && (!Number.isFinite(originalPrice) || originalPrice < 0)) {
      return { ok: false, message: 'Original price must be a positive number.' }
    }
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      return { ok: false, message: 'Stock quantity cannot be negative.' }
    }
    if (!Number.isFinite(lowStockThreshold) || lowStockThreshold < 0) {
      return { ok: false, message: 'Low stock threshold cannot be negative.' }
    }
    if (!Number.isFinite(weightGrams) || weightGrams < 1) {
      return { ok: false, message: 'Weight must be at least 1 gram.' }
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

    const setFields: Record<string, unknown> = {
      slug,
      name,
      price,
      description,
      productDetails,
      pleaseNote,
      availability,
      inStock,
      stockQuantity,
      trackInventory,
      lowStockThreshold,
      shippingType,
      weightGrams,
      isHamperBase,
      isHamperAddon,
      bestSeller,
      categories,
      seoTitle,
      seoDescription,
      ...(images.length ? { images } : {}),
      active: true,
    }
    if (originalPrice !== undefined) setFields.originalPrice = originalPrice
    if (sku) setFields.sku = sku

    const unsetFields: Record<string, 1> = {}
    if (originalPrice === undefined) unsetFields.originalPrice = 1
    if (!sku) unsetFields.sku = 1

    await ProductModel.updateOne(
      { slug },
      {
        $set: setFields,
        ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
      },
      { upsert: true },
    )

    await logAdminAction({
      action: originalSlug ? 'product.update' : 'product.create',
      entityType: 'product',
      entityId: slug,
      summary: `${originalSlug ? 'Updated' : 'Created'} product "${name}" (₹${price})`,
    })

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
    await Promise.all([
      CategoryModel.deleteOne({ slug }),
      ProductModel.updateMany({ categories: slug }, { $pull: { categories: slug } }),
    ])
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

    for (const img of rawBanners) {
      if (!isSafeImageSource(img)) {
        return { ok: false, message: 'One or more banner images are invalid or exceed 5MB (JPG, PNG, WebP only).' }
      }
    }

    const banners = await Promise.all(
      rawBanners.map((img) => (img.startsWith('data:') ? uploadImage(img, 'bloom-blossom/banners') : img)),
    )

    const value = {
      heroHeadline: String(formData.get('heroHeadline') || ''),
      heroSubtext: String(formData.get('heroSubtext') || ''),
      aboutTitle: String(formData.get('aboutTitle') || ''),
      aboutBody: String(formData.get('aboutBody') || ''),
      announcement: String(formData.get('announcement') || ''),
      announcementEnabled: formData.get('announcementEnabled') === 'true',
      banners,
      contactPhone: String(formData.get('contactPhone') || ''),
      contactEmail: String(formData.get('contactEmail') || ''),
      contactAddress: String(formData.get('contactAddress') || ''),
    }

    await SiteContentModel.findOneAndUpdate({ key: 'site' }, { value }, { upsert: true })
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
    const msg = error instanceof Error ? error.message : 'Could not update the order.'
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
