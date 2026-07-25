export type Policy = {
  slug: string
  title: string
  lastUpdated: string
  /** Array of paragraphs / bullet blocks. */
  sections: { heading?: string; body: string[] }[]
}

const LAST_UPDATED = 'January 2026'

export const policies: Policy[] = [
  {
    slug: 'terms-and-conditions',
    title: 'Terms & Conditions',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        body: [
          'Welcome to Bloom Blossom. By browsing this website and placing an order with us (including via WhatsApp), you agree to the terms set out below. Please read them carefully.',
        ],
      },
      {
        heading: 'Products & Handmade Nature',
        body: [
          'Every Bloom Blossom bouquet, hamper, and gift is handmade to order. Because our arrangements use natural and handcrafted materials, slight variations in colour, size, and finish are normal and are part of the handmade charm — the final product may differ subtly from the photographs shown.',
          'Where a specific flower or material is unavailable, we may substitute it with one of equal or higher value that best matches the design and colour theme.',
        ],
      },
      {
        heading: 'Orders & Pricing',
        body: [
          'All prices are listed in Indian Rupees (₹) and are inclusive of the item shown. Delivery charges, if any, are confirmed at the time of order over WhatsApp. We reserve the right to update prices at any time without prior notice.',
          'An order is confirmed only once payment (or the agreed advance) has been received and acknowledged by our team.',
        ],
      },
      {
        heading: 'Use of the Website',
        body: [
          'You agree not to misuse this website, its content, or its images. All product photography, text, and branding remain the property of Bloom Blossom and may not be reproduced without permission.',
        ],
      },
    ],
  },
  {
    slug: 'shipping-and-delivery',
    title: 'Shipping & Delivery Policy',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        heading: 'Delivery Areas',
        body: [
          'Fresh flower bouquets are currently delivered within Mumbai and nearby areas to ensure they arrive fresh. Hampers, chocolate bouquets, artificial arrangements, and gift boxes can be shipped across India.',
        ],
      },
      {
        heading: 'Delivery Timelines',
        body: [
          'Most local orders are prepared and delivered within 24–48 hours. For same-day delivery, please message us on WhatsApp early in the day so we can confirm availability.',
          'Pan-India shipments for hampers and non-perishable gifts typically take 3–7 working days depending on the destination.',
        ],
      },
      {
        heading: 'Delivery Details',
        body: [
          'Please share a complete address, landmark, and a reachable phone number when placing your order. Bloom Blossom is not responsible for delays or failed deliveries caused by incorrect or incomplete address details.',
        ],
      },
    ],
  },
  {
    slug: 'cancellation-and-refund',
    title: 'Cancellation & Refund Policy',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        heading: 'Cancellations',
        body: [
          'As our products are handmade to order, cancellations are accepted only before we begin preparing your order. Once preparation has started, the order cannot be cancelled.',
          'To request a cancellation, message us on WhatsApp as early as possible with your order details.',
        ],
      },
      {
        heading: 'Refunds',
        body: [
          'Approved cancellations made before preparation begins are eligible for a refund of the amount paid, processed to the original payment method within 5–7 working days.',
          'Fresh flower orders that have already been prepared or dispatched are not eligible for a refund due to their perishable nature.',
        ],
      },
    ],
  },
  {
    slug: 'return-and-replacement',
    title: 'Return & Replacement Policy',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        body: [
          'Your happiness matters to us. If your order arrives damaged or is not what you ordered, we will do our best to make it right.',
        ],
      },
      {
        heading: 'Eligibility',
        body: [
          'To be eligible for a replacement, please share clear photographs of the product within 4 hours of delivery via WhatsApp. This helps us verify the issue quickly.',
          'Because bouquets are perishable and handmade, we do not accept returns, but we will arrange a replacement or a suitable resolution for genuine quality issues.',
        ],
      },
      {
        heading: 'Not Covered',
        body: [
          'Minor natural variations in flowers, colour, and arrangement are part of handmade products and are not considered defects.',
        ],
      },
    ],
  },
  {
    slug: 'failed-delivery',
    title: 'Failed Delivery Policy',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        body: [
          'A delivery is considered failed when our delivery partner is unable to complete it for reasons outside our control.',
        ],
      },
      {
        heading: 'Common Reasons',
        body: [
          'Incorrect or incomplete address, the recipient being unavailable, an unreachable contact number, or refusal to accept the order.',
        ],
      },
      {
        heading: 'What Happens Next',
        body: [
          'In case of a failed delivery caused by the above reasons, re-delivery may involve an additional charge, and Bloom Blossom is not liable for a refund. We will always contact you on WhatsApp to arrange the best possible solution.',
        ],
      },
    ],
  },
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        body: [
          'Bloom Blossom respects your privacy. This policy explains what information we collect and how we use it.',
        ],
      },
      {
        heading: 'Information We Collect',
        body: [
          'When you place an order or contact us, we collect details such as your name, phone number, delivery address, and any message you send. We use this only to process and deliver your order and to communicate with you about it.',
        ],
      },
      {
        heading: 'How We Use It',
        body: [
          'We never sell or rent your personal information. Your details are used solely for order fulfilment, customer support, and — only if you opt in — occasional updates about new collections and offers.',
        ],
      },
      {
        heading: 'Contact',
        body: [
          'For any privacy-related questions, message us on WhatsApp or email bloomblossom.customercare@gmail.com.',
        ],
      },
    ],
  },
]

const bySlug = new Map(policies.map((p) => [p.slug, p]))
export const getPolicy = (slug: string) => bySlug.get(slug)
