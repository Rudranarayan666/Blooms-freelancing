# Bloom Blossom — Client Drive & Local Asset Catalogue Mapping

## 1. Local Reference Paths Checked

| Source Directory | Present on Disk? | Status | Git Protection |
|---|---|---|---|
| `client-reference/bloom-blossom-drive/` | **No** (`False`) | Awaiting client ZIP extraction | Added to `.gitignore` |
| `Website-20261213T085647Z-1-001/` | **Yes** | Processed & verified in `catalog-manifest.json` | Ignored in `.gitignore` & `.vercelignore` |

> Whenever `client-reference/bloom-blossom-drive/` is placed locally, run dry-run catalogue inspection before writing any database changes. Never fabricate pricing or images for unread or missing documents.

---

## 2. Verified `Website-20261213T085647Z-1-001` Category Mapping (`9` Categories)

| Slug | Display Name | Notes |
|---|---|---|
| `bangles-jhumka` | Bangles & Jhumka | Bridal/festive jewelry hampers |
| `hamper` | Gift Hampers | Multi-item hamper assortments |
| `chocolate` | Chocolate Gifts | Chocolate bouquets & hampers |
| `girls` | For Girls | Curated gifts for women/girls |
| `for-mans` | For Men | Men's gift packs & hampers |
| `single-rose` | Single Roses | Single-stem artificial rose bouquets |
| `personalised-party-banners` | Party Banners | Custom-name photo birthday banners |
| `wedding-nikah` | Wedding & Nikah | Fresh floral bridal bouquets & gajras |
| `mini-bouquet-keychain` | Mini Bouquets & Keychains | Compact gift accessories |

---

## 3. Verified `35` Products Mapping (`catalog-manifest.json`)

| # | Slug | Product Name | Selling Price (INR) | Categories | Images | Import Status |
|---|---|---|---|---|---:|---|
| 1 | `jhumka-and-bangles-hamper-2-row` | Jhumka & Bangles Hamper (2 Row) | 3,499 | `bangles-jhumka, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 2 | `jhumka-and-bangles-hamper-single-row` | Jhumka & Bangles Hamper (Single Row) | 1,999 | `bangles-jhumka, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 3 | `kashmiri-bangles-hamper-2-row` | Kashmiri Bangles Hamper (2 Row) | 2,499 | `bangles-jhumka, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 4 | `kashmiri-bangles-hamper-single-row` | Kashmiri Bangles Hamper (Single Row) | 1,499 | `bangles-jhumka, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 5 | `kashmiri-jhumka-and-bangles-hamper-2-row` | Kashmiri Jhumka & Bangles Hamper (2 Row) | 4,999 | `bangles-jhumka, hamper, girls` | 4 | Published (`active: true`, `inStock: true`) |
| 6 | `kashmiri-jhumka-and-bangles-hamper-single-row` | Kashmiri Jhumka & Bangles Hamper (Single Row) | 2,699 | `bangles-jhumka, hamper, girls` | 4 | Published (`active: true`, `inStock: true`) |
| 7 | `mix-jhumka-and-bangles-hamper-3-row` | Mix Jhumka & Bangles Hamper (3 Row) | 5,499 | `bangles-jhumka, hamper, girls` | 4 | Published (`active: true`, `inStock: true`) |
| 8 | `mix-jhumka-and-bangles-hamper-4-row` | Mix Jhumka & Bangles Hamper (4 Row) | 6,499 | `bangles-jhumka, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 9 | `mix-jhumka-and-bangles-hamper-2-row` | Mix Jhumka & Bangles Hamper (2 Row) | 4,499 | `bangles-jhumka, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 10 | `chocolate-hamper` | Chocolate Hamper | 1,999 | `chocolate, hamper` | 3 | Published (`active: true`, `inStock: true`) |
| 11 | `chocolate-suitcase-hamper` | Chocolate Suitcase Hamper | 3,799 | `chocolate, hamper` | 3 | Published (`active: true`, `inStock: true`) |
| 12 | `crispello-candy-bouquet` | Crispello Candy Bouquet | 149 | `chocolate` | 3 | Published (`active: true`, `inStock: true`) |
| 13 | `premium-kitkat-chocolate-jewellery` | Premium KitKat Chocolate Jewellery | 999 | `chocolate, hamper, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 14 | `premium-silk-chocolate-jewellery` | Premium Silk Chocolate & Jewellery Hamper | 1,199 | `chocolate, hamper, girls` | 4 | **Draft (`active: false`) — price conflict hold** |
| 15 | `regular-chocolate-jewellery` | Regular Chocolate Jewellery | 799 | `chocolate, hamper, girls` | 3 | **Draft (`active: false`) — price conflict hold** |
| 16 | `hijab-hamper` | Hijab Hamper | 1,399 | `girls, hamper` | 4 | Published (`active: true`, `inStock: true`) |
| 17 | `mini-premium-girls-hamper` | Mini Premium Girl's Hamper | 1,099 | `girls, hamper` | 4 | Published (`active: true`, `inStock: true`) |
| 18 | `dry-fruit-hamper` | Dry Fruit Hamper | 2,199 | `hamper` | 3 | Published (`active: true`, `inStock: true`) |
| 19 | `luxury-mens-gift-hamper` | Luxury Men's Gift Hamper | 2,199 | `for-mans, hamper` | 3 | Published (`active: true`, `inStock: true`) |
| 20 | `mens-combo-gift-pack` | Men's Combo Gift Pack | 2,799 | `for-mans, hamper` | 2 | Published (`active: true`, `inStock: true`) |
| 21 | `mens-eidi-hamper` | Men's Eidi Hamper | 1,299 | `for-mans, hamper` | 4 | **Published (`inStock: false`) — Out of Stock** |
| 22 | `mens-affordable-hamper` | Men's Affordable Hamper | 1,499 | `for-mans, hamper` | 2 | Published (`active: true`, `inStock: true`) |
| 23 | `mini-premium-mens-hamper` | Mini Premium Men's Hamper | 1,099 | `for-mans, hamper` | 3 | Published (`active: true`, `inStock: true`) |
| 24 | `mini-bouquet-keychain` | Mini Bouquet Keychain | 149 | `mini-bouquet-keychain, artificial, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 25 | `black-and-white-personalised-photo-birthday-banner-with-name` | Black and White Personalised Photo Birthday Banner with Name | 499 | `personalised-party-banners` | 4 | Published (`active: true`, `inStock: true`) |
| 26 | `colour-personalised-photo-birthday-banner-with-name` | Colour Personalised Photo Birthday Banner with Name | 599 | `personalised-party-banners` | 4 | Published (`active: true`, `inStock: true`) |
| 27 | `leopard-print-customised-happy-birthday-banner-with-name` | Leopard Print Customised Happy Birthday Banner with Name | 399 | `personalised-party-banners` | 4 | Published (`active: true`, `inStock: true`) |
| 28 | `pink-star-happy-birthday-banner-with-customised-name` | Pink Star Happy Birthday Banner with Customised Name | 399 | `personalised-party-banners` | 4 | Published (`active: true`, `inStock: true`) |
| 29 | `spider-man-happy-birthday-banner-with-customised-name` | Spider-Man Happy Birthday Banner with Customised Name | 399 | `personalised-party-banners` | 4 | Published (`active: true`, `inStock: true`) |
| 30 | `blue-rose-bouquet-single` | Blue Rose Bouquet (Single) | 199 | `single-rose, artificial` | 3 | Published (`active: true`, `inStock: true`) |
| 31 | `pink-rose-bouquet-single` | Pink Rose Bouquet (Single) | 199 | `single-rose, artificial, girls` | 3 | Published (`active: true`, `inStock: true`) |
| 32 | `red-rose-bouquet-single` | Red Rose Bouquet (Single) | 199 | `single-rose, artificial` | 2 | Published (`active: true`, `inStock: true`) |
| 33 | `hand-gajra-in-different-colours` | Hand Gajra in Different Colours | 299 | `wedding-nikah, artificial, girls` | 4 | Published (`active: true`, `inStock: true`) |
| 34 | `special-bridal-bouquet` | Special Bridal Bouquet | 2,699 | `wedding-nikah, real` | 4 | Published (`active: true`, `inStock: true`) |
| 35 | `wedding-bag-bouquet` | Wedding Bag Bouquet | 1,499 | `wedding-nikah, real` | 3 | Published (`active: true`, `inStock: true`) |
