import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ChevronRight } from "lucide-react"
import { policies, getPolicy } from "@/config/policies"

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
  if (!policy) return { title: "Policy" }
  return {
    title: policy.title,
    description: `${policy.title} for Bloom Blossom handmade bouquets and gifts.`,
  }
}

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const policy = getPolicy(slug)
  if (!policy) notFound()

  return (
    <div className="bg-background">
      <div className="mx-auto max-w-3xl px-4 py-14 md:py-20">
        <nav className="flex items-center gap-1 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link href="/" className="transition-colors hover:text-primary">
            Home
          </Link>
          <ChevronRight className="h-4 w-4" aria-hidden />
          <span className="text-foreground">{policy.title}</span>
        </nav>

        <header className="mt-6 border-b border-border pb-8">
          <h1 className="text-balance font-serif text-4xl text-foreground md:text-5xl">{policy.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: {policy.lastUpdated}</p>
        </header>

        <article className="mt-10 flex flex-col gap-10">
          {policy.sections.map((section, i) => (
            <section key={i}>
              {section.heading ? (
                <h2 className="font-serif text-xl text-foreground md:text-2xl">{section.heading}</h2>
              ) : null}
              <div className="mt-3 flex flex-col gap-4">
                {section.body.map((p, j) => (
                  <p key={j} className="leading-relaxed text-muted-foreground">
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </article>

        <div className="mt-14 rounded-2xl border border-border bg-secondary/40 p-6 text-center">
          <p className="text-pretty leading-relaxed text-muted-foreground">
            Have a question about this policy? We&apos;re always happy to help.
          </p>
          <Link
            href="/contact"
            className="mt-4 inline-flex items-center justify-center rounded-full bg-primary px-6 py-3 font-medium text-primary-foreground transition-transform hover:scale-[1.02]"
          >
            Contact us
          </Link>
        </div>

        <div className="mt-12 border-t border-border pt-8">
          <h3 className="font-serif text-lg text-foreground">More policies</h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {policies
              .filter((p) => p.slug !== policy.slug)
              .map((p) => (
                <Link
                  key={p.slug}
                  href={`/policies/${p.slug}`}
                  className="rounded-full border border-border bg-card px-4 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  {p.title}
                </Link>
              ))}
          </div>
        </div>
      </div>
    </div>
  )
}
