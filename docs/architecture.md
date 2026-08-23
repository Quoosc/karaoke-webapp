# Karaoke Webapp architecture

## Current status and scope

Karaoke Webapp is a TypeScript-strict pnpm monorepo and modular monolith backed by PostgreSQL. Backend + Counter Web V1 is the active delivery target. The internal API and Counter Web production implementation are `IMPLEMENTED`; API/runtime acceptance is substantially verified. Browser visual UAT is `BLOCKED` until a browser backend is available. Public Web remains a placeholder and is `DEFERRED`.

Deployable surfaces:

- `api`: NestJS/Fastify REST, Swagger, health, authentication, authorization, database access and internal business modules.
- `counter-web`: Vite/React internal SPA for `OWNER` and `CASHIER`, served through Caddy with same-origin `/api/v1` and SSE.
- `public-web`: Next.js placeholder for a future public product; it is not part of the current implementation.

Shared packages remain small and purposeful: `contracts` for genuinely shared types, `api-client` for generated OpenAPI transport, `ui` for neutral primitives, and `config` for technical configuration.

## Backend authority and boundaries

The backend is authoritative for money, inventory, shifts, invoices, room/session lifecycle, business dates, transaction ordering, and authorization. Frontends render server state and submit contract-defined commands; they do not recalculate totals, mutate stock, choose roles, or implement lock ordering.

Internal modules include auth, users, operations, shifts, rooms, sessions, billing, invoices, catalog, inventory, reports, settings, events and audit. Their current production implementation is tracked in [counter-web-roadmap.md](counter-web-roadmap.md), while the API boundary is owned by [openapi-v1.yaml](openapi-v1.yaml) and [api-contract.md](api-contract.md).

OWNER is administrative/supervisory and does not inherit CASHIER shift, room, payment, or other operational commands. Explicit OpenAPI `x-roles` and backend session state are the only authorization authority.

## Database and consistency

- VND money uses PostgreSQL `BIGINT` or exact `NUMERIC`; JavaScript `number` is not used for money, identity, quantity, or event sequence values.
- Raw calculation snapshots use exact `numeric(20,6)` where the canonical design requires fractions.
- Business timestamps use `TIMESTAMPTZ`; business dates come from the open shift and do not change at midnight.
- PostgreSQL constraints/triggers enforce cross-row invariants. Migrations are reviewed and deployed with `prisma migrate deploy`; production never uses schema auto-sync.
- Payment, inventory, transfer, merge, checkout, cleaning, and shift close are authoritative transactions. PAID invoices and children are immutable.
- There is no VOID, refund, reversal, or session-cancellation entity/status.
- Global lock order is **Idempotency -> Open Shift -> Rooms (UUID ASC) -> Billing roots/Sessions (UUID ASC) -> children -> global stock**.
- `MAIN_STOCK` and `LOOSE_STOCK` are global balances; `ROOM_ALLOCATED` is held by the original session. Transfer and merge preserve the same session and allocated stock.

## Authentication and live state

Authentication uses a backend session cookie and CSRF protection; the Counter Web does not store bearer tokens. Security headers and CORS allowlisting are configured at the API, and Caddy proxies `counter.localhost:8080/api/*` to the API. `/api/v1/events/stream` is authenticated, replayable by decimal `Last-Event-ID`, flushed without proxy buffering, and emits stable event UUIDs. The Counter Web reconnects and deduplicates client-visible event IDs, but financial state always comes from authoritative refetches.

## Frontend boundary

Counter Web has separate OWNER/CASHIER route trees, a Cashier-only opening-shift gate, exact string formatting, Problem Details mapping, loading/empty/error/conflict states, and the production workflows listed in the Counter roadmap. Figma/Galileo exports are visual references only and never define API, database, authorization, or calculations.

## Deployment boundary

PostgreSQL 18 is the primary data store. Default Compose starts PostgreSQL; the `full` profile adds API, both web apps, and Caddy. Caddy serves Public Web on `localhost`, Counter Web on `counter.localhost`, and proxies same-origin `/api/*` to the API. Future production work must remove public PostgreSQL exposure, externalize secrets, and complete TLS/domain, backup/restore, monitoring and recovery gates. No deployment is performed by the current roadmap task.
