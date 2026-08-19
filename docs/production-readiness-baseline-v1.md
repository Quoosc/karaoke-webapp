# Karaoke Webapp — Production Readiness Baseline v1

**Applies to:** Phase 1 internal system only
**Business baseline:** v3.3.1
**Stack:** NestJS 11, Fastify 5, Prisma 7, PostgreSQL 18, Caddy
**Status:** Phase 2 foundation `IMPLEMENTED`/`TESTED`; mandatory `CONTRACTED` baseline for Phase 3 business services

This document turns the four approved infrastructure decisions into implementation and verification rules. It does not add or change business behavior. Zero VOID, no room-session cancellation, two checkout timestamps, room transfer within the same session, and deferred public booking remain binding.

The frozen role boundary is non-hierarchical: OWNER administers/supervises and CASHIER operates shifts, rooms, sessions,
payment, cleaning, and invoice printing. OWNER never inherits CASHIER commands. Login is the only public operation;
every protected OpenAPI operation must inherit session-cookie security and declare explicit `x-roles`.

## 1. Prisma migrations and database invariants

### Required workflow

1. Model ordinary tables, foreign keys, checks, and indexes in `schema.prisma`.
2. Create a migration without applying it:

```bash
pnpm --filter api prisma migrate dev --create-only --name init_internal
```

3. Edit Prisma's generated `prisma/migrations/<timestamp>_init_internal/migration.sql`.
4. Install `btree_gist` before the surcharge-rule exclusion constraint, then add reviewed partial unique indexes, immutable-row triggers, and runtime-role privileges to that file.
5. Apply the complete migration chain to a clean PostgreSQL database in CI.
6. Run negative integration tests that intentionally violate every protected invariant.

Do not keep an independent `migration.sql` outside Prisma migration history. Prisma owns ordering and checksums; custom PostgreSQL DDL travels with the migration that introduces the affected tables.

### Required hard guards

- At most one `shifts.status = 'OPEN'`.
- Active surcharge rules with the same priority cannot have overlapping date ranges (`btree_gist` exclusion constraint).
- At most one `room_usage_segments.ended_at IS NULL` per room.
- At most one active root session per billing group.
- `checkout_time_original` cannot change after its first non-null value.
- `PAID` invoices and invoice snapshots cannot be updated or deleted.
- Inventory movements and audit logs are append-only.
- A `CLOSED` shift cannot be mutated.

Triggers protect immutability only. Bill calculation, payment, transfer, merge, inventory allocation, and state transitions remain explicit application transactions.

### CI acceptance tests

- A second open shift is rejected by PostgreSQL.
- A second open segment for one room is rejected by PostgreSQL.
- A second active root in one billing group is rejected by PostgreSQL.
- Mutation/deletion of immutable financial and ledger rows is rejected.
- Changing `checkout_time_original` after it is set is rejected.
- `prisma migrate deploy` succeeds from an empty database using only committed migrations.

## 2. Exact integer and money serialization

### Contract

| Layer                    | Representation                                                          |
| ------------------------ | ----------------------------------------------------------------------- |
| PostgreSQL               | `bigint` for integer VND, quantities, and monotonic sequence numbers    |
| Prisma/TypeScript domain | `bigint`                                                                |
| JSON/OpenAPI             | Base-10 decimal `string`                                                |
| React clients            | Keep as `string`; parse with `BigInt` only for exact integer arithmetic |

Examples:

```json
{
  "totalVnd": "1250000",
  "openingCashVnd": "3000000",
  "cashVarianceVnd": "-50000",
  "sequenceNo": "1844674407370955"
}
```

Never serialize a database `bigint` with `Number(value)`. Response DTO mappers perform the intended conversion, and a global NestJS/Fastify serializer or interceptor is the last-resort guard against an unhandled `bigint`. PostgreSQL `numeric`/Prisma `Decimal` is serialized as an exact decimal string as well.

### Acceptance tests

- A response containing native `bigint` never reaches Fastify's JSON serializer unconverted.
- Positive, zero, and signed integer-string patterns match their OpenAPI schemas.
- A value greater than `Number.MAX_SAFE_INTEGER` survives database → Prisma → API → client validation without losing a digit.
- Generated API clients expose the fields as `string`, not `number`.

## 3. Transaction lock discipline

### Global acquisition order

Every multi-row command uses the same hierarchy:

1. Idempotency record.
2. Open shift.
3. Rooms by UUID ascending.
4. Billing roots and sessions by UUID ascending.
5. Usage segments, session items, and session stock balances by stable key.
6. Global stock balances by `(product_id, location)`.

Representative room lock:

```sql
SELECT id
FROM rooms
WHERE id = ANY($1::uuid[])
ORDER BY id ASC
FOR UPDATE;
```

Transfer, merge, checkout, payment, item adjustment, and shift closure must not invent a different order. Sorting UUIDs substantially reduces deadlock risk; it does not guarantee deadlock impossibility.

Retry only PostgreSQL `40P01` and `40001`, at most three attempts with bounded jitter. The command's idempotency key must be reused across retries. Do not perform network calls, print receipts, or publish SSE while holding row locks. Persist the outbox event inside the transaction and publish after commit.

### Concurrency acceptance tests

- Two concurrent attempts to open the same room yield exactly one success.
- Concurrent transfer into the same target room yields exactly one success.
- Transfer versus payment cannot produce two occupied rooms or an invoice with an open session.
- Merge requests with reversed input order acquire locks in the same database order.
- Retried commands return the same committed response and do not duplicate invoices, movements, or events.

## 4. Caddy and SSE streaming

### API behavior

Endpoint: `/api/v1/events/stream`

```http
Content-Type: text/event-stream
Cache-Control: no-cache, no-transform
Connection: keep-alive
```

The server emits a comment heartbeat every 15–30 seconds, supports `Last-Event-ID`, uses the outbox sequence decimal string as SSE `id`, and guarantees at-least-once delivery. Clients deduplicate with stable `eventId` and resume from the last processed sequence.

Phase 1 events cover room, session, shift, and inventory changes. Booking notifications remain deferred with the public website.

### Caddy baseline

```caddyfile
handle /api/v1/events/stream {
    reverse_proxy api:3001 {
        flush_interval -1
    }
}

handle /api/* {
    reverse_proxy api:3001
}
```

`X-Accel-Buffering: no` is Nginx-specific and must not be treated as the Caddy control. Do not enable response buffering or compression transformations that delay SSE chunks.

### Streaming acceptance tests

- The first event reaches the client without waiting for the proxy buffer to fill.
- An idle connection remains healthy across multiple heartbeat intervals.
- Reconnect with `Last-Event-ID` resumes without silently skipping committed outbox events.
- Duplicate delivery does not duplicate client-visible actions.
- A normal REST route retains ordinary proxy behavior.

## 5. Definition of done before business-service implementation

- Database design and OpenAPI contain the same bigint-as-string contract.
- No OpenAPI schema uses `format: int64`.
- Transfer, merge, and payment use the single global lock hierarchy.
- Custom DDL is committed inside a Prisma-managed migration.
- Database negative tests cover all partial indexes and immutable triggers.
- Serializer integration tests cover `bigint` and `Decimal` exactly.
- Caddy SSE smoke test proves low-latency streaming and reconnect behavior.
- OpenAPI lint passes with no broken references or duplicate operation IDs.
- Every operation has an explicit public/protected classification; every protected operation has `x-roles`.
- `docs/api-contract.md` maps every OpenAPI operation without inventing fields, errors, permissions, or implementation status.
- Internal v1 still contains no booking/public endpoints, VOID/refund/reversal, or session cancellation.
