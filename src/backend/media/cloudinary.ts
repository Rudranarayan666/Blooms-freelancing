import 'server-only'
import { v2 as cloudinary } from 'cloudinary'
import { isCloudinaryEnabled, isDbEnabled, isProduction } from '@/backend/config/env'
import { AppError } from '@/backend/http/api-response'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5MB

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
  return { mime: detected, buffer }
}

export async function uploadValidatedBuffer(
  buffer: Buffer,
  folder = 'bloom-blossom',
): Promise<{ secureUrl: string; publicId: string }> {
  const mime = detectImageMimeFromBuffer(buffer)
  if (!mime) {
    throw new AppError(
      'Invalid or oversized image file (JPG, PNG, WebP up to 5MB only).',
      400,
      'INVALID_IMAGE_BYTES',
    )
  }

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
      { quality: 'auto', fetch_format: 'auto' },
    ],
  })

  return {
    secureUrl: result.secure_url,
    publicId: result.public_id,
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
      { quality: 'auto', fetch_format: 'auto' },
    ],
  })
  return result.secure_url
}

export function extractCloudinaryPublicId(url: string): string | null {
  try {
    const parsed = new URL(url.trim())
    if (parsed.hostname !== 'res.cloudinary.com') return null
    const marker = '/image/upload/'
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
