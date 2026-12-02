import { Star } from 'lucide-react'
import { Reveal } from '@/components/shared/reveal'

const testimonials = [
  {
    quote:
      "Ordered a surprise bouquet for my mom's birthday — the detailing was beautiful and it arrived exactly on time.",
    name: 'Sana',
    location: 'Thane',
  },
  {
    quote:
      "Best chocolate bouquet I've ever gifted. My sister loved every bit of it.",
    name: 'Rehan',
    location: 'Mumbra',
  },
  {
    quote:
      'So easy to order on WhatsApp, and the flowers looked even better in person than in the photos.',
    name: 'Priya',
    location: 'Kalyan',
  },
]

export function Testimonials() {
  return (
    <div className="grid gap-6 md:grid-cols-3 md:gap-8">
      {testimonials.map((t, i) => (
        <Reveal key={t.name} delay={i * 0.08}>
          <figure className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="flex gap-0.5" aria-label="5 out of 5 stars">
              {Array.from({ length: 5 }).map((_, s) => (
                <Star key={s} className="h-4 w-4 fill-gold text-gold" strokeWidth={1.5} />
              ))}
            </div>
            <blockquote className="flex-1 text-base leading-relaxed text-foreground/85">
              &ldquo;{t.quote}&rdquo;
            </blockquote>
            <figcaption className="text-sm font-medium text-brand">
              — {t.name}, {t.location}
            </figcaption>
          </figure>
        </Reveal>
      ))}
    </div>
  )
}
