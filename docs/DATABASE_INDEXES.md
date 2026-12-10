# Database indexes

## What happens at startup

`connectToDatabase()` calls `ensureDatabaseIndexes()` once per process
(`src/backend/database/indexes.ts`). Every database-dependent request waits for it.

The step does three things:

1. Lists the indexes that exist now.
2. Checks for duplicate documents before a missing unique index is created. For example, two
   orders with the same `customer.uid` and `idempotencyKey` would block the checkout idempotency
   index. The check fails with a clear message instead of a raw MongoDB error.
3. Calls `createIndexes()` for every model, then re-reads the critical indexes to confirm they exist.

`createIndexes()` only adds indexes. This project never calls `syncIndexes()`, so an existing or
manually added index is never dropped.

## Critical unique indexes

| Collection | Index | Protects |
|---|---|---|
| `orders` | `customer.uid_1_idempotencyKey_1` | duplicate checkout |
| `webhookevents` | `provider_1_eventId_1` | duplicate webhook processing |
| `payments` | `razorpayOrderId_1` | one payment record per Razorpay order |
| `orders` | `orderNumber_1` | unique order numbers |
| `users` | `uid_1` | one profile per customer |
| `coupons` | `code_1` | one coupon per code |
| `products` | `slug_1` | one product per slug |
| `ratelimits` | `key_1` | atomic rate-limit buckets |
| `revokedtokens` | `jti_1` | token revocation |

If any of these is missing after creation, startup fails with `IndexInitializationError` and the
request that needed the database returns an error. The app does not run without these guards.

## Inspecting indexes

Use `mongosh` or any MongoDB client:

```js
// List indexes for one collection
db.orders.getIndexes()

// Find duplicate idempotency keys (run before deploying)
db.orders.aggregate([
  { $match: { idempotencyKey: { $type: 'string' } } },
  { $group: { _id: { uid: '$customer.uid', key: '$idempotencyKey' }, n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } },
])
```

## Managing index changes

- Add or change an index in the matching schema file under `src/backend/database/schemas/`.
- Deploy. Startup creates the new index; old indexes stay.
- Removing an index is a manual operation. Drop it in the database after a review; the app will not
  do it for you.
- Large collections: build new indexes during low traffic. `createIndexes()` on an existing large
  collection can take time on the first run.

## Operational notes

- The index step runs once per application process. Restarts repeat it; MongoDB skips identical
  indexes, so the cost is one metadata command per collection.
- Non-critical index failures are logged and do not stop the app.
- Critical failures stop database traffic. Fix the duplicate data or the database permissions, then
  restart.
