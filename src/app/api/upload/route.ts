import { cookies } from 'next/headers'
import { z } from 'zod'
import { ADMIN_COOKIE_NAME, verifyAdminToken } from '@/backend/auth/admin-token'
import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import {
  MAX_IMAGE_BYTES,
  uploadValidatedBuffer,
  validateDataUrlImage,
} from '@/backend/media/cloudinary'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'

export const dynamic = 'force-dynamic'

const purposeSchema = z.enum(['product', 'category', 'banner', 'review'])

const FOLDER_BY_PURPOSE = {
  product: 'bloom-blossom/products',
  category: 'bloom-blossom/categories',
  banner: 'bloom-blossom/banners',
  review: 'bloom-blossom/reviews',
} as const

async function authorizeUploadPurpose(
  purpose: z.infer<typeof purposeSchema>,
  ip: string,
): Promise<ReturnType<typeof apiError> | null> {
  if (purpose === 'review') {
    const customer = await getCustomerSession()
    if (!customer) {
      return apiError('Sign in required to upload review photos.', 401, 'UNAUTHORIZED')
    }
    const rl = await distributedRateLimit(`upload_review_${customer.uid}_${ip}`, 10, 5 * 60 * 1000)
    if (!rl.allowed) {
      return apiError('Upload rate limit exceeded. Please wait.', 429, 'RATE_LIMITED')
    }
    return null
  }

  const store = await cookies()
  if (!verifyAdminToken(store.get(ADMIN_COOKIE_NAME)?.value)) {
    return apiError('Admin authorization required.', 401, 'UNAUTHORIZED')
  }
  const rl = await distributedRateLimit(`upload_admin_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Upload rate limit exceeded. Please wait.', 429, 'RATE_LIMITED')
  }
  return null
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  // Reject unauthenticated uploads or oversized Content-Length before buffering multipart/formData.
  const declaredLength = Number(req.headers.get('content-length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > 8 * 1024 * 1024) {
    return apiError('Image payload must be under 5MB.', 413, 'IMAGE_TOO_LARGE')
  }
  let adminTokenValue: string | undefined
  try {
    const cookieStore = await cookies()
    adminTokenValue = cookieStore.get(ADMIN_COOKIE_NAME)?.value
  } catch {
    adminTokenValue = undefined
  }
  const customerSession = await getCustomerSession().catch(() => null)
  const isAdminSession = Boolean(verifyAdminToken(adminTokenValue))
  if (!customerSession && !isAdminSession) {
    return apiError('Authentication required to upload images.', 401, 'UNAUTHORIZED')
  }

  const contentType = req.headers.get('content-type') || ''
  const ip = getClientIp(req.headers)

  try {
    let buffer: Buffer
    let purpose: z.infer<typeof purposeSchema>

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData()
      const parsedPurpose = purposeSchema.safeParse(String(formData.get('purpose') || 'product'))
      if (!parsedPurpose.success) {
        return apiError('Invalid upload purpose.', 400, 'INVALID_PURPOSE')
      }
      purpose = parsedPurpose.data
      const authErr = await authorizeUploadPurpose(purpose, ip)
      if (authErr) return authErr

      const file = formData.get('file')
      if (!(file instanceof File)) {
        return apiError('Missing image file.', 400, 'MISSING_FILE')
      }
      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        return apiError('Image file must be under 5MB.', 413, 'IMAGE_TOO_LARGE')
      }
      buffer = Buffer.from(await file.arrayBuffer())
    } else {
      const bodyResult = await readBoundedJson<{ purpose?: string; dataUrl?: string }>(
        req,
        8 * 1024 * 1024,
      )
      if (!bodyResult.ok) {
        return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
      }
      const parsedPurpose = purposeSchema.safeParse(String(bodyResult.data.purpose || 'product'))
      if (!parsedPurpose.success) {
        return apiError('Invalid upload purpose.', 400, 'INVALID_PURPOSE')
      }
      purpose = parsedPurpose.data
      const authErr = await authorizeUploadPurpose(purpose, ip)
      if (authErr) return authErr

      if (!bodyResult.data.dataUrl) {
        return apiError('Missing dataUrl image payload.', 400, 'MISSING_FILE')
      }
      buffer = validateDataUrlImage(bodyResult.data.dataUrl).buffer
    }

    const uploaded = await uploadValidatedBuffer(buffer, FOLDER_BY_PURPOSE[purpose])
    return apiSuccess({ url: uploaded.secureUrl, publicId: uploaded.publicId })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/upload] POST error:', error)
    return apiError('Failed to upload image', 500, 'UPLOAD_ERROR')
  }
}
