import 'server-only'
import { v2 as cloudinary } from 'cloudinary'
import { isCloudinaryEnabled, isDbEnabled, isProduction } from '@/backend/config/env'
import { AppError } from '@/backend/http/api-response'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5MB
export const MAX_IMAGE_DIMENSION = 8000
export const MAX_IMAGE_PIXELS = 40_000_000

export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp'

function ensureConfigured() {
  if (!isCloudinaryEnabled()) return false
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  })
  return true
}

/**
 * Inspects binary magic bytes to ensure uploaded buffers are authentic JPEG, PNG, or WebP images.
 */
export function detectImageMimeFromBuffer(buf: Buffer): SupportedImageMime | null {
  if (buf.length < 12 || buf.length > MAX_IMAGE_BYTES) return null

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg'
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png'
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

function parsePngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return null
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null
  const chunk = buf.toString('ascii', 12, 16)
  if (chunk === 'VP8X' && buf.length >= 30) {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16))
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
    return { width, height }
  }
  if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    const width = buf.readUInt16LE(26) & 0x3fff
    const height = buf.readUInt16LE(28) & 0x3fff
    return { width, height }
  }
  if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21)
    const width = (bits & 0x3fff) + 1
    const height = ((bits >> 14) & 0x3fff) + 1
    return { width, height }
  }
  return null
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  let offset = 2
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = buf[offset + 1]
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2
      continue
    }
    const segLen = buf.readUInt16BE(offset + 2)
    if (segLen < 2 || offset + 2 + segLen > buf.length) break
    // SOF0..SOF3 (baseline / progressive / lossless) store dimensions at offset + 5..9
    if (marker >= 0xc0 && marker <= 0xc3 && segLen >= 7) {
      const height = buf.readUInt16BE(offset + 5)
      const width = buf.readUInt16BE(offset + 7)
      return { width, height }
    }
    offset += 2 + segLen
  }
  return null
}

export function extractImageDimensions(
  buf: Buffer,
  mime: SupportedImageMime,
): { width: number; height: number } | null {
  if (mime === 'image/png') return parsePngDimensions(buf)
  if (mime === 'image/webp') return parseWebpDimensions(buf)
  if (mime === 'image/jpeg') return parseJpegDimensions(buf)
  return null
}

export function assertSafeImageDimensions(buf: Buffer, mime: SupportedImageMime): void {
  const dims = extractImageDimensions(buf, mime)
  if (!dims) return
  if (
    dims.width <= 0 ||
    dims.height <= 0 ||
    dims.width > MAX_IMAGE_DIMENSION ||
    dims.height > MAX_IMAGE_DIMENSION ||
    dims.width * dims.height > MAX_IMAGE_PIXELS
  ) {
    throw new AppError(
      `Image dimensions exceed maximum safe bounds (${MAX_IMAGE_DIMENSION}px max).`,
      400,
      'IMAGE_DIMENSIONS_TOO_LARGE',
    )
  }
}

export function validateDataUrlImage(dataUrl: string): { mime: SupportedImageMime; buffer: Buffer } {
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim())
  if (!match) {
    throw new AppError('Only JPG, PNG, and WebP base64 images are allowed.', 400, 'INVALID_IMAGE_TYPE')
  }
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError('Image exceeds 5MB maximum size limit.', 413, 'IMAGE_TOO_LARGE')
  }
  const detected = detectImageMimeFromBuffer(buffer)
  if (!detected) {
    throw new AppError('Image content failed binary format verification.', 400, 'INVALID_IMAGE_BYTES')
  }
  assertSafeImageDimensions(buffer, detected)
  return { mime: detected, buffer }
}

export async function uploadValidatedBuffer(
  buffer: Buffer,
  folder = 'bloom-blossom',
): Promise<{ secureUrl: string; publicId: string; bytes?: number; format?: string }> {
  const mime = detectImageMimeFromBuffer(buffer)
  if (!mime) {
    throw new AppError(
      'Invalid or oversized image file (JPG, PNG, WebP up to 5MB only).',
      400,
      'INVALID_IMAGE_BYTES',
    )
  }
  assertSafeImageDimensions(buffer, mime)

  if (!ensureConfigured()) {
    throw new AppError('Cloudinary image storage is not configured.', 503, 'CLOUDINARY_NOT_CONFIGURED')
  }

  const dataUri = `data:${mime};base64,${buffer.toString('base64')}`
  const result = await cloudinary.uploader.upload(dataUri, {
    folder,
    resource_type: 'image',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [
      { width: 1400, height: 1400, crop: 'limit' },
      { quality: 'auto:good', fetch_format: 'webp' },
    ],
  })

  return {
    secureUrl: result.secure_url,
    publicId: result.public_id,
    ...(typeof result.bytes === 'number' ? { bytes: result.bytes } : {}),
    ...(result.format ? { format: String(result.format) } : {}),
  }
}

export type UploadedAssetMetadata = {
  secureUrl: string
  publicId: string
  format: string
  width: number
  height: number
  bytes: number
  reused: boolean
}

/**
 * Deterministically uploads a validated image buffer using a stable public_id
 * under the requested folder. Reuses existing Cloudinary assets with the same
 * full public_id without overwriting production media.
 */
export async function uploadDeterministicAsset(
  buffer: Buffer,
  folder: string,
  publicId: string,
): Promise<UploadedAssetMetadata> {
  const mime = detectImageMimeFromBuffer(buffer)
  if (!mime) {
    throw new AppError(
      'Invalid or oversized image file (JPG, PNG, WebP up to 5MB only).',
      400,
      'INVALID_IMAGE_BYTES',
    )
  }
  assertSafeImageDimensions(buffer, mime)

  if (!ensureConfigured()) {
    throw new AppError('Cloudinary image storage is not configured.', 503, 'CLOUDINARY_NOT_CONFIGURED')
  }

  const cleanFolder = folder.replace(/^\/+|\/+$/g, '')
  const cleanId = publicId.replace(/^\/+|\/+$/g, '')
  const fullPublicId = `${cleanFolder}/${cleanId}`

  try {
    const existing = await cloudinary.api.resource(fullPublicId, { resource_type: 'image' })
    if (existing?.secure_url) {
      return {
        secureUrl: existing.secure_url,
        publicId: existing.public_id,
        format: String(existing.format || ''),
        width: Number(existing.width || 0),
        height: Number(existing.height || 0),
        bytes: Number(existing.bytes || buffer.length),
        reused: true,
      }
    }
  } catch (err: unknown) {
    const httpCode = (err as { error?: { http_code?: number }; http_code?: number } | null)?.error?.http_code
      ?? (err as { http_code?: number } | null)?.http_code
    if (httpCode && httpCode !== 404) {
      throw err
    }
  }

  const dataUri = `data:${mime};base64,${buffer.toString('base64')}`
  const result = await cloudinary.uploader.upload(dataUri, {
    folder: cleanFolder,
    public_id: cleanId,
    overwrite: false,
    unique_filename: false,
    use_filename: false,
    resource_type: 'image',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
  })

  return {
    secureUrl: result.secure_url,
    publicId: result.public_id,
    format: String(result.format || ''),
    width: Number(result.width || 0),
    height: Number(result.height || 0),
    bytes: Number(result.bytes || buffer.length),
    reused: false,
  }
}

/**
 * Validates and uploads a base64 data URL to Cloudinary.
 * Fails closed when live DB/production is active without Cloudinary credentials
 * so raw multi-MB base64 blobs are never stored in MongoDB.
 */
export async function uploadImage(dataUrl: string, folder = 'bloom-blossom'): Promise<string> {
  const { mime, buffer } = validateDataUrlImage(dataUrl)

  if (!ensureConfigured()) {
    if (!isProduction() && !isDbEnabled()) {
      return dataUrl
    }
    throw new AppError(
      'Cloudinary credentials are required for image uploads when database is active.',
      503,
      'CLOUDINARY_NOT_CONFIGURED',
    )
  }

  const normalizedUri = `data:${mime};base64,${buffer.toString('base64')}`
  const result = await cloudinary.uploader.upload(normalizedUri, {
    folder,
    resource_type: 'image',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [
      { width: 1400, height: 1400, crop: 'limit' },
      { quality: 'auto:good', fetch_format: 'webp' },
    ],
  })
  return result.secure_url
}

export function isAllowedReviewCloudinaryUrl(url: string): boolean {
  const trimmed = url.trim()
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
      return false
    }
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()
    const pathLower = parsed.pathname.toLowerCase()
    if (!pathLower.includes('/image/upload/')) {
      return false
    }
    if (cloudName) {
      if (!parsed.pathname.startsWith(`/${cloudName}/image/upload/`)) {
        return false
      }
      if (!pathLower.includes('/bloom-blossom/reviews/')) {
        return false
      }
    } else if (
      pathLower.includes('/bloom-blossom/products/') ||
      pathLower.includes('/bloom-blossom/banners/') ||
      pathLower.includes('/bloom-blossom/categories/')
    ) {
      return false
    }
    return true
  } catch {
    return false
  }
}

export function extractCloudinaryPublicId(url: string, expectedCloudName?: string): string | null {
  try {
    const parsed = new URL(url.trim())
    if (parsed.hostname !== 'res.cloudinary.com') return null
    const marker = '/image/upload/'
    if (expectedCloudName) {
      if (!parsed.pathname.startsWith(`/${expectedCloudName}${marker}`)) {
        return null
      }
    }
    const idx = parsed.pathname.indexOf(marker)
    if (idx === -1) return null
    let rest = parsed.pathname.slice(idx + marker.length).replace(/^\/+/, '')
    if (!rest) return null
    const segments = rest.split('/').filter(Boolean)
    const versionIdx = segments.findIndex((seg) => /^v\d+$/.test(seg))
    const idSegments =
      versionIdx >= 0
        ? segments.slice(versionIdx + 1)
        : segments.filter((seg, i) => !(i === 0 && seg.includes(',')))
    if (idSegments.length === 0) return null
    rest = idSegments.join('/')
    const withoutExt = rest.replace(/\.[a-z0-9]+$/i, '')
    return withoutExt ? decodeURIComponent(withoutExt) : null
  } catch {
    return null
  }
}

export async function deleteCloudinaryAssets(publicIds: string[]): Promise<void> {
  const cleanIds = Array.from(new Set(publicIds.map((id) => id.trim()).filter(Boolean)))
  if (cleanIds.length === 0 || !ensureConfigured()) return
  await Promise.all(
    cleanIds.map((id) =>
      cloudinary.uploader.destroy(id, { resource_type: 'image' }).catch((err) => {
        console.warn(`[Cloudinary] failed to delete asset "${id}":`, err)
      }),
    ),
  )
}
