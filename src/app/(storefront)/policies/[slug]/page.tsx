import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { policies, getPolicy } from '@/shared/config/policies'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { getSiteContent } from '@/backend/catalog/catalog-service'

export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  return policies.map((p) => ({ slug: p.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const policy = getPolicy(slug)
  if (!policy) return { title: 'Policy — Bloom Blossom' }
  return {
    title: `${policy.title} — Bloom Blossom`,
    description: `${policy.title} for Bloom Blossom handmade bouquets and gifts.`,
  }
}

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const [{ slug }, content] = await Promise.all([params, getSiteContent()])
  const policy = getPolicy(slug)
  if (!policy) notFound()

  const override = content.policyOverrides?.find((p) => p.slug === slug && p.body.trim())
  const displayTitle = override?.title?.trim() || policy.title
  const overrideParagraphs = override
    ? override.body
        .split(/\n{2,}/)
        .map((s) => s.trim())
        .filter(Boolean)
    : null

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="bg-white">
        <div className="mx-auto max-w-3xl px-4 py-10 md:py-16">
          <nav
            className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm"
            aria-label="Breadcrumb"
          >
            <Link href="/" className="hover:text-foreground">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span className="text-foreground">{displayTitle}</span>
          </nav>

          <header className="mt-5 border-b border-border pb-6">
            <h1 className="text-2xl font-normal tracking-tight text-foreground sm:text-4xl">
              {displayTitle}
            </h1>
            <p className="mt-2 text-xs text-muted-foreground">
              Last updated: {policy.lastUpdated}
            </p>
          </header>

          <article className="mt-8 flex flex-col gap-8">
            {overrideParagraphs ? (
              <div className="flex flex-col gap-4">
                {overrideParagraphs.map((p, idx) => (
                  <p key={idx} className="whitespace-pre-line text-sm leading-relaxed text-foreground/80 sm:text-[15px]">
                    {p}
                  </p>
                ))}
              </div>
            ) : (
              policy.sections.map((section, i) => (
                <section key={i}>
                  {section.heading ? (
                    <h2 className="text-lg font-semibold text-foreground sm:text-xl">
                      {section.heading}
                    </h2>
                  ) : null}
                  <div className="mt-2.5 flex flex-col gap-3">
                    {section.body.map((p, j) => (
                      <p key={j} className="text-sm leading-relaxed text-foreground/80 sm:text-[15px]">
                        {p}
                      </p>
                    ))}
                  </div>
                </section>
              ))
            )}
          </article>

          <div className="mt-12 bg-blush-soft p-6 text-center">
            <p className="text-sm leading-relaxed text-foreground/85 text-pretty">
              Have a question about this policy? Message our Thane boutique team anytime.
            </p>
            <Link
              href="/contact"
              className="mt-4 inline-flex items-center justify-center rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
            >
              Contact us
            </Link>
          </div>

          <div className="mt-10 border-t border-border pt-7">
            <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
              More policies
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {policies
                .filter((p) => p.slug !== policy.slug)
                .map((p) => (
                  <Link
                    key={p.slug}
                    href={`/policies/${p.slug}`}
                    className="rounded-full border border-border bg-white px-4 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                  >
                    {p.title}
                  </Link>
                ))}
            </div>
          </div>
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
