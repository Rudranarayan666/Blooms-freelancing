'use client'

import { toast } from 'sonner'

const MAX_RAW_INPUT_BYTES = 15 * 1024 * 1024 // Allow up to 15MB camera originals before client WebP compression
const MAX_COMPRESSED_BYTES = 4.8 * 1024 * 1024 // Server ceiling < 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_DIMENSION = 1400

export type CompressedImageResult = {
  dataUrl: string
  fileName: string
  originalBytes: number
  compressedBytes: number
  width: number
  height: number
  savingsPercent: number
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function formatBytesCompact(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',')
  if (commaIdx === -1) return 0
  const base64 = dataUrl.slice(commaIdx + 1)
  return Math.floor((base64.length * 3) / 4)
}

function loadBrowserImage(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve({ img, objectUrl })
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl)
      reject(err)
    }
    img.src = objectUrl
  })
}

/**
 * Compresses product/category photos in the browser to balanced WebP
 * (resizing max side <= 1400px without upscaling) targeting < 50% size reduction
 * while preserving product colour and clarity.
 */
export async function compressImageFile(file: File): Promise<CompressedImageResult> {
  const fallbackUrl = await fileToDataUrl(file)
  if (typeof document === 'undefined') {
    const fallbackBytes = estimateDataUrlBytes(fallbackUrl) || file.size
    return {
      dataUrl: fallbackUrl,
      fileName: file.name,
      originalBytes: file.size,
      compressedBytes: fallbackBytes,
      width: 0,
      height: 0,
      savingsPercent: 0,
    }
  }

  let loaded: { img: HTMLImageElement; objectUrl: string } | null = null
  try {
    loaded = await loadBrowserImage(file)
    const srcW = loaded.img.naturalWidth || loaded.img.width
    const srcH = loaded.img.naturalHeight || loaded.img.height
    if (!srcW || !srcH) {
      return {
        dataUrl: fallbackUrl,
        fileName: file.name,
        originalBytes: file.size,
        compressedBytes: estimateDataUrlBytes(fallbackUrl) || file.size,
        width: 0,
        height: 0,
        savingsPercent: 0,
      }
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH))
    const targetW = Math.max(1, Math.round(srcW * scale))
    const targetH = Math.max(1, Math.round(srcH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return {
        dataUrl: fallbackUrl,
        fileName: file.name,
        originalBytes: file.size,
        compressedBytes: estimateDataUrlBytes(fallbackUrl) || file.size,
        width: srcW,
        height: srcH,
        savingsPercent: 0,
      }
    }

    ctx.drawImage(loaded.img, 0, 0, targetW, targetH)

    let bestDataUrl = canvas.toDataURL('image/webp', 0.82)
    if (!bestDataUrl.startsWith('data:image/webp')) {
      bestDataUrl = canvas.toDataURL('image/jpeg', 0.82)
    }
    let compressedBytes = estimateDataUrlBytes(bestDataUrl)

    // If still large (> 450 KB or >= 55% of original large photo), step quality gently
    if (
      (compressedBytes > 450 * 1024 || compressedBytes > file.size * 0.55) &&
      bestDataUrl.startsWith('data:image/webp')
    ) {
      const q74 = canvas.toDataURL('image/webp', 0.74)
      const q74Bytes = estimateDataUrlBytes(q74)
      if (q74Bytes > 0 && q74Bytes < compressedBytes) {
        bestDataUrl = q74
        compressedBytes = q74Bytes
      }
    }

    const fallbackBytes = estimateDataUrlBytes(fallbackUrl) || file.size
    if (compressedBytes === 0 || (scale === 1 && compressedBytes >= fallbackBytes && fallbackBytes <= MAX_COMPRESSED_BYTES)) {
      return {
        dataUrl: fallbackUrl,
        fileName: file.name,
        originalBytes: file.size,
        compressedBytes: fallbackBytes,
        width: srcW,
        height: srcH,
        savingsPercent: 0,
      }
    }

    const savingsPercent =
      file.size > 0 ? Math.max(0, Math.round(((file.size - compressedBytes) / file.size) * 100)) : 0

    return {
      dataUrl: bestDataUrl,
      fileName: file.name,
      originalBytes: file.size,
      compressedBytes,
      width: targetW,
      height: targetH,
      savingsPercent,
    }
  } finally {
    if (loaded) URL.revokeObjectURL(loaded.objectUrl)
  }
}

export async function readCompressedImageFiles(
  files: FileList | null,
): Promise<CompressedImageResult[]> {
  if (!files?.length) return []
  const validFiles: File[] = []

  for (const file of Array.from(files)) {
    if (file.size > MAX_RAW_INPUT_BYTES) {
      toast.error(`Image ${file.name} exceeds 15MB raw upload limit.`)
      continue
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error(`Invalid file type for ${file.name}. Only JPG, PNG, and WebP are allowed.`)
      continue
    }
    validFiles.push(file)
  }

  if (!validFiles.length) return []
  const processed = await Promise.all(validFiles.map(compressImageFile))
  const accepted: CompressedImageResult[] = []
  for (const item of processed) {
    if (item.compressedBytes > MAX_COMPRESSED_BYTES) {
      toast.error(`${item.fileName} remains over 5MB after optimization. Please choose a smaller image.`)
      continue
    }
    accepted.push(item)
  }
  return accepted
}

export async function readValidatedImageFiles(files: FileList | null): Promise<string[]> {
  const results = await readCompressedImageFiles(files)
  return results.map((r) => r.dataUrl)
}
