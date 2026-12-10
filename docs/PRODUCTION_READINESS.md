# Bloom Blossom — Production Readiness Checklist

## 1. Environment Configuration Checklist

Set all required secrets in Render / hosting environment variables before production launch (never store in `.env` or commit to GitHub):

- **Database:** `MONGODB_URI` (MongoDB Atlas M10+ replica set recommended for full multi-document transactions and `withOptionalTransaction`)
- **Session & Security Secrets:**
  - `SESSION_SECRET` (32+ random bytes for admin JWT/HMAC cookie signing)
  - `CUSTOMER_SESSION_SECRET` (separate 32+ random bytes for customer cookies)
  - `ADMIN_PASSWORD_HASH` (bcrypt hash generated via `hash-password.js`)
  - `CRON_SECRET` (32+ random bytes authenticating `/api/internal/reconcile-payments`)
  - `ALLOW_DEMO_AUTH=false` (never enable outside local dev)
- **Canonical URL & Proxy:**
  - `NEXT_PUBLIC_APP_URL=https://bloomblossom.in`
  - `CLOUDFLARE_PROXY_ENABLED=true` **only** once origin firewall/Cloudflare proxy routing is active (leave `false` if direct `*.onrender.com` access remains exposed without Cloudflare IP filtering)
- **Firebase Auth:** `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Razorpay (Live Mode on Launch):** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_WEBHOOK_TOKEN`
- **Consent-Gated Analytics:** `NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN` (optional)

---

## 2. Deployment & Cron Checklist

1. Select **Node.js 24** (`node-version: 24`) on Render and GitHub Actions so `npm ci` matches the `package-lock.json` npm 11 resolution tree.
2. Run build (`npm run build`) and start (`npm run start`) behind HTTPS with Cloudflare DNS/TLS proxy (`Full (Strict)`).
3. Configure a **Render Cron Job** (every 10–15 minutes) calling:
   - `POST https://bloomblossom.in/api/internal/reconcile-payments`
   - Header: `Authorization: Bearer <CRON_SECRET>`
   - Reconciles delayed Razorpay captures and releases expired 30-minute stock reservations automatically.
4. Restrict Render origin ingress or configure Cloudflare Authenticated Origin Pulls before setting `CLOUDFLARE_PROXY_ENABLED=true`.

---

## 3. Payment Verification Checklist

- [ ] Configure live Razorpay webhook URL (`https://bloomblossom.in/api/webhooks/razorpay`) with events `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`.
- [ ] Enable Razorpay Auto-Capture on live merchant settings so customer checkout payments settle directly to `captured`.
- [ ] Execute a ₹1 live test transaction via Razorpay live/test mode, verify webhook capture confirmation, verify order confirmation UI, and issue a test refund from `/admin/dashboard/payments`.

---

## 4. Monitoring & Backup Requirements

- Enable MongoDB Atlas Continuous Backups / Daily Snapshots with point-in-time recovery.
- Monitor Render HTTP 5xx rates, `[health]` (`/api/health`) status, and `[admin/actions]` / `[reconcile]` logs.
- Review `AdminAuditLog` and `WebhookEvent` collections periodically for failed payment captures or login spikes.

---

## 5. Client-Owned Action Items Remaining

1. Supply production credentials (MongoDB Atlas, Firebase Phone Auth billing/SMS quota, Cloudinary, live Razorpay KYC/keys, Shiprocket API user/pickup address).
2. Confirm final studio legal copy (Privacy Policy, Terms, Shipping, Refund/Cancellation) and business GST/contact metadata in Admin Settings.
3. Add domain DNS records in Cloudflare pointing to the production Render service and verify HTTPS SSL certificates.
4. Run full end-to-end live checkout + Shiprocket serviceability/dispatch smoke tests once live credentials are entered.
