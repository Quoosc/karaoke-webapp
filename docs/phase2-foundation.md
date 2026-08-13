# Phase 2 foundation notes

Phase 2 introduces the internal v3.3.1 PostgreSQL foundation as 27 Prisma models and the reviewed `init_internal` migration. Cross-row invariants that Prisma cannot express remain authoritative in migration SQL, including one open shift, one open room segment, one active billing root, surcharge overlap exclusion, immutable checkout origin, append-only invoice/inventory/audit data, and closed-shift immutability.

The seed command is intentionally narrow: `pnpm db:seed` requires `BOOTSTRAP_OWNER_USERNAME`, `BOOTSTRAP_OWNER_DISPLAY_NAME`, and `BOOTSTRAP_OWNER_PASSWORD`, then creates the initial Argon2id Owner and five disabled feature flags. It does not invent rooms, products, rates, or stock.

Production dependencies added in this phase are `argon2` for the required Argon2id password hash and a direct `fastify` 5.8.5 pin because Nest's Fastify adapter is a peer boundary and the pin carries the current security fixes.

Internal public/booking flows, OTP/CAPTCHA, VOID/refund/reversal, session cancellation, and completed authentication use cases remain deferred. Module boundaries, transaction/retry/idempotency/outbox primitives, exact BigInt/Decimal serialization, and the resumable SSE adapter are foundation-only code.
