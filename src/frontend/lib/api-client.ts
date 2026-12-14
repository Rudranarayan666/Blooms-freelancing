/**
 * Client-side API helper supporting both same-origin Next.js monolith deployments
 * and split Cloudflare Pages -> Render API deployments via `NEXT_PUBLIC_API_BASE_URL`.
 */
export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || ''
  return raw ? raw.replace(/\/+$/, '') : ''
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const base = getApiBaseUrl()
  return base ? `${base}${normalizedPath}` : normalizedPath
}

export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const base = getApiBaseUrl()
  return fetch(apiUrl(path), {
    ...init,
    credentials: init?.credentials ?? (base ? 'include' : 'same-origin'),
  })
}
