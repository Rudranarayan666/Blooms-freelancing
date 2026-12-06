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
          'Bloom Blossom respects your privacy. This policy explains what information we collect, how we process it with our hosting and payment partners, and how you can delete your personal data.',
        ],
      },
      {
        heading: 'Information We Collect',
        body: [
          'When you sign in via OTP, place a prepaid order, or contact us, we collect details such as your name, verified mobile phone number, delivery address, pincode, and gift notes.',
        ],
      },
      {
        heading: 'How We Process & Store Data',
        body: [
          'We never sell or rent your personal information. Order and profile records are stored securely in MongoDB Atlas; product photography is served via Cloudinary; phone OTP authentication uses Firebase; and prepaid online payments are processed via Razorpay.',
        ],
      },
      {
        heading: 'Your Right to Access & Delete Data',
        body: [
          'You can view, update, or permanently delete your account profile, saved delivery addresses, and personal order identifiers at any time from your My Account page (/account), or by emailing bloomblossom.customercare@gmail.com.',
        ],
      },
    ],
  },
  {
    slug: 'cookie-policy',
    title: 'Cookie Policy',
    lastUpdated: LAST_UPDATED,
    sections: [
      {
        body: [
          'This Cookie Policy explains how Bloom Blossom uses essential cookies and browser storage, as well as optional measurement scripts.',
        ],
      },
      {
        heading: '1. Strictly Necessary Cookies & Storage',
        body: [
          'We use HttpOnly session cookies (bb_customer for verified OTP customer sessions and bb_admin for studio administration) alongside local browser storage to preserve your shopping cart, wishlist, and recently viewed items. Because these are strictly required for checkout and security, they are always active.',
        ],
      },
      {
        heading: '2. Optional Analytics (Consent-Gated)',
        body: [
          'Optional privacy-friendly traffic measurement only loads after you explicitly click "Accept All" in the Cookie Banner. If you choose "Essential Only", no analytics script is loaded.',
        ],
      },
      {
        heading: '3. Managing Your Preferences',
        body: [
          'You can update or withdraw your cookie consent at any time using the "Cookie Preferences" button in the website footer.',
        ],
      },
    ],
  },
]

const bySlug = new Map(policies.map((p) => [p.slug, p]))
export const getPolicy = (slug: string) => bySlug.get(slug)
