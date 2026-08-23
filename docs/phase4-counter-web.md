# Phase 4 Counter Web

## Status and scope

`COUNTER_WEB_IMPLEMENTATION: IMPLEMENTED`

The production internal SPA implements the frozen `CASHIER` and `OWNER` contract without adding VAT, discount, VOID, refund, reversal, cancellation, public booking, fake APIs, or mock production data. Backend authorization and PostgreSQL invariants remain authoritative. The four Phase 3.1 corrective commits immediately preceding this work are preserved unchanged.

Browser visual/manual acceptance is `NOT_AVAILABLE` because the execution environment exposed no browser backend. API, PostgreSQL, Caddy, built asset, and SSE acceptance were run against the real Full Compose stack. Visual/UAT sign-off remains an explicit Phase 5 item.

## Production architecture

| Concern                  | Implementation                                           | Evidence boundary                                                                         |
| ------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Typed API                | `src/lib/api.ts`, generated `@karaoke/api-client` schema | Same-origin `/api/v1`; no handwritten response contract                                   |
| Session and role routing | `src/auth/*`, `src/app.tsx`                              | Cookie session; distinct OWNER/CASHIER route trees; Cashier-only shift gate               |
| Command safety           | `src/lib/api.ts` and command callers                     | CSRF, UUID idempotency key, optimistic `If-Match`                                         |
| Exact values             | `src/lib/format.ts`, API schema types                    | VND, BigInt identity, quantity and Decimal strings are never coerced to `number`          |
| Server state             | TanStack Query pages                                     | Loading, empty, Problem Details, conflict and invalidation states                         |
| Live state               | `src/events/*`                                           | Authenticated fetch stream, decimal `Last-Event-ID`, bounded reconnect, UUID event dedupe |
| Runtime                  | `compose.yml`, `docker/counter-web/Dockerfile`, Caddy    | Node 24.19.0 build; same-origin Counter Web and `/api/*` proxy                            |

## Route, component, and API map

| Route                                                       | Component                                    | Role          | Main API operations                                                               |
| ----------------------------------------------------------- | -------------------------------------------- | ------------- | --------------------------------------------------------------------------------- |
| `/login`                                                    | `LoginPage`                                  | Anonymous     | login/current session                                                             |
| `/open-shift`                                               | `OpenShiftPage`                              | CASHIER       | open shift                                                                        |
| `/rooms`                                                    | `RoomMapPage`                                | CASHIER       | room map, open room, cleaning completion                                          |
| `/sessions/:sessionId`                                      | `SessionPage`                                | CASHIER       | detail, item reconciliation, estimate, checkout, transfer, merge                  |
| `/sessions/:sessionId/checkout`                             | `CheckoutPage`                               | CASHIER       | repeated checkout, effective-time adjustment, CASH/BANK_TRANSFER, confirm payment |
| `/shift`                                                    | `CurrentShiftPage`                           | CASHIER       | current shift, opening cash, close preview/reconciliation, close                  |
| `/invoices`, `/invoices/:invoiceId`                         | `InvoicesPage`, `InvoiceDetailPage`          | CASHIER       | paid invoice reads and reprint                                                    |
| `/inventory`                                                | `InventoryPage`                              | CASHIER       | read-only balances                                                                |
| `/owner`, `/owner/operations`, `/owner/sessions/:sessionId` | `OwnerDashboardPage`, shared read-only pages | OWNER         | bootstrap, reports, room/session monitoring                                       |
| `/owner/shifts`, `/owner/invoices/*`                        | owner/shared read-only pages                 | OWNER         | shift and paid invoice history/reprint                                            |
| `/owner/staff`                                              | `OwnerStaffPage`                             | OWNER         | create, soft-disable/reactivate, reset password                                   |
| `/owner/rooms`                                              | `OwnerRoomsPage`                             | OWNER         | create/edit/soft-disable, maintenance, default products                           |
| `/owner/catalog`                                            | `OwnerCatalogPage`                           | OWNER         | category/unit/product create and soft-disable/reactivate                          |
| `/owner/inventory`                                          | `OwnerInventoryPage`                         | OWNER         | balances, purchase, signed adjustment, movement ledger                            |
| `/owner/surcharges`, `/owner/features`                      | Owner settings pages                         | OWNER         | surcharge and feature-flag administration                                         |
| `/owner/reports`, `/owner/audit`                            | `OwnerReportsPage`, `OwnerAuditPage`         | OWNER         | revenue/inventory reports and audit log                                           |
| `/account`                                                  | `AccountPage`                                | OWNER/CASHIER | change password and logout                                                        |

## Runtime acceptance record

The Full Compose acceptance exercised real PostgreSQL 18 and the API through `http://counter.localhost:8080/api/v1`:

- CASH flow: open shift/room, item add and unused reconciliation, estimate, transfer, merge, checkout twice with stable original timestamp, time adjustment, CASH payment, invoice read/reprint, cleaning, preview, and close.
- BANK_TRANSFER flow: checkout/payment, cleaning, revenue reconciliation excluding transfer revenue from theoretical cash, and close.
- Owner flow: cashier creation/password reset/soft-disable boundary, room/default configuration, catalogue activation, surcharge and feature flags, purchase/signed stocktake, reports, movement history, and audit reads.
- Auth boundary: session cookies, CSRF, allowed/denied CORS origins, CASHIER rejection from OWNER endpoints, and security headers.
- SSE: authenticated replay, heartbeat through Caddy, post-connect live delivery, decimal outbox sequence cursor, and stable client event deduplication.
- Production image: Node 24.19.0 Counter build, SPA fallback for deep routes, same-origin health proxy, and a bundle scan with no absolute localhost API or mock-data marker.
- Final DB state after acceptance: no open shift, no active room session, no session-allocated stock, and all five feature flags disabled.

Exact command results and commit hashes belong in the delivery report for the working tree/commit being reviewed; this file records stable implementation scope rather than transient hashes.

## Deferred and out of scope

- Browser visual/manual acceptance: `NOT_AVAILABLE`; required during Phase 5 UAT.
- Forced password-change UI: `DEFERRED` because the frozen OpenAPI exposes no corresponding state.
- Offline mutation, public booking/API, VAT, discounts, VOID, refunds, reversals, cancellation, mixed payments, and kitchen/bar workflows: `OUT_OF_SCOPE`.
