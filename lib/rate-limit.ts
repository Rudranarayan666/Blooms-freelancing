const rateLimits = new Map<string, { count: number; expires: number }>()

export function rateLimit(identifier: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const record = rateLimits.get(identifier)

  if (!record || record.expires < now) {
    rateLimits.set(identifier, { count: 1, expires: now + windowMs })
    return true
  }

  if (record.count >= limit) {
    return false
  }

  record.count += 1
  return true
}

export function getRemainingTime(identifier: string): number {
  const record = rateLimits.get(identifier)
  if (!record || record.expires < Date.now()) return 0
  return Math.ceil((record.expires - Date.now()) / 1000)
}
