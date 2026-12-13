# Bloom Blossom — Monthly Cost Monitoring & Alert Runbook

**Last Updated:** 2026-12-13  
**Ideal Monthly Target:** `$20.00 / month`  
**Maximum Approved Budget:** `$25.00 / month`

> **Important Disclosure:** The `$15`, `$20`, `$23`, and `$25` figures below are **internal project review & alert thresholds**. They do **not** guarantee that external vendors (MongoDB Atlas, Render, Cloudinary, OTP gateways) will automatically freeze billing at those amounts. Always configure vendor-native billing alerts **and** inspect actual provider billing dashboards directly.

---

## 1. Monthly Spending Thresholds & Required Actions

| Monthly Spend Band (USD Equivalent) | Status Level | Required Action |
|---|---|---|
| **$0.00 – $14.99** | Normal | Standard bi-weekly dashboard spot-check. Currently in dev/staging at **`$0.00` actual spend** (`M0 Free`, `Cloudinary Free`, `Cloudflare Free`, `Firebase Spark`). |
| **$15.00** | **Review Threshold** | Review current usage across Render bandwidth, MongoDB Atlas Flex ops/sec & storage, Cloudinary credits, and OTP SMS volume. Identify which service grew above baseline (`$7 + $8 = $15`). |
| **$20.00** | **Owner Notification** | Notify project owner (`TECHRICIATE` / Bloom Blossom owner) that ideal `$20/month` budget has been reached. Audit bot traffic, OTP resend spikes, and MongoDB query volume. |
| **$23.00** | **Immediate Cost Review** | Perform immediate cost mitigation: inspect `RateLimitModel` / Cloudflare security events for scraper/OTP abuse, pause non-essential cron frequency, verify no accidental add-ons or bandwidth overages. |
| **$25.00** | **Hard Policy Stop** | **Stop all optional upgrades immediately.** Disable/throttle non-essential background jobs or image uploads if needed, and require **explicit project-owner written approval** before incurring any further monthly expense. |

---

## 2. Actual Costs vs. Estimated Costs Ledger

Keep **actual billed amounts** (from invoices/dashboards) separate from **estimated budgets** every month:

| Provider | Estimated Monthly Budget | Current Actual Monthly Cost | Where to Check Actual Billing Dashboard |
|---|---|---|---|
| **Cloudflare** (DNS / Pages / Turnstile) | `$0.00` | `$0.00` | `dash.cloudflare.com` → *Manage Account → Billing* |
| **Render** (Starter Web Service + Cron) | `$7.00` *(+$0 if Cloudflare Worker Cron)* | `$0.00` *(pre-deploy)* | `dashboard.render.com` → *Billing* + *Service → Metrics* |
| **MongoDB Atlas** (`M0` dev → `Flex` prod) | `$8.00 – $15.00` | `$0.00` *(M0 Free active)* | `cloud.mongodb.com` → *Organization → Billing → Overview* |
| **Cloudinary** (Free Tier) | `$0.00` | `$0.00` *(Free active)* | `console.cloudinary.com` → *Settings → Billing / Plan Usage* |
| **OTP Provider** (2Factor / MSG91 wallet) | `$1.10 – $2.50` *(prepaid INR)* | `$0.00` *(Firebase Spark test)* | Provider INR wallet balance + daily SMS log |
| **Total Recurring Infrastructure** | **`$16.10 – $24.50`** | **`$0.00`** | Sum of actual monthly provider invoices |

*Separate Per-Transaction Ledger (Do NOT merge into `$25` hosting cap):*
- Razorpay Settlement / MDR Fees (`dashboard.razorpay.com → Reports`)
- Shiprocket Courier Wallet Spend (`app.shiprocket.in → Billing / Passbook`)

---

## 3. Operational Metrics to Inspect Weekly / Monthly

### A. MongoDB Atlas (`cloud.mongodb.com`)
- **Operations / Second (Opcounters) & Read/Write Latency:** Verify public catalog routes hit Next.js `unstable_cache` (`revalidate = 120`–`300`) rather than hitting MongoDB on every page view.
- **Storage & Index Size:** Confirm `WebhookEventModel`, `RateLimitModel`, and `RevokedTokenModel` TTL indexes are purging expired records (`RateLimitModel` expires automatically; add TTL on `WebhookEventModel` if growth approaches `500 MB+`).
- **Atlas Billing Alert:** Configure MongoDB Atlas Billing Alert notifications at **$10** and **$15**.

### B. Render (`dashboard.render.com`)
- **Memory (`512 MB` Starter cap) & CPU:** Watch for memory growth or restart loops.
- **Outbound Bandwidth:** Heavy uncached assets should be served via **Cloudflare CDN** and **Cloudinary CDN**, not streamed through the Render Node.js process (`images` uses direct Cloudinary URLs).
- **Cron Execution:** Trigger `POST /api/internal/reconcile-payments` every 15 minutes using Cloudflare Workers Cron (`$0`) or keep Render Cron (`$1 min`) strictly single-purpose.

### C. Cloudinary (`console.cloudinary.com`)
- **Monthly Credits (Transformations / Storage / Bandwidth):** Product images are already bounded (`1400×1400`, `quality: 'auto'`, `fetch_format: 'auto'`) on upload and deleted via `imagePublicIds` cleanup when products are deleted (`src/backend/admin/admin-service.ts`).
- Ensure admin uploads use compressed JPG/PNG/WebP under `5 MB` and avoid re-generating arbitrary transformation sizes in client code.

### D. OTP Gateway & Anti-Abuse (`2Factor.in` / `MSG91` / Cloudflare)
- **Daily & Monthly OTP Count:** Track total OTPs sent vs successful verifications (target conversion `> 75%`; sharp drops indicate bot probing).
- **Turnstile & Rate Limits:** Verify Cloudflare Turnstile challenge pass rate and `429 RATE_LIMITED` counts on `/api/auth/*` and `/api/catalog`.
- **Prepaid Wallet Safety:** Keep auto-recharge **disabled**; use manual INR wallet top-ups (e.g., `₹500–₹1,000` at a time) so a bug or bot burst cannot silently bill a credit card.
