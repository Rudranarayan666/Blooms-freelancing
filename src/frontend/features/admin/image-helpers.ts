'use client'

import { toast } from 'sonner'

const MAX_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export async function readValidatedImageFiles(files: FileList | null): Promise<string[]> {
  if (!files?.length) return []
  const validFiles: File[] = []

  for (const file of Array.from(files)) {
    if (file.size > MAX_BYTES) {
      toast.error(`Image ${file.name} is too large. Please upload files under 5MB.`)
      continue
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error(`Invalid file type for ${file.name}. Only JPG, PNG, and WebP are allowed.`)
      continue
    }
    validFiles.push(file)
  }

  if (!validFiles.length) return []
  return Promise.all(validFiles.map(fileToDataUrl))
}
