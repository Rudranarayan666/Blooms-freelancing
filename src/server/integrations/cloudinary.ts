import 'server-only'
import { v2 as cloudinary } from 'cloudinary'
import { isCloudinaryEnabled } from '@/config/env'

if (isCloudinaryEnabled()) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  })
}

/**
 * Uploads a base64 data URL (or remote URL) to Cloudinary and returns the
 * secure URL. Falls back to returning the original string if Cloudinary is not
 * configured, so the admin panel keeps working in preview.
 */
export async function uploadImage(dataUrl: string, folder = 'bloom-blossom'): Promise<string> {
  if (!isCloudinaryEnabled()) return dataUrl
  console.log(`[Cloudinary] Uploading image to folder "${folder}"...`)
  const result = await cloudinary.uploader.upload(dataUrl, {
    folder,
    resource_type: 'image',
    transformation: [{ width: 1200, height: 1200, crop: 'limit' }, { quality: 'auto', fetch_format: 'auto' }],
  })
  console.log(`[Cloudinary] Upload complete! URL: ${result.secure_url}`)
  return result.secure_url
}
