import type { MetadataRoute } from 'next'
import { getCategories, getProducts } from '@/backend/catalog/catalog-service'
import { policies } from '@/shared/config/policies'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    process.env.CF_PAGES_URL ||
    'https://bloomblossom.in'
  ).replace(/\/+$/, '')

  const [products, categories] = await Promise.all([getProducts(), getCategories()])

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1.0 },
    { url: `${base}/shop`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/gift-finder`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/build-hamper`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/about`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/contact`, changeFrequency: 'monthly', priority: 0.6 },
  ]

  const categoryRoutes: MetadataRoute.Sitemap = categories.map((c) => ({
    url: `${base}/shop/${c.slug}`,
    changeFrequency: 'weekly',
    priority: 0.8,
  }))

  const productRoutes: MetadataRoute.Sitemap = products.map((p) => ({
    url: `${base}/product/${p.slug}`,
    changeFrequency: 'weekly',
    priority: 0.75,
  }))

  const policyRoutes: MetadataRoute.Sitemap = policies.map((p) => ({
    url: `${base}/policies/${p.slug}`,
    changeFrequency: 'yearly',
    priority: 0.4,
  }))

  return [...staticRoutes, ...categoryRoutes, ...productRoutes, ...policyRoutes]
}
