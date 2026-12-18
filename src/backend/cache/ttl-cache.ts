type CacheEntry = {
  value: unknown
  expiresAt: number
  tags: readonly string[]
}

const MAX_CACHE_ENTRIES = 500
const cacheStore = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<unknown>>()

/**
 * Lightweight in-process TTL & tag-based cache replacing Next.js `unstable_cache`.
 * Safe for standalone Node.js Render processes and CLI/test scripts.
 */
export async function cachedFetch<T>(
  key: string,
  ttlSeconds: number,
  tags: readonly string[],
  loader: () => Promise<T>,
): Promise<T> {
  if (ttlSeconds <= 0) {
    return loader()
  }

  const now = Date.now()
  const existing = cacheStore.get(key)
  if (existing && existing.expiresAt > now) {
    return existing.value as T
  }

  const pending = inFlight.get(key)
  if (pending) {
    return pending as Promise<T>
  }

  const promise = loader()
    .then((value) => {
      if (cacheStore.size >= MAX_CACHE_ENTRIES) {
        const pruneNow = Date.now()
        for (const [k, entry] of cacheStore) {
          if (entry.expiresAt <= pruneNow) cacheStore.delete(k)
        }
        if (cacheStore.size >= MAX_CACHE_ENTRIES) {
          const oldest = cacheStore.keys().next().value
          if (oldest) cacheStore.delete(oldest)
        }
      }
      cacheStore.set(key, {
        value,
        expiresAt: Date.now() + ttlSeconds * 1000,
        tags,
      })
      return value
    })
    .finally(() => {
      inFlight.delete(key)
    })

  inFlight.set(key, promise)
  return promise
}

export function invalidateCacheTags(tags: string | readonly string[]): void {
  const tagSet = new Set(Array.isArray(tags) ? tags : [tags])
  for (const [key, entry] of cacheStore.entries()) {
    if (entry.tags.some((t) => tagSet.has(t))) {
      cacheStore.delete(key)
    }
  }
}

export function clearAllCache(): void {
  cacheStore.clear()
}

let rebuildTimer: ReturnType<typeof setTimeout> | null = null
const pendingReasons = new Set<string>()
let lastHookTriggeredAt = 0

/**
 * Schedules a debounced static storefront rebuild on Cloudflare Pages when
 * `CLOUDFLARE_DEPLOY_HOOK_URL` is configured on Render.
 * Never throws or blocks admin mutations if unconfigured or offline.
 */
export function scheduleCloudflarePagesRebuild(reason: string): {
  scheduled: boolean
  configured: boolean
} {
  const hookUrl = process.env.CLOUDFLARE_DEPLOY_HOOK_URL?.trim()
  if (!hookUrl) {
    return { scheduled: false, configured: false }
  }

  pendingReasons.add(reason)
  const delayMs = 20_000 // Batch rapid consecutive catalog edits into one Pages build

  if (rebuildTimer) {
    clearTimeout(rebuildTimer)
  }

  rebuildTimer = setTimeout(() => {
    rebuildTimer = null
    const reasons = Array.from(pendingReasons).join(', ')
    pendingReasons.clear()
    void triggerCloudflareDeployHook(hookUrl, reasons)
  }, delayMs)

  // Ensure timer doesn't block graceful SIGTERM shutdown
  if (typeof rebuildTimer.unref === 'function') {
    rebuildTimer.unref()
  }

  return { scheduled: true, configured: true }
}

export async function triggerCloudflareDeployHook(
  hookUrlOverride?: string,
  reason = 'manual',
): Promise<{ triggered: boolean; status?: number; message: string }> {
  const hookUrl = hookUrlOverride?.trim() || process.env.CLOUDFLARE_DEPLOY_HOOK_URL?.trim()
  if (!hookUrl) {
    return {
      triggered: false,
      message: 'CLOUDFLARE_DEPLOY_HOOK_URL is not configured.',
    }
  }

  let parsed: URL
  try {
    parsed = new URL(hookUrl)
    if (parsed.protocol !== 'https:') {
      return { triggered: false, message: 'Deploy hook URL must use HTTPS.' }
    }
  } catch {
    return { triggered: false, message: 'Invalid CLOUDFLARE_DEPLOY_HOOK_URL.' }
  }

  // Guard against accidental tight bursts (< 15s between direct triggers)
  const now = Date.now()
  if (now - lastHookTriggeredAt < 15_000 && reason !== 'manual') {
    return { triggered: false, message: 'Debounced recent deploy hook call.' }
  }
  lastHookTriggeredAt = now

  try {
    const res = await fetch(parsed.toString(), {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
    })
    console.info(`[deploy-hook] triggered Cloudflare rebuild (${reason}) status=${res.status}`)
    return {
      triggered: res.ok,
      status: res.status,
      message: res.ok ? 'Cloudflare Pages rebuild triggered.' : `Deploy hook returned ${res.status}.`,
    }
  } catch (err) {
    console.warn('[deploy-hook] Cloudflare rebuild request failed:', (err as Error)?.message || 'unknown')
    return { triggered: false, message: 'Unable to reach Cloudflare deploy hook.' }
  }
}
