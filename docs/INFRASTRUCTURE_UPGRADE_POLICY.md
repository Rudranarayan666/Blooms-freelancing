# Bloom Blossom — Infrastructure Upgrade Policy

**Last Updated:** 2026-12-13  
**Budget Guardrail:** Ideal **`$20/month`**, Hard Approval Ceiling **`$25/month`**.

---

## 1. Zero-Surprise Non-Negotiable Rules

1. **Never automatically purchase, upgrade, or enable a paid service, add-on, or higher tier.**
2. **Prohibited without explicit project-owner written approval:**
   - Upgrading Render beyond **Starter (`$7/month`)** (e.g., Standard `$25/month` or Pro workspace `$25/month`).
   - Upgrading MongoDB Atlas to **M10+ dedicated tiers** (`~$57+/month`).
   - Activating **Cloudflare Pro (`$20+/month`)**, paid WAF rulesets, or paid image resizing add-ons.
   - Provisioning **Redis**, dedicated cache servers, separate backend microservices, or duplicate PaaS hosting (e.g., Vercel Pro alongside Render).
   - Enabling paid automated snapshot/backup add-ons, paid log drains, or paid APM monitoring (e.g., Sentry/Datadog paid tiers).
   - Enabling automatic credit-card wallet recharges on OTP SMS gateways.

---

## 2. Mandatory Upgrade Approval Checklist

Before recommending **any** paid upgrade or new paid service, the engineering team must submit a written proposal containing **all five items below**:

1. **Current Monthly Cost:** Actual billed spend over the past 30 days (per provider + total).
2. **Proposed New Monthly Cost:** Exact fixed/estimated increase and resulting total vs the `$20` target and `$25` ceiling.
3. **Reason for Upgrade:** Specific technical bottleneck, customer impact, or reliability failure caused by the current tier.
4. **Actual Usage Evidence:** Screenshot or metric export from the provider dashboard (e.g., Render `512 MB` OOM kills, Atlas Flex throttling/billing breakdown, Cloudinary credit exhaustion %, or daily OTP volume logs). Theoretical load assumptions are not valid evidence.
5. **Cheaper Alternatives Evaluated:** At least two zero-cost or lower-cost optimizations attempted or compared first (for example: caching/TTL tuning, tightening Cloudflare bot rules, pruning stale logs, or manual prepaid top-ups).

---

## 3. Approved Staging-to-Production Transition Path

| Transition Step | Condition Required to Proceed | Expected Budget Impact |
|---|---|---|
| **MongoDB Atlas `M0 Free` → `Flex`** | Only when going live for real customer traffic needing Flex performance/storage beyond M0 free shared limits. | `$0` → `~$8–$15/mo` *(owner confirms before switching cluster tier in Atlas)* |
| **Render Free → `Starter`** | When deploying persistent production site requiring zero cold-start spin-down delays and reliable Razorpay webhook handling. | `$0` → `$7/mo` *(approved in Monthly Budget)* |
| **Firebase Spark Test → `2Factor.in` / `MSG91` Prepaid INR Wallet** | When ready for live customer SMS OTP delivery above Spark's `10/day` quota and TRAI DLT entity/templates are approved. | `$0` → `~$1.10–$2.50/mo` *(manual INR top-ups only)* |

---

## 4. Emergency Cost-Containment Procedure (`>= $23–$25`)

If total projected or billed monthly infrastructure spend reaches **`$23`** (or **`$25`** hard limit):
1. Notify the project owner immediately with dashboard usage screenshots.
2. Tighten Cloudflare security/bot rules and Turnstile enforcement on high-cost routes (`/api/auth/*`, `/api/catalog`, `/api/checkout`).
3. Do **not** upgrade any tier to absorb abusive traffic — block/rate-limit the abuse first.
4. Verify no paid add-on, backup, or workspace seat was turned on accidentally.
