# Bloom Blossom — Drive & Catalogue Import Report

## 1. Extracted Folder Status

- **Target Drive Folder (`client-reference/bloom-blossom-drive/`):** **Not present on disk** during this session. Once the client Google Drive ZIP is extracted into `client-reference/bloom-blossom-drive/`, the directory is automatically excluded from Git via `.gitignore` (`client-reference/` and `client-reference/bloom-blossom-drive/`).
- **Existing Processed Asset Package (`Website-20261213T085647Z-1-001/`):** Present locally, recursively catalogued into `Website-20261213T085647Z-1-001/catalog-manifest.json`, and previously imported using idempotent script `scripts/import-catalog.ts` (`--dry-run` default, `--commit` explicit).

---

## 2. Image Optimization & Storage Metrics (`catalog-manifest.json`)

- **Total Original Product Images:** `117`
- **Total Original Size:** `299,049,131` bytes (~285.2 MB)
- **Total Optimized Size:** `20,433,948` bytes (~19.5 MB)
- **Overall Byte Reduction:** `93.17%`
- **Images Meeting `< 50%` Size Target:** `99` / `117`
- **Quality-Preserving Exceptions (`< 50%` intentionally skipped to protect photo crispness):** `18` / `117` (e.g., compact sub-250 KB JPEGs/WEBPs such as `mens-eidi-hamper-02.jpeg`, `mini-bouquet-keychain-01.webp`, `hand-gajra-in-different-colours-01.webp` kept at PSNR >= 36.6 dB).

---

## 3. Catalogue Import Summary & Ambiguities Requiring Owner Sign-Off

| Metric | Count | Details |
|---|---:|---|
| Categories | `9` | All 9 client asset folders mapped cleanly |
| Products Total | `35` | Imported non-destructively |
| Published Active Products | `33` | Live on storefront (`32` in stock + `1` OOS) |
| Held Drafts (Ambiguous Price) | `2` | `premium-silk-chocolate-jewellery`, `regular-chocolate-jewellery` (`active: false`) |
| Out-of-Stock SKU | `1` | `mens-eidi-hamper` (`inStock: false`) |

### Items Flagged for Owner Confirmation
1. **`premium-silk-chocolate-jewellery` (INR 1,199 draft)** and **`regular-chocolate-jewellery` (INR 799 draft):** Kept `active: false` due to conflicting/uncertain pricing text in source files — must be confirmed by owner in Admin -> Products before publishing.
2. **`mens-eidi-hamper` (INR 1,299):** Kept `inStock: false` per source status until seasonal stock is confirmed.
3. **Internal Cost Prices (`costPrice`):** Not included in `Website-20261213T085647Z-1-001` descriptions; once supplied via `client-reference/bloom-blossom-drive/`, internal cost fields populate strictly into admin/owner-only storage (`costPrice`).
4. **Dry-Run Script Safety:** `npm run catalog:preview` runs `scripts/import-catalog.ts --dry-run` by default; mutating Atlas writes require explicit `--commit`.
