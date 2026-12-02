'use server'

import { revalidatePath } from 'next/cache'
import { isAuthenticated } from '@/lib/admin-auth'
import { connectToDatabase } from '@/lib/mongodb'
import { CategoryModel, ProductModel, SiteContentModel, OrderModel } from '@/lib/models'
import { isDbEnabled } from '@/lib/config'
import { uploadImage } from '@/lib/cloudinary'
import { seedDatabase } from '@/lib/seed'
import { isSafeImageSource, orderStatusSchema } from '@/lib/validation'

type ActionResult = { ok: boolean; message: string }

async function ensureAdmin() {
  if (!(await isAuthenticated())) {
    throw new Error('Not authorized')
  }
}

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

function revalidateStore() {
  revalidatePath('/')
  revalidatePath('/shop')
  revalidatePath('/admin/dashboard', 'layout')
}

/* ----------------------------- Products ----------------------------- */

export async function saveProduct(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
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

    // Images arrive as data URLs / existing URLs, newline-separated.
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

    revalidateStore()
    revalidatePath(`/product/${slug}`)
    return { ok: true, message: originalSlug ? 'Product updated.' : 'Product added.' }
  } catch (error) {
    console.error('[v0] saveProduct error:', error)
    return { ok: false, message: 'Something went wrong saving the product.' }
  }
}

export async function deleteProduct(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    await ProductModel.deleteOne({ slug })
    revalidateStore()
    revalidatePath(`/product/${slug}`)
    return { ok: true, message: 'Product deleted.' }
  } catch (error) {
    console.error('[v0] deleteProduct error:', error)
    return { ok: false, message: 'Could not delete the product.' }
  }
}

/* ---------------------------- Categories ---------------------------- */

export async function saveCategory(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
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
    const label = name // Label matches name; emojis are added in the seed data
    
    if (rawIcon && !isSafeImageSource(rawIcon)) {
      return { ok: false, message: 'Invalid icon image or file exceeds 5MB (JPG, PNG, WebP only).' }
    }
    
    const icon = rawIcon.startsWith('data:') ? await uploadImage(rawIcon, 'bloom-blossom/categories') : rawIcon

    await CategoryModel.updateOne(
      { slug },
      { $set: { slug, name, icon, label, blurb, seoTitle, seoDescription } },
      { upsert: true },
    )
    revalidateStore()
    return { ok: true, message: originalSlug ? 'Category updated.' : 'Category added.' }
  } catch (error) {
    console.error('[v0] saveCategory error:', error)
    return { ok: false, message: 'Something went wrong saving the category.' }
  }
}

export async function deleteCategory(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    await CategoryModel.deleteOne({ slug })
    revalidateStore()
    return { ok: true, message: 'Category deleted.' }
  } catch (error) {
    console.error('[v0] deleteCategory error:', error)
    return { ok: false, message: 'Could not delete the category.' }
  }
}

/* --------------------------- Site content --------------------------- */

export async function saveSiteContent(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    await connectToDatabase()
    const rawBanners = String(formData.get('banners') || '').split('\n').map(s => s.trim()).filter(Boolean)
    for (const img of rawBanners) {
      if (!isSafeImageSource(img)) {
        return { ok: false, message: 'One or more banner images are invalid or exceed 5MB (JPG, PNG, WebP only).' }
      }
    }
    const banners = await Promise.all(
      rawBanners.map(img => img.startsWith('data:') ? uploadImage(img, 'bloom-blossom/banners') : img)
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

    await SiteContentModel.findOneAndUpdate(
      { key: 'site' },
      { value },
      { upsert: true }
    )
    revalidatePath('/')
    revalidatePath('/about')
    revalidatePath('/shop')
    return { ok: true, message: 'Changes saved successfully.' }
  } catch (error) {
    console.error('[v0] saveSiteContent error:', error)
    return { ok: false, message: 'Something went wrong saving your content.' }
  }
}

/* ------------------------------ Orders ------------------------------ */

export async function updateOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  await ensureAdmin()
  const disabled = requireDb()
  if (disabled) return disabled
  const parsedStatus = orderStatusSchema.safeParse(status)
  if (!parsedStatus.success) {
    return { ok: false, message: 'Invalid order status.' }
  }
  try {
    await connectToDatabase()
    await OrderModel.updateOne({ orderNumber }, { $set: { status: parsedStatus.data } })
    revalidatePath('/admin/dashboard/orders')
    return { ok: true, message: 'Order status updated.' }
  } catch (error) {
    console.error('[v0] updateOrderStatus error:', error)
    return { ok: false, message: 'Could not update the order.' }
  }
}
/* ------------------------------- Seed ------------------------------- */

export async function runSeed(): Promise<ActionResult> {
  await ensureAdmin()
  const disabled = requireDb()
  if (disabled) return disabled
  try {
    const result = await seedDatabase()
    revalidateStore()
    return {
      ok: true,
      message: `Seeded ${result.products} products and ${result.categories} categories.`,
    }
  } catch (error) {
    console.error('[v0] runSeed error:', error)
    return { ok: false, message: 'Seeding failed. Check your MongoDB connection.' }
  }
}
