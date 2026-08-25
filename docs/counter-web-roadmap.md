# Backend + Counter Web V1 roadmap

## Current delivery summary

| Phase | Scope                                     | Status               | Progress | Evidence                                                                                                                                                                          | Remaining gate                                                         | Next action                                      |
| ----- | ----------------------------------------- | -------------------- | -------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| 0     | Platform bootstrap                        | IMPLEMENTED, TESTED  |     100% | Node/pnpm, Compose, PostgreSQL, Caddy and CI history                                                                                                                              | None for this scope                                                    | Maintain baseline                                |
| 1     | Business and technical contracts          | CONTRACTED           |     100% | Canonical PDF, database design, OpenAPI, production baseline and DBML                                                                                                             | Contract change control                                                | Do not alter frozen semantics silently           |
| 2     | Database/backend foundation               | IMPLEMENTED, TESTED  |     100% | Clean migration/seed, PostgreSQL invariants, exact values, reliability primitives and SSE foundation                                                                              | None for accepted foundation                                           | Reuse the reviewed migration                     |
| 2.5   | Internal contract freeze and UX/UI design | CONTRACTED, DESIGNED |     100% | 61-operation OpenAPI boundary and Cashier/Owner UX handoff                                                                                                                        | None for frozen internal V1                                            | Treat design as visual/functional input only     |
| 3     | Core internal backend                     | IMPLEMENTED, TESTED  |     100% | 61/61 operation conformance, generated client, PostgreSQL flows and HTTP/SSE acceptance                                                                                           | Full integration rerun on final HEAD                                   | Run the existing opt-in suite once               |
| 3.1   | Corrective backend acceptance             | IMPLEMENTED, TESTED  |     100% | Auth/RBAC, status/filter/pagination, transaction locks, checkout, cleaning, merge, signed stocktake and SSE evidence                                                              | Revalidation after frontend/CORS changes                               | Preserve the four corrective commits             |
| 4     | Counter Web production implementation     | IMPLEMENTED          |      96% | Production React routes, cookie/CSRF, role guards, Cashier/Owner workflows, exact values, server invoice search, movement audit detail, export-aligned tokens and API integration | Browser visual/manual UAT                                              | Run browser journey and responsive checks        |
| 5     | Counter Web browser UAT and stabilization | PARTIAL              |      15% | Static Figma export scan, docs consolidation and targeted type/lint/build checks; browser backend is unavailable                                                                  | Browser console/Network, visual, responsive and accessibility evidence | Run UAT in an environment with a browser backend |
| 6     | Production readiness and pilot            | DEFERRED             |       0% | Depends on Phase 5 acceptance                                                                                                                                                     | TLS/domain, secrets, backup/restore, runbook and pilot gates           | Start only after Counter Web V1 acceptance       |

`COUNTER V1 CODE: approximately 96%` and `VERIFIED ACCEPTANCE: partial` are separate measurements. Static implementation and contract checks cover the approved Phase 5 extensions; browser visual/UAT remains blocked in this environment. Figma parity is documented as static reference alignment, not pixel acceptance.

## Phase 2 and Phase 3 evidence retained from completed work

- The reviewed Prisma foundation contains 27 models, 17 enums, the committed internal migration, cross-row guards, exact BigInt/Decimal serialization, idempotency/retry/lock/outbox primitives, and authenticated replayable SSE.
- The frozen internal API covers all 61 OpenAPI operations with explicit role authority, cookie sessions, CSRF, Problem Details, optimistic versions, idempotency, transactions, audit/outbox effects, reports, settings, and the generated API client.
- Phase 3.1 corrective work is preserved in commits `9f602f2`, `cf60c51`, `c2f2209`, and `b3bebed`. A final opt-in integration rerun is still required after the later frontend/Compose origin changes; no test source is to be added or edited.
- A low Prisma `pg` upstream deprecation warning remains documented. It is not a known functional failure and must not be hidden by changing the contract.

## Phase 4 implementation boundary

Production implementation is in `apps/counter-web` and uses the generated client. OWNER and CASHIER route trees are separate; OWNER never inherits Cashier commands. The backend remains authoritative for money, stock, shift, invoice, session, and authorization rules.

Implemented route groups:

- Authentication and account: `/login`, `/account`.
- Cashier: `/open-shift`, `/rooms`, `/sessions/:sessionId`, `/sessions/:sessionId/checkout`, `/shift`, `/invoices/*`, `/inventory`.
- Owner monitoring: `/owner`, `/owner/operations`, `/owner/sessions/:sessionId`, `/owner/shifts`, `/owner/invoices/*`.
- Owner management: `/owner/staff`, `/owner/rooms`, `/owner/catalog`, `/owner/inventory`, `/owner/surcharges`, `/owner/features`, `/owner/reports`, `/owner/audit`.

The client uses same-origin `/api/v1`, cookie authentication, CSRF headers, `Idempotency-Key`, `If-Match`, exact string formatting, Problem Details mapping, authenticated SSE reconnect with decimal `Last-Event-ID`, and stable UUID event deduplication. No browser storage contains bearer credentials.

Approved Phase 5 read extensions:

- `GET /invoices?query=` performs server-side invoice-code or exact invoice-number search while retaining date/payment/cursor/limit semantics.
- `GET /inventory/movements` exposes persisted request, actor, invoice/session and before/after balance references as exact strings to OWNER.
- No migration was added: all movement audit columns already exist in `inventory_movements`.
- Session cashier metadata remains `DEFERRED`; `room_sessions` has no authoritative opened-by actor.
- Low-stock alerts remain `DEFERRED`; zero stock is shown separately and no threshold is invented.

## Phase 4 runtime evidence

Previous Full Compose runtime evidence has exercised:

- CASH and BANK_TRANSFER journeys from shift/open room through checkout, payment, invoice/reprint, cleaning and shift close.
- Transfer and merge while preserving the same session and allocated stock.
- Repeated checkout with immutable original timestamp and valid time adjustment.
- Owner staff, rooms/defaults, catalogue, inventory, surcharge, feature flag, report and audit flows.
- Cookie/CSRF, CORS allow/deny, role rejection, security headers and same-origin Caddy proxy.
- Direct and Caddy SSE replay, heartbeat, flush behavior and later-event cursor handling.
- Final clean runtime state: no open shift, no active session, no session stock allocation and all five feature flags disabled.

## Phase 5 browser/UAT checklist

This is the next active acceptance boundary, not a reason to invent test code:

1. Run Counter Web through Caddy with the API on the same origin.
2. Complete the Cashier journey: login, opening-shift gate, open room, item reconciliation, estimate, transfer, merge, checkout replay, time adjustment, CASH, BANK_TRANSFER, invoice/reprint, cleaning and shift close.
3. Complete the Owner journey: monitoring, staff, room/defaults, catalogue, inventory, surcharge, feature flags, reports, audit and account/logout.
4. Verify anonymous/expired/revoked/inactive/locked sessions, CASHIER-to-OWNER denial, Owner bypass of the Cashier opening-shift gate, CSRF and cookie attributes.
5. Inspect browser Console and Network for uncaught errors, wrong-origin calls, mock calls, duplicate mutations and Problem Details behavior.
6. Verify SSE live update, reconnect, cursor, dedupe and connected/reconnecting/offline UI states.
7. Compare desktop, small laptop and landscape tablet layouts; check keyboard focus, labels, dialog focus, disabled/loading buttons, contrast and touch targets.
8. Record P0/P1/P2/P3 defects and update this roadmap. Do not claim 100% until browser evidence and the existing integration suite are complete. Current browser status is `NOT_AVAILABLE`.

## Explicit exclusions

Public booking/API, promotion/discount, VAT, tips, mixed payment, VOID, refund, reversal, session cancellation, offline mutation, kitchen/bar workflows, multi-location support, and deployment are outside this V1 roadmap.
