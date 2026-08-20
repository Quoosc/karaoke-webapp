# Phase 3 internal backend record

## Completion boundary

Phase 3 is **IMPLEMENTED** and **TESTED** for the frozen internal API boundary. The implementation covers all 61
operations in `openapi-v1.yaml` with exact role authority, cookie sessions, same-origin CSRF, PostgreSQL transactions,
idempotency, optimistic versions, audit/outbox writes, authenticated SSE, reports, and the generated typed client.
This record does not claim that Counter Web, public booking, deployment, or production operations are complete.

OpenAPI conformance is executable through `pnpm api:conformance`. It compares every controller operation with the
frozen operation ID, HTTP method, path, public/security marker, and role set. `pnpm api:generate` deterministically
generates the typed path/operation/schema declarations and the Swagger JSON served by the API. CI rejects stale output.

## Acceptance evidence

- Runtime: Node 24.19.0, pnpm 11.21.0, Prisma 7.9.1, PostgreSQL 18.
- Clean database: production `prisma migrate deploy`, migration status, two idempotent seed runs, and DB-to-schema diff.
- API tests: unit, PostgreSQL invariant/transaction/exact-value integration, HTTP auth/RBAC/CSRF/idempotency, and the
  cashier flow from shift open through session inventory, checkout, paid invoice, print, cleaning, and shift close.
- Contract coverage: 61/61 operation IDs with matching method, path, security, and frozen role authority.
- Quality: frozen install, Prisma format/validate/generate, format, lint, typecheck, tests, build, production audit,
  Compose validation, API image build, and direct/Caddy HTTP smoke checks.

### Phase 3.1 corrective acceptance (2026-08-20)

- The table-driven runtime matrix exercised the 61-operation frozen inventory: login returned its contracted `200`
  cookie response, all 60 protected operations rejected missing credentials, every disallowed role pair returned `403`,
  and every allowed role reached its operation boundary with its actual response validated against the OpenAPI success
  or Problem Details schema. The matrix passed 163/163 cases on PostgreSQL 18.
- The full Node 24.19.0 run passed 20 API suites/239 tests, 2 generated-client tests, and the existing Counter Web
  scaffold test with zero failed or skipped tests. Persistent PostgreSQL cases cover lock/re-read concurrency,
  multi-level merge, payment races with different idempotency keys, checkout replay/freeze, signed stocktake reports,
  three-minute cleaning reconciliation, and billing/time/business-date boundaries.
- Production-like smoke checks verified health and Swagger directly and through Caddy, same-origin login and cookie
  authentication, Problem Details validation failures, CORS allow/deny behavior, and security headers.
- Authenticated SSE smoke checks proved an outbox row created after connection was emitted directly and through Caddy,
  Caddy's first byte was flushed without buffering, the 20-second heartbeat arrived, and reconnect after a decimal
  `Last-Event-ID` emitted only later rows with stable UUID `eventId` values.
- Client-side SSE action deduplication remains **DEFERRED** to Phase 4; no backend acceptance statement treats server
  replay tests as proof of client behavior.

The Prisma PostgreSQL adapter currently triggers a `pg` deprecation warning when its upstream adapter overlaps a
query. No failing behavior, leaked client, or incorrect result was observed in the full acceptance run. This is a
**LOW** dependency warning and remains deferred until the pinned Prisma adapter provides a safe upgrade path.

The accepted business flow proves BigInt and Decimal values remain strings, the two checkout timestamps remain paired,
payment creates a `PAID` immutable invoice atomically with inventory/audit/outbox effects, and retry remains limited to
PostgreSQL `40P01`/`40001` with bounded random jitter.

## Added dependencies

- `openapi-typescript` 7.13.0 is a pinned development generator for contract-derived TypeScript declarations.
- `openapi-fetch` 0.17.0 is the small typed transport used by `packages/api-client`; it preserves generated request and
  response types and sends cookie credentials.
- Redocly's generator-only `js-yaml` is isolated to 4.1.1 because the repository-wide 5.2.3 override is not compatible
  with that generator version. The main `js-yaml` override remains 5.2.3.
- `deepmerge-ts` is overridden to 8.0.1 to resolve the production audit advisory inherited through Prisma configuration;
  Prisma format, validate, generate, migration, tests, and build are acceptance checks for this compatibility pin.

## Deliberately deferred or excluded

- Client-side SSE action deduplication is **DEFERRED** to Phase 4. The server provides stable `eventId`, decimal sequence,
  SSE `id`, and `Last-Event-ID` replay but does not claim client behavior.
- Counter Web integration and all production UI are Phase 4.
- Public booking/API, session cancellation, VOID, refund, reversal, VAT, tips, mixed payments, manual discounts outside
  the frozen flag, offline mutation, and deployment remain **OUT_OF_SCOPE**.

## References

- [OpenAPI v1](openapi-v1.yaml)
- [API contract implementation guide](api-contract.md)
- [Database Design v1](database-design-v1.md)
- [Production readiness baseline](production-readiness-baseline-v1.md)
- [Phase 2 foundation](phase2-foundation.md)
- [Delivery roadmap](roadmap.md)
