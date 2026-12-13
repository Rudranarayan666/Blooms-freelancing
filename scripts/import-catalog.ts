import dotenv from 'dotenv'
import fs from 'node:fs/promises'
import path from 'node:path'
import mongoose from 'mongoose'
import { isDbEnabled, isCloudinaryEnabled } from '../src/backend/config/env'
import { connectToDatabase } from '../src/backend/database/mongodb'
import { CategoryModel, ProductModel } from '../src/backend/database/models'
import { ensureDatabaseIndexes } from '../src/backend/database/indexes'
import {
  assertSafeImageDimensions,
  detectImageMimeFromBuffer,
  uploadDeterministicAsset,
  type UploadedAssetMetadata,
} from '../src/backend/media/cloudinary'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

type ManifestImageEntry = {
  id?: string
  order?: number
  isPrimary?: boolean
  originalFileName?: string
  originalSourceRel: string
  organizedOriginalRel: string
  optimizedRel: string
  alt: string
  sha256: string
  origFormat: string
  optFormat: string
  origDims: [number, number]
  optDims: [number, number]
  origBytes: number
  optBytes: number
  reductionPercent: number
  meetsUnder50Target: boolean
  psnrDb: number
  cloudinary?: {
    secureUrl: string
    publicId: string
    format: string
    width: number
    height: number
    bytes: number
  }
}

type ManifestProduct = {
  slug: string
  name: string
  primaryCategory: string
  categories: string[]
  price: number
  deliveryChargeNoteFromDocx?: string
  availability: 'in-stock' | 'made-to-order'
  shippingType: 'local-fresh' | 'pan-india'
  isHamperBase: boolean
  isHamperAddon: boolean
  inStock: boolean
  trackInventory: boolean
  stockQuantity: number
  bestSeller: boolean
  active: boolean
  ambiguity?: string | null
  description: string
  productDetails: string[]
  pleaseNote: string
  images: ManifestImageEntry[]
  sharedImageIds: string[]
}

type ManifestCategory = {
  slug: string
  name: string
  label: string
  blurb: string
  order: number
}

type CatalogManifest = {
  categories: ManifestCategory[]
  sharedAssets: ManifestImageEntry[]
  products: ManifestProduct[]
}

const ASSET_ROOT = path.resolve(process.cwd(), 'Website-20261213T085647Z-1-001')
const MANIFEST_PATH = path.join(ASSET_ROOT, 'catalog-manifest.json')
const SLUG_RE = /^[a-z0-9-]{1,120}$/

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function withRetries<T>(label: string, fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      if (attempt < maxAttempts) {
        const delayMs = 1000 * attempt
        console.warn(`[retry ${attempt}/${maxAttempts}] ${label} failed, retrying in ${delayMs}ms...`)
        await sleep(delayMs)
      }
    }
  }
  throw lastErr
}

async function verifyRemoteUrlReachable(url: string): Promise<void> {
  const res = await fetch(url, { method: 'HEAD' })
  if (!res.ok) {
    throw new Error(`Uploaded asset verification failed (${res.status}) for ${url}`)
  }
}

function buildPublicId(optimizedRel: string, sha256: string): { folder: string; publicId: string } {
  const normalized = optimizedRel.replace(/\\/g, '/')
  const withoutPrefix = normalized.replace(/^optimized\//, '')
  const parts = withoutPrefix.split('/')
  const filename = parts.pop() || 'image'
  const baseName = filename.replace(/\.[^.]+$/, '')
  const relDir = parts.join('/')
  return {
    folder: `bloom-blossom/products/${relDir}`,
    publicId: `${baseName}-${sha256.slice(0, 8)}`,
  }
}

async function validateLocalImage(optimizedRel: string): Promise<Buffer> {
  const fullPath = path.join(ASSET_ROOT, optimizedRel)
  const buf = await fs.readFile(fullPath)
  const mime = detectImageMimeFromBuffer(buf)
  if (!mime) {
    throw new Error(`Optimized image failed binary magic/size validation: ${optimizedRel}`)
  }
  assertSafeImageDimensions(buf, mime)
  return buf
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const isCommit = args.has('--commit')
  const isDryRun = !isCommit || args.has('--dry-run')
  const overwriteExisting = args.has('--overwrite-existing')

  const rawManifest = await fs.readFile(MANIFEST_PATH, 'utf-8')
  const manifest = JSON.parse(rawManifest) as CatalogManifest

  console.log(`\n=== Bloom Blossom Catalog Importer (${isDryRun ? 'DRY RUN' : 'COMMIT'}) ===`)
  console.log(`Manifest: ${manifest.categories.length} categories, ${manifest.products.length} products, ${manifest.sharedAssets.length} shared assets`)

  // Step 1: Validate every category, product, and optimized image file locally before touching remote services
  const seenSlugs = new Set<string>()
  const uniqueHashes = new Set<string>()
  const sharedMap = new Map(manifest.sharedAssets.map((s) => [s.id!, s]))

  for (const cat of manifest.categories) {
    if (!SLUG_RE.test(cat.slug)) throw new Error(`Invalid category slug: ${cat.slug}`)
  }

  for (const product of manifest.products) {
    if (!SLUG_RE.test(product.slug)) throw new Error(`Invalid product slug: ${product.slug}`)
    if (seenSlugs.has(product.slug)) throw new Error(`Duplicate product slug in manifest: ${product.slug}`)
    seenSlugs.add(product.slug)
    if (!product.name.trim() || !Number.isFinite(product.price) || product.price <= 0) {
      throw new Error(`Invalid name/price for ${product.slug}`)
    }
    if (product.images.length === 0) {
      throw new Error(`Product ${product.slug} has zero mapped images`)
    }
    for (const img of product.images) {
      await validateLocalImage(img.optimizedRel)
      uniqueHashes.add(img.sha256)
    }
    for (const sharedId of product.sharedImageIds) {
      const shared = sharedMap.get(sharedId)
      if (!shared) throw new Error(`Unknown shared image id "${sharedId}" referenced by ${product.slug}`)
      await validateLocalImage(shared.optimizedRel)
      uniqueHashes.add(shared.sha256)
    }
  }

  console.log(`Local validation passed: ${uniqueHashes.size} unique image hashes across all ${manifest.products.length} products.`)

  const drafts = manifest.products.filter((p) => !p.active)
  const outOfStock = manifest.products.filter((p) => !p.inStock)
  const localFresh = manifest.products.filter((p) => p.shippingType === 'local-fresh')

  console.log(`- Ready to publish (active: true): ${manifest.products.length - drafts.length}`)
  console.log(`- Flagged drafts (active: false): ${drafts.map((d) => `${d.slug} (${d.ambiguity})`).join('; ') || 'none'}`)
  console.log(`- Marked Out of Stock (inStock: false): ${outOfStock.map((o) => o.slug).join(', ') || 'none'}`)
  console.log(`- Local Mumbai/Thane Fresh (shippingType: local-fresh): ${localFresh.map((l) => l.slug).join(', ') || 'none'}`)

  if (isDryRun) {
    if (isDbEnabled()) {
      await connectToDatabase()
      const existingCats = await CategoryModel.countDocuments()
      const existingProds = await ProductModel.find({ slug: { $in: Array.from(seenSlugs) } })
        .select('slug name price active')
        .lean()
      console.log(`Live DB preview: existing categories=${existingCats}, colliding product slugs=${existingProds.length}`)
      if (existingProds.length > 0) {
        console.log('Colliding slugs:', existingProds.map((p) => p.slug))
      }
      await mongoose.disconnect()
      process.exit(0)
    } else {
      console.log('Dry run complete (MONGODB_URI not configured; skipped live collision query).')
      process.exit(0)
    }
  }

  if (!isDbEnabled()) {
    throw new Error('MONGODB_URI is required for --commit')
  }
  if (!isCloudinaryEnabled()) {
    throw new Error('Cloudinary credentials are required for --commit')
  }

  // Step 2: Upload deduplicated optimized assets to Cloudinary with retry & URL verification
  const uploadedByHash = new Map<string, UploadedAssetMetadata & { verifiedUrl: string }>()
  const failures: Array<{ target: string; error: string }> = []

  // Prime hash cache from existing manifest entries if previously uploaded
  for (const s of manifest.sharedAssets) {
    if (s.cloudinary?.secureUrl && s.cloudinary.publicId) {
      uploadedByHash.set(s.sha256, {
        secureUrl: s.cloudinary.secureUrl,
        publicId: s.cloudinary.publicId,
        format: s.cloudinary.format,
        width: s.cloudinary.width,
        height: s.cloudinary.height,
        bytes: s.cloudinary.bytes,
        reused: true,
        verifiedUrl: s.cloudinary.secureUrl,
      })
    }
  }
  for (const p of manifest.products) {
    for (const im of p.images) {
      if (im.cloudinary?.secureUrl && im.cloudinary.publicId && !uploadedByHash.has(im.sha256)) {
        uploadedByHash.set(im.sha256, {
          secureUrl: im.cloudinary.secureUrl,
          publicId: im.cloudinary.publicId,
          format: im.cloudinary.format,
          width: im.cloudinary.width,
          height: im.cloudinary.height,
          bytes: im.cloudinary.bytes,
          reused: true,
          verifiedUrl: im.cloudinary.secureUrl,
        })
      }
    }
  }

  let newUploads = 0
  let reusedCount = 0

  async function ensureUploaded(entry: ManifestImageEntry, label: string): Promise<UploadedAssetMetadata> {
    const cached = uploadedByHash.get(entry.sha256)
    if (cached) {
      entry.cloudinary = {
        secureUrl: cached.secureUrl,
        publicId: cached.publicId,
        format: cached.format,
        width: cached.width,
        height: cached.height,
        bytes: cached.bytes,
      }
      reusedCount += 1
      return cached
    }

    const buf = await validateLocalImage(entry.optimizedRel)
    const { folder, publicId } = buildPublicId(entry.optimizedRel, entry.sha256)
    const meta = await withRetries(label, async () => {
      const uploaded = await uploadDeterministicAsset(buf, folder, publicId)
      await verifyRemoteUrlReachable(uploaded.secureUrl)
      return uploaded
    })

    if (meta.reused) reusedCount += 1
    else newUploads += 1

    const stored = {
      secureUrl: meta.secureUrl,
      publicId: meta.publicId,
      format: meta.format,
      width: meta.width,
      height: meta.height,
      bytes: meta.bytes,
    }
    entry.cloudinary = stored
    uploadedByHash.set(entry.sha256, { ...meta, verifiedUrl: meta.secureUrl })
    return meta
  }

  for (const shared of manifest.sharedAssets) {
    try {
      await ensureUploaded(shared, `shared:${shared.id || shared.optimizedRel}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      failures.push({ target: shared.optimizedRel, error: message })
      console.error(`[cloudinary] Failed shared asset ${shared.optimizedRel}:`, message)
    }
  }

  // Batch upload product images in small concurrent chunks of 4
  const validProducts: ManifestProduct[] = []
  for (const product of manifest.products) {
    let productFailed = false
    for (const img of product.images) {
      try {
        await ensureUploaded(img, `${product.slug}#${img.order ?? 1}`)
      } catch (err) {
        productFailed = true
        const message = err instanceof Error ? err.message : String(err)
        failures.push({ target: `${product.slug}/${img.optimizedRel}`, error: message })
        console.error(`[cloudinary] Failed product image ${product.slug}:`, message)
      }
    }
    for (const sharedId of product.sharedImageIds) {
      const shared = sharedMap.get(sharedId)
      if (!shared?.cloudinary?.secureUrl) {
        productFailed = true
        failures.push({ target: `${product.slug}/shared:${sharedId}`, error: 'Shared asset missing Cloudinary URL' })
      }
    }
    if (!productFailed) {
      validProducts.push(product)
    }
  }

  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf-8')
  console.log(`Cloudinary sync: ${newUploads} new uploads, ${reusedCount} deduplicated/reused refs, ${failures.length} failures.`)

  if (failures.length > 0) {
    console.error('Aborting incomplete product writes for failed items:', failures)
  }

  // Step 3: Upsert categories & verified products into MongoDB idempotently
  await connectToDatabase()
  await ensureDatabaseIndexes()

  // Determine representative icon URL per category from its first verified product cover
  const firstImageByCategory = new Map<string, { url: string; publicId: string }>()
  for (const p of validProducts) {
    const cover = p.images[0]?.cloudinary
    if (cover?.secureUrl) {
      for (const cSlug of p.categories) {
        if (!firstImageByCategory.has(cSlug)) {
          firstImageByCategory.set(cSlug, { url: cover.secureUrl, publicId: cover.publicId })
        }
      }
    }
  }

  for (const cat of manifest.categories) {
    const rep = firstImageByCategory.get(cat.slug)
    await CategoryModel.updateOne(
      { slug: cat.slug },
      {
        $set: {
          slug: cat.slug,
          name: cat.name,
          label: cat.label,
          blurb: cat.blurb,
          order: cat.order,
          ...(rep ? { icon: rep.url, imagePublicId: rep.publicId } : {}),
        },
        $setOnInsert: {
          active: true,
        },
      },
      { upsert: true },
    )
  }

  let createdCount = 0
  let updatedCount = 0
  let skippedExistingCount = 0

  for (const product of validProducts) {
    const imageEntries = [
      ...product.images.map((im) => im.cloudinary!),
      ...product.sharedImageIds.map((id) => sharedMap.get(id)!.cloudinary!),
    ]
    const images = imageEntries.map((e) => e.secureUrl)
    const imagePublicIds = imageEntries.map((e) => e.publicId)

    const existing = await ProductModel.findOne({ slug: product.slug }).select('_id').lean()
    if (existing && !overwriteExisting) {
      skippedExistingCount += 1
      continue
    }

    const payload = {
      slug: product.slug,
      name: product.name,
      price: product.price,
      images,
      imagePublicIds,
      categories: product.categories,
      description: product.description,
      productDetails: product.productDetails,
      pleaseNote: product.pleaseNote,
      inStock: product.inStock,
      stockQuantity: product.stockQuantity,
      trackInventory: product.trackInventory,
      lowStockThreshold: 3,
      availability: product.availability,
      shippingType: product.shippingType,
      isHamperBase: product.isHamperBase,
      isHamperAddon: product.isHamperAddon,
      bestSeller: product.bestSeller,
      active: product.active,
      seoTitle: `${product.name} — Bloom Blossom`,
      seoDescription: product.description.slice(0, 155),
    }

    await ProductModel.updateOne(
      { slug: product.slug },
      { $set: payload },
      { upsert: true },
    )
    if (existing) updatedCount += 1
    else createdCount += 1
  }

  const [catCount, prodCount, activeProdCount] = await Promise.all([
    CategoryModel.countDocuments(),
    ProductModel.countDocuments(),
    ProductModel.countDocuments({ active: { $ne: false } }),
  ])

  console.log('\n=== Import Complete ===')
  console.log(JSON.stringify({
    createdProducts: createdCount,
    updatedProducts: updatedCount,
    skippedExistingProducts: skippedExistingCount,
    failedProducts: failures.length,
    totalCategoriesInDb: catCount,
    totalProductsInDb: prodCount,
    publishedProductsInDb: activeProdCount,
    draftProductsInDb: prodCount - activeProdCount,
  }, null, 2))

  await mongoose.disconnect()
  if (failures.length > 0) process.exit(1)
  process.exit(0)
}

main().catch((err) => {
  console.error('Import failed:', err)
  process.exit(1)
})
