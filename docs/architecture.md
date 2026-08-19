# Karaoke Webapp architecture

## Current status and scope

This repository is a modular monolith backed by PostgreSQL. Phase 0 and the reviewed Phase 2 foundation are `IMPLEMENTED`/`TESTED`; Phase 1 is `CONTRACTED`. Phase 2.5 freezes the internal API/role contract and records Cashier/Owner functional design; full business use cases remain Phase 3 work. Counter Web is still a Vite/React technical scaffold. The UX/UI documents are `DESIGNED` input, not implemented source UI.

The deployable surfaces are:

- `api`: NestJS/Fastify REST, Swagger, health, database access, security wiring, and foundation modules.
- `counter-web`: internal React SPA for `OWNER` and `CASHIER`; no SSR requirement.
- `public-web`: Next.js App Router placeholder for future public content and SEO.

Shared packages stay small and purposeful. `contracts` contains only genuinely shared types, `api-client` is a minimal transport boundary, `ui` contains neutral primitives, and `config` contains technical configuration.

## Backend boundaries

Foundation modules currently present under `apps/api/src/modules/` are `auth`, `users`, `shifts`, `rooms`, `sessions`, `billing`, `invoices`, `catalog`, `inventory`, `reports`, `settings`, `events`, `audit`, `config`, and `infrastructure`. Their presence establishes boundaries and foundation wiring; it does not mean that every business command is implemented.

The backend is authoritative for money, inventory, shifts, invoices, room/session state, and authorization. Frontends render server state and submit API commands. They must not reimplement monetary calculations, inventory transitions, lock ordering, or authorization rules.

The next vertical slices are full authentication, staff/cashier management, shifts, rooms, sessions, catalog, inventory, checkout/payment, invoices, and reports. OWNER is administrative/supervisory and does not inherit CASHIER shift/room/payment commands; frozen OpenAPI `x-roles` values are authoritative. Public booking remains deferred. New layers are introduced only when a real use case needs them.

## Database and consistency

- VND money uses PostgreSQL `BIGINT` or exact `NUMERIC`; JavaScript `number` is not a safe representation for identity or money values.
- Raw calculation snapshots use `numeric(20,6)` where the canonical design requires fractions.
- Business timestamps use `TIMESTAMPTZ`; business dates use PostgreSQL `date` copied from the open shift.
- JSONB is reserved for audit, metadata, and outbox payloads; structured operational data has columns and relations.
- PostgreSQL constraints and triggers are the final invariant layer. Migrations are reviewed and deployed with `prisma migrate deploy`; production does not use schema auto-sync.
- Payment, inventory, room transfer, merge, and shift close are intended to be atomic transactions when their business commands are implemented.
- A `PAID` invoice and all invoice children are immutable. There is no VOID, refund, reversal, or session-cancellation entity/status.

The global lock order is fixed by the canonical database design: **Idempotency -> Open Shift -> Rooms (UUID ASC) -> Billing roots/Sessions (UUID ASC) -> children -> global stock**. This order is a reliability contract, not a frontend concern.

Inventory locations remain distinct: `MAIN_STOCK` and `LOOSE_STOCK` are global balances, while `ROOM_ALLOCATED` is held per original session. Transfer and merge preserve the same session/allocated stock and must not subtract stock twice.

## Authentication and security status

Phase 2 provides session lookup for SSE, Argon2id hashing in the bootstrap seed, security headers, CORS allowlisting, CSRF/header configuration, and log redaction. Full login, current-user, logout, password-change, cashier-management, and reset-password use cases are not complete. Do not describe the foundation as a complete authentication module.

## Frontend boundary

Counter Web is the internal operations surface for a single venue with fewer than ten rooms. Cashier and Owner functional UI is `DESIGNED`, while production React is not `IMPLEMENTED`. Figma/Galileo/exported code is a Phase 4 visual reference only and must not be read as Phase 3 backend authority. Phase 4 production UI is coded cleanly in `apps/counter-web` against the frozen OpenAPI contract. Public booking and public API remain excluded.

## Deployment

PostgreSQL 18 is the primary data store. Default Compose starts only PostgreSQL; the `full` profile adds API, both web apps, and Caddy. Caddy serves Counter Web on `counter.localhost`, Public Web on `localhost`, and proxies same-origin `/api/*` to the API. A future production configuration must remove the public PostgreSQL port, keep secrets outside the repository, and complete TLS/domain hardening.
