# Phase 2 foundation notes

## Completion record

Phase 2 is **COMPLETE** for the reviewed foundation scope. Clean migration, seed idempotency, database invariant tests, exact JSON serialization, reliability primitives, and authenticated/replayable SSE acceptance were run on Node 24.19.0 with PostgreSQL 18. This status does not claim that the complete internal product or production deployment is complete.

Phase 2 introduces the internal v3.3.1 PostgreSQL foundation as 27 Prisma models and the reviewed `init_internal` migration. Cross-row invariants that Prisma cannot express remain authoritative in migration SQL, including one open shift, one open room segment, one active billing root, surcharge overlap exclusion, immutable checkout origin, append-only invoice/inventory/audit data, and closed-shift immutability.

The seed command is intentionally narrow: `pnpm db:seed` requires `BOOTSTRAP_OWNER_USERNAME`, `BOOTSTRAP_OWNER_DISPLAY_NAME`, and `BOOTSTRAP_OWNER_PASSWORD`, then creates the initial Argon2id Owner and five disabled feature flags. It does not invent rooms, products, rates, or stock.

Production dependencies added in this phase are `argon2` for the required Argon2id password hash and a direct `fastify` 5.8.5 pin because Nest's Fastify adapter is a peer boundary and the pin carries the current security fixes.

Internal public/booking flows, OTP/CAPTCHA, VOID/refund/reversal, session cancellation, and completed authentication use cases remain deferred. Payment, stocktake, transfer, and merge business endpoints are also deferred even though their database and contract foundations are documented. Module boundaries, transaction/retry/idempotency/outbox primitives, exact BigInt/Decimal serialization, and the resumable SSE adapter are foundation-only code.

The next planned deliverable is the documentation-only Counter Web UX/UI Blueprint in `docs/ui-ux/`, followed by Phase 3 vertical slices.

## References

- [Business specification v3.3.1](Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf)
- [Database Design v1](database-design-v1.md)
- [OpenAPI v1](openapi-v1.yaml)
- [Production readiness baseline](production-readiness-baseline-v1.md)
- [Canonical DBML visualization](karaoke-internal-v3.3.1-corrected.dbml)
- [Roadmap](roadmap.md)
- [Counter Web UX/UI Blueprint](ui-ux/README.md)
