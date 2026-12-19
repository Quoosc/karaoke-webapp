# Internal API contract implementation guide

`docs/openapi-v1.yaml` is the machine-readable canonical HTTP and SSE contract. This document explains that contract,
maps it to the database and implementation, and gives humans and AI a safe reading path. If the two files differ,
OpenAPI is authoritative for the HTTP boundary. This guide must never define a new endpoint, field, schema, role, state,
error code, or business rule by itself.

## 1. Scope and exclusions

The frozen v1 contract covers the internal application for one karaoke venue with roles `OWNER` and `CASHIER`. It
contracts authentication, operational reads, shift/room/session commands, immutable paid invoices, catalog and
inventory administration, reports, settings, audit, and authenticated SSE.

The following remain `DEFERRED` or `OUT_OF_SCOPE`: public booking/API/lookup, OTP/CAPTCHA, booking notifications,
`CANCELLED` sessions, VOID/refund/reversal, draft invoices, VAT, tips, mixed payment, manual discount outside the
existing disabled feature flag, avatar/email/phone fields, branches, work schedules, and offline mutation.

The v3.3.1 PDF appendix supersedes older text in the main PDF. In particular, the older `CANCELLED` row is not part of
the frozen contract: a session has only `ACTIVE` and `COMPLETED`.

## 2. Source hierarchy

1. The binding v3.3.1 appendix in `Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf`.
2. `database-design-v1.md` for relational invariants and transaction rules.
3. `openapi-v1.yaml` for the HTTP/SSE boundary.
4. `production-readiness-baseline-v1.md` for platform acceptance.
5. Prisma schema and the committed migration as implementation evidence.
6. Architecture, development, phase, and roadmap documents.
7. UX/UI Markdown as design and traceability evidence only.
8. DBML as visualization only; generated DBML SQL is never migration authority.

Figma, Galileo, and exported design/code are visual references for Phase 4. They are not business, API, database, or
authorization sources and must not be read as Phase 3 implementation instructions.

## 3. Authentication, session, and CSRF

- `POST /auth/login` is the only public operation. It uses `security: []` and `x-public: true`.
- Every other operation inherits the `karaoke_session` HttpOnly cookie and declares `x-roles` explicitly.
- The backend derives the role from the authenticated user/session. A UI role selector cannot create or elevate
  authority.
- An auth session stores only a token hash. Revoked/expired sessions and inactive/locked users are rejected.
- Login and `GET /auth/me` return `AuthSession`, including the application `csrfToken`.
- Authenticated unsafe methods require a same-origin `Origin`, the session cookie, and `X-CSRF-Token`; the CSRF token
  is never persisted in local storage.
- Production cookies are `Secure`, `HttpOnly`, and `SameSite=Strict`.
- Normal password change remains contracted. Forced password change is `DEFERRED`: no `mustChangePassword` or similar
  field may be invented from UX text alone.
- An operational `CASHIER` cannot log out while the current shift is open. An `OWNER` is not treated as the shift
  operator and does not inherit that operational responsibility.

## 4. Exact serialization

| Domain value      | Storage/source                   | JSON contract                                                                          |
| ----------------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| VND money         | PostgreSQL `bigint`              | Base-10 string; non-negative unless the named domain explicitly permits signed values. |
| Identity/sequence | PostgreSQL identity `bigint`     | Positive base-10 string, never JavaScript `number`.                                    |
| Quantity          | PostgreSQL `bigint`              | Base-10 string with the sign/domain defined by the schema.                             |
| Raw money         | Prisma Decimal / `numeric(20,6)` | Exact decimal string with at most six fractional digits.                               |
| Cash variance     | PostgreSQL `bigint`              | Signed base-10 string, calculated as actual minus theoretical cash.                    |
| UUID              | PostgreSQL UUID                  | Canonical UUID string.                                                                 |

Clients must not use `Number(bigintValue)`, perform floating-point money arithmetic, or round each line item. The server
calculates raw room/item/surcharge totals exactly and rounds upward once to the final 1,000 VND.

## 5. Problem Details

Errors use `application/problem+json` and the OpenAPI `Problem` schema. Required fields are `type`, `title`, `status`,
`code`, and `traceId`; optional field-level errors and current-version metadata are defined by OpenAPI. An
implementation may use only codes listed in OpenAPI `x-error-codes` until the contract is deliberately revised.

The standard mappings are `401` unauthenticated/expired, `403` authenticated but unauthorized, `404` missing resource,
`409` state/idempotency conflict, `412` stale `If-Match`, `422` input/domain validation, `423` locked account, and `429`
rate limited. Hiding a UI control is not authorization; stale or crafted requests still receive server Problem Details.

## 6. Idempotency

`Idempotency-Key` is required exactly on operations that reference the shared OpenAPI parameter. Its database scope is
the authenticated user. Within that scope:

- same key and same request hash returns the stored response;
- same key and a different hash returns `IDEMPOTENCY_KEY_REUSED`;
- an unfinished command returns `REQUEST_IN_PROGRESS`;
- PostgreSQL retry reuses the same key and is limited to `40P01`/`40001`, three attempts, bounded random jitter.

Login/logout use the session lifecycle instead of the authenticated-user idempotency table. Shift-close preview is
read-only. Event cursor update is naturally monotonic per user. Estimate persists a quote and therefore declares an
`Idempotency-Key`.

## 7. Optimistic concurrency and version

Mutable aggregate representations carry a positive `version` and return a strong ETag such as `"7"`. Operations that
declare `If-Match` require that exact current ETag and return `VERSION_MISMATCH`/HTTP 412 when stale. Commands without
`If-Match` still lock and recheck authoritative state inside their transaction; clients may not add version fields that
OpenAPI does not declare.

Master data is soft-disabled through the contracted active/state fields. No internal v1 operation hard-deletes
business history, paid invoices, closed shifts, movements, prints, outbox records, or audit logs.

## 8. Transaction and global lock order

Commands use one transaction and acquire locks in this global order:

1. idempotency record;
2. single open shift;
3. rooms sorted by UUID ascending;
4. billing roots/sessions sorted by UUID ascending;
5. segments, items, session stock, and other children;
6. global stock by product/location.

Invoice/payment, stock movements, audit, and outbox writes commit atomically. No SSE publish, network call, or receipt
print occurs while database locks are held. The outbox event is inserted in the aggregate transaction and published
only after commit.

## 9. OWNER/CASHIER permission model

`OWNER` is an administrative/supervisory role, not a superset of operational commands. `CASHIER` is the shift and room
operator. The machine-readable authority for every operation is its OpenAPI `x-roles` value.

| Capability                                                             | OWNER                              | CASHIER                                      |
| ---------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------- |
| Login/current account/change own password                              | Yes                                | Yes                                          |
| Operational bootstrap/current shift/room map                           | Read                               | Read and operate                             |
| Open shift/opening cash/preview-close/close                            | No                                 | Yes                                          |
| Open room, item commands, estimate, checkout, transfer, merge, payment | Session read only where contracted | Yes                                          |
| Invoice list/detail                                                    | Read                               | Read                                         |
| Invoice print/reprint                                                  | No                                 | Yes                                          |
| Complete cleaning                                                      | No                                 | Yes                                          |
| User, room configuration, catalog, pricing, settings                   | Administer                         | Read catalog/room data needed for operations |
| Inventory balances                                                     | Read                               | Read                                         |
| Purchase, stocktake/adjustment, movement ledger                        | Administer                         | No                                           |
| Reports/audit/shift history                                            | Yes                                | No                                           |
| SSE/replay cursor                                                      | Yes                                | Yes                                          |

## 10. Module summary

| Module     | Contracted boundary                                       | Current implementation status |
| ---------- | --------------------------------------------------------- | ----------------------------- |
| Auth       | Login, current account, logout, change password           | `IMPLEMENTED`, `TESTED`       |
| Users      | OWNER cashier administration                              | `IMPLEMENTED`, `TESTED`       |
| Operations | Role-aware recovery/bootstrap state                       | `IMPLEMENTED`, `TESTED`       |
| Shifts     | Current/history/open/opening cash/close                   | `IMPLEMENTED`, `TESTED`       |
| Rooms      | Map, configuration, maintenance, cleaning                 | `IMPLEMENTED`, `TESTED`       |
| Sessions   | Open, items, estimate, checkout, transfer, merge, payment | `IMPLEMENTED`, `TESTED`       |
| Invoices   | Paid invoice reads and Cashier print/reprint              | `IMPLEMENTED`, `TESTED`       |
| Catalog    | Category/unit/product reads and OWNER writes              | `IMPLEMENTED`, `TESTED`       |
| Inventory  | Balance reads; OWNER purchases/adjustments/ledger         | `IMPLEMENTED`, `TESTED`       |
| Reports    | OWNER revenue and inventory reports                       | `IMPLEMENTED`, `TESTED`       |
| Settings   | OWNER feature flags and surcharge rules                   | `IMPLEMENTED`, `TESTED`       |
| Events     | Authenticated SSE and replay cursor                       | `IMPLEMENTED`, `TESTED`       |
| Audit      | OWNER audit reads                                         | `IMPLEMENTED`, `TESTED`       |

### Approved Phase 5 contract extensions

These are additive extensions to existing read operations; they do not introduce a new business command or migration.

- `GET /invoices` accepts optional `query`. The server performs a case-insensitive `invoiceCode` search or an exact
  positive `invoiceNo` match before applying the existing `paidAt DESC, id DESC` cursor ordering. The client must not
  filter a single page locally.
- `GET /inventory/movements` now exposes already-persisted audit references: `requestId`, optional invoice/session
  references, optional `actorUserId`, and signed before/after balance snapshots. All bigint values remain decimal
  strings. OWNER remains the only role allowed to read this ledger.
- Session Cashier metadata remains `DEFERRED`: `room_sessions` has no authoritative opened-by user field, so the
  current viewer must never be presented as the session cashier.

## 11. Complete operation matrix

`I` means the shared `Idempotency-Key` is required. `V` means the shared `If-Match` header is required. `Read` means no
business mutation transaction. Status is evidence-based: an OpenAPI row alone is `CONTRACTED`, not `IMPLEMENTED`.

| Module     | Method | Path                                    | operationId              | Roles          | Idempotency | Preconditions                                      | Transaction/locks                                  | Main errors                                                               | Implementation status                                |
| ---------- | ------ | --------------------------------------- | ------------------------ | -------------- | ----------- | -------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| Auth       | POST   | `/auth/login`                           | `login`                  | PUBLIC         | No          | Valid active account                               | Auth session transaction                           | `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`                                   | IMPLEMENTED, TESTED                                  |
| Auth       | GET    | `/auth/me`                              | `getCurrentUser`         | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Auth       | POST   | `/auth/logout`                          | `logout`                 | OWNER, CASHIER | No          | Live session; Cashier has no open shift            | Session revoke                                     | `OPEN_SHIFT_LOGOUT_BLOCKED`                                               | IMPLEMENTED, TESTED                                  |
| Auth       | POST   | `/auth/change-password`                 | `changeOwnPassword`      | OWNER, CASHIER | I           | Current password valid                             | Idempotency; user/auth sessions                    | `AUTH_REQUIRED`, `IDEMPOTENCY_KEY_REUSED`                                 | IMPLEMENTED, TESTED                                  |
| Users      | GET    | `/users`                                | `listUsers`              | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Users      | POST   | `/users/cashiers`                       | `createCashier`          | OWNER          | I           | Unique username                                    | Idempotency; users                                 | `FORBIDDEN`, `CONCURRENT_MODIFICATION`                                    | IMPLEMENTED, TESTED                                  |
| Users      | PATCH  | `/users/{userId}`                       | `updateCashier`          | OWNER          | I, V        | Current version; preserve active OWNER             | Idempotency; user                                  | `VERSION_MISMATCH`, `FORBIDDEN`                                           | IMPLEMENTED, TESTED                                  |
| Users      | POST   | `/users/{userId}/reset-password`        | `resetCashierPassword`   | OWNER          | I           | Target Cashier exists                              | Idempotency; user/auth sessions                    | `FORBIDDEN`, `CONCURRENT_MODIFICATION`                                    | IMPLEMENTED, TESTED                                  |
| Operations | GET    | `/operations/bootstrap`                 | `getOperationsBootstrap` | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Shifts     | GET    | `/shifts/current`                       | `getCurrentShift`        | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Shifts     | GET    | `/shifts`                               | `listShifts`             | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Shifts     | POST   | `/shifts`                               | `openShift`              | CASHIER        | I           | No open shift                                      | Idempotency; open-shift guard                      | `SHIFT_ALREADY_OPEN`, `FORBIDDEN`                                         | IMPLEMENTED, TESTED                                  |
| Shifts     | POST   | `/shifts/current/preview-close`         | `previewShiftClose`      | CASHIER        | No          | Open shift                                         | Read/authoritative aggregation                     | `SHIFT_NOT_OPEN`, `ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE`                     | IMPLEMENTED, TESTED                                  |
| Shifts     | PATCH  | `/shifts/current/opening-cash`          | `updateOpeningCash`      | CASHIER        | I, V        | Open shift; no paid invoice                        | Idempotency; open shift                            | `OPENING_CASH_LOCKED`, `VERSION_MISMATCH`                                 | IMPLEMENTED, TESTED                                  |
| Shifts     | POST   | `/shifts/current/close`                 | `closeShift`             | CASHIER        | I           | Open shift; no active session/checkout             | Idempotency; open shift; optional preview token    | `SHIFT_NOT_OPEN`, `ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE`, `VERSION_MISMATCH` | IMPLEMENTED, TESTED                                  |
| Shifts     | GET    | `/shifts/{shiftId}`                     | `getShift`               | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Rooms      | GET    | `/rooms/map`                            | `getRoomMap`             | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Rooms      | GET    | `/rooms`                                | `listRooms`              | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Rooms      | POST   | `/rooms`                                | `createRoom`             | OWNER          | I           | Unique name; valid rate                            | Idempotency; room                                  | `FORBIDDEN`, `CONCURRENT_MODIFICATION`                                    | IMPLEMENTED, TESTED                                  |
| Rooms      | GET    | `/rooms/{roomId}`                       | `getRoom`                | OWNER, CASHIER | No          | Room exists                                        | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Rooms      | PATCH  | `/rooms/{roomId}`                       | `updateRoom`             | OWNER          | I, V        | Current version; lifecycle valid                   | Idempotency; room                                  | `VERSION_MISMATCH`, `FORBIDDEN`                                           | IMPLEMENTED, TESTED                                  |
| Rooms      | POST   | `/rooms/{roomId}/maintenance`           | `setRoomMaintenance`     | OWNER          | I, V        | Room not in active use                             | Idempotency; room                                  | `ROOM_UNAVAILABLE`, `VERSION_MISMATCH`                                    | IMPLEMENTED, TESTED                                  |
| Rooms      | POST   | `/rooms/{roomId}/cleaning/complete`     | `completeCleaning`       | CASHIER        | I, V        | Room is CLEANING                                   | Idempotency; room                                  | `ROOM_NOT_AVAILABLE`, `VERSION_MISMATCH`                                  | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/open`                        | `openRoomSession`        | CASHIER        | I           | Open shift; AVAILABLE room                         | Idempotency; shift; room; stock                    | `SHIFT_NOT_OPEN`, `ROOM_UNAVAILABLE`, `INSUFFICIENT_STOCK`                | IMPLEMENTED, TESTED                                  |
| Sessions   | GET    | `/sessions/{sessionId}`                 | `getSession`             | OWNER, CASHIER | No          | Session exists                                     | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/items`           | `addSessionItem`         | CASHIER        | I, V        | ACTIVE/pre-PAID, including after checkout started  | Idempotency; session/item/stock; invalidate quote  | `SESSION_NOT_ACTIVE`, `INSUFFICIENT_STOCK`, `VERSION_MISMATCH`            | IMPLEMENTED, TESTED                                  |
| Sessions   | PATCH  | `/sessions/{sessionId}/items/{itemId}`  | `setSessionItemQuantity` | CASHIER        | I, V        | ACTIVE/pre-PAID; valid return disposition          | Idempotency; session/item/stock; invalidate quote  | `INVALID_RETURN_DISPOSITION`, `STOCK_BALANCE_WOULD_BE_NEGATIVE`           | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/estimate`        | `calculateEstimate`      | CASHIER        | I           | ACTIVE session                                     | Idempotency; session/quote                         | `SESSION_NOT_ACTIVE`, `CONCURRENT_MODIFICATION`                           | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/checkout`        | `startCheckout`          | CASHIER        | I, V        | ACTIVE; checkout pair unset or replay              | Idempotency; session/segments/current quote        | `SESSION_NOT_ACTIVE`, `VERSION_MISMATCH`                                  | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/time-adjustment` | `adjustSessionTime`      | CASHIER        | I, V        | Checkout started; pre-PAID; within 30 minutes      | Idempotency; root/segments/quote                   | `CHECKOUT_TIME_OUT_OF_RANGE`, `ALREADY_PAID`                              | IMPLEMENTED, TESTED                                  |
| Sessions   | PUT    | `/sessions/{sessionId}/payment-method`  | `selectPaymentMethod`    | CASHIER        | I, V        | ACTIVE; checkout started                           | Idempotency; root session                          | `CHECKOUT_NOT_STARTED`, `VERSION_MISMATCH`                                | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/transfer`        | `transferSession`        | CASHIER        | I, V        | ACTIVE; no checkout; target AVAILABLE              | Idempotency; shift; rooms UUID ASC; session        | `ROOM_UNAVAILABLE`, `CHECKOUT_ALREADY_STARTED`                            | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/merge`           | `mergeSessions`          | CASHIER        | I, V        | ACTIVE roots; no checkout; same surcharge snapshot | Idempotency; rooms/sessions UUID ASC               | `INVALID_MERGE_TARGET`, `SURCHARGE_SNAPSHOT_MISMATCH`                     | IMPLEMENTED, TESTED                                  |
| Sessions   | POST   | `/sessions/{sessionId}/payment`         | `confirmPayment`         | CASHIER        | I, V        | Checkout; selected method; total rechecked         | Full global lock order; invoice/stock/audit/outbox | `TOTAL_CHANGED`, `ALREADY_PAID`, `INSUFFICIENT_STOCK`                     | IMPLEMENTED, TESTED                                  |
| Invoices   | GET    | `/invoices`                             | `listInvoices`           | OWNER, CASHIER | No          | Live session; optional server-side `query` search  | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED; extension not separately runtime-tested |
| Invoices   | GET    | `/invoices/{invoiceId}`                 | `getInvoice`             | OWNER, CASHIER | No          | Paid invoice exists                                | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Invoices   | POST   | `/invoices/{invoiceId}/print`           | `recordInvoicePrint`     | CASHIER        | I           | Paid invoice exists                                | Idempotency; append-only print row                 | `FORBIDDEN`, `CONCURRENT_MODIFICATION`                                    | IMPLEMENTED, TESTED                                  |
| Catalog    | GET    | `/categories`                           | `listCategories`         | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Catalog    | POST   | `/categories`                           | `createCategory`         | OWNER          | I           | Unique name                                        | Idempotency; category                              | `FORBIDDEN`, `CONCURRENT_MODIFICATION`                                    | IMPLEMENTED, TESTED                                  |
| Catalog    | PATCH  | `/categories/{categoryId}`              | `updateCategory`         | OWNER          | I, V        | Current version                                    | Idempotency; category                              | `VERSION_MISMATCH`, `FORBIDDEN`                                           | IMPLEMENTED, TESTED                                  |
| Catalog    | GET    | `/units`                                | `listUnits`              | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Catalog    | POST   | `/units`                                | `createUnit`             | OWNER          | I           | Unique code                                        | Idempotency; unit                                  | `FORBIDDEN`, `CONCURRENT_MODIFICATION`                                    | IMPLEMENTED, TESTED                                  |
| Catalog    | PATCH  | `/units/{unitId}`                       | `updateUnit`             | OWNER          | I, V        | Current version                                    | Idempotency; unit                                  | `VERSION_MISMATCH`, `FORBIDDEN`                                           | IMPLEMENTED, TESTED                                  |
| Catalog    | GET    | `/products`                             | `listProducts`           | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Catalog    | POST   | `/products`                             | `createProduct`          | OWNER          | I           | Valid units; unique SKU                            | Idempotency; product/unit rows                     | `INVALID_PRODUCT_UNIT`, `CONCURRENT_MODIFICATION`                         | IMPLEMENTED, TESTED                                  |
| Catalog    | GET    | `/products/{productId}`                 | `getProduct`             | OWNER, CASHIER | No          | Product exists                                     | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Catalog    | PATCH  | `/products/{productId}`                 | `updateProduct`          | OWNER          | I, V        | Current version; valid soft-disable                | Idempotency; product/unit rows                     | `VERSION_MISMATCH`, `INVALID_PRODUCT_UNIT`                                | IMPLEMENTED, TESTED                                  |
| Inventory  | GET    | `/inventory/balances`                   | `listInventoryBalances`  | OWNER, CASHIER | No          | Live session                                       | Read                                               | `AUTH_REQUIRED`                                                           | IMPLEMENTED, TESTED                                  |
| Inventory  | POST   | `/inventory/purchases`                  | `recordPurchaseIn`       | OWNER          | I           | Valid product unit and reason                      | Idempotency; global stock; movement                | `INVALID_PRODUCT_UNIT`, `FORBIDDEN`                                       | IMPLEMENTED, TESTED                                  |
| Inventory  | POST   | `/inventory/adjustments`                | `adjustInventory`        | OWNER          | I           | MAIN/LOOSE; reason; valid movement type            | Idempotency; global stock; movement                | `STOCK_BALANCE_WOULD_BE_NEGATIVE`, `FORBIDDEN`                            | IMPLEMENTED, TESTED                                  |
| Inventory  | GET    | `/inventory/movements`                  | `listInventoryMovements` | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED; extension not separately runtime-tested |
| Reports    | GET    | `/reports/revenue`                      | `getRevenueReport`       | OWNER          | No          | Valid business-date range                          | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Reports    | GET    | `/reports/inventory`                    | `getInventoryReport`     | OWNER          | No          | Valid business-date range                          | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Settings   | GET    | `/settings/feature-flags`               | `listFeatureFlags`       | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Settings   | PUT    | `/settings/feature-flags/{key}`         | `updateFeatureFlag`      | OWNER          | I, V        | Existing key/current version                       | Idempotency; feature flag                          | `VERSION_MISMATCH`, `FORBIDDEN`                                           | IMPLEMENTED, TESTED                                  |
| Settings   | GET    | `/settings/surcharge-rules`             | `listSurchargeRules`     | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |
| Settings   | POST   | `/settings/surcharge-rules`             | `createSurchargeRule`    | OWNER          | I           | Valid non-overlapping active range                 | Idempotency; surcharge exclusion guard             | `CONCURRENT_MODIFICATION`, `FORBIDDEN`                                    | IMPLEMENTED, TESTED                                  |
| Settings   | PATCH  | `/settings/surcharge-rules/{ruleId}`    | `updateSurchargeRule`    | OWNER          | I, V        | Current version; no active overlap                 | Idempotency; surcharge rule                        | `VERSION_MISMATCH`, `CONCURRENT_MODIFICATION`                             | IMPLEMENTED, TESTED                                  |
| Events     | GET    | `/events/stream`                        | `streamEvents`           | OWNER, CASHIER | No          | Live session; optional decimal Last-Event-ID       | Read outbox after sequence                         | `AUTH_REQUIRED`                                                           | IMPLEMENTED                                          |
| Events     | PUT    | `/events/seen`                          | `updateEventCursor`      | OWNER, CASHIER | No          | Monotonic sequence for user                        | User cursor upsert                                 | `AUTH_REQUIRED`, `CONCURRENT_MODIFICATION`                                | IMPLEMENTED, TESTED                                  |
| Audit      | GET    | `/audit-logs`                           | `listAuditLogs`          | OWNER          | No          | OWNER                                              | Read                                               | `FORBIDDEN`                                                               | IMPLEMENTED, TESTED                                  |

## 12. Business command guide

### Authentication and account

Login validates an active/unlocked account, creates a hashed server session, sets the cookie, and returns current role,
current shift summary, and CSRF token. `GET /auth/me` restores authoritative session state. Logout revokes the session;
Cashier logout is blocked while the operational shift remains open. Change-password validates the current password,
stores Argon2id, updates `password_changed_at`, and revokes other sessions. Forced password change remains deferred.

### Open Shift and opening cash

Only CASHIER opens the single shift and supplies opening cash. `business_date` and server timestamps are authoritative.
Opening cash can change only before the first paid invoice and requires current `If-Match`. OWNER can read the current
shift and history but cannot execute these operational commands.

### Close Shift

The counter submits the opaque `previewToken` from the displayed close preview. If the open shift or its reconciliation figures changed, close returns HTTP 412 `VERSION_MISMATCH` without closing the shift. A fresh preview and cashier confirmation are required. Legacy clients may omit the token and retain unconditional reconciliation under the open-shift lock.

CASHIER previews and closes the current shift. Close is rejected while any room/session/checkout is active. The server
recomputes invoice counts/revenue, theoretical cash, actual cash, and signed variance in one transaction. A CLOSED shift
and its snapshot are immutable.

### Open Room and item changes

CASHIER requires an OPEN shift and AVAILABLE room. Opening creates the active session/root, first room segment, server
snapshots, default items, room allocation movements, audit, and outbox atomically. Item increases allocate stock;
decreases use the documented return disposition and invalidate the current quote. These item and unused-return edits
remain allowed while the session is ACTIVE and pre-PAID, including after checkout starts. They do not change
`checkout_time_original` or `checkout_time`, do not resume the room timer, and do not create an invoice. No client sends
price, shift, date, surcharge, or calculated amount.

### Beer package changes

Updating a beer package definition with positive main stock or room allocations returns HTTP 422 `INVALID_PRODUCT_UNIT`. To sell a new package size concurrently, OWNER creates a separate product code. An edit after both balances reach zero leaves loose cans and paid invoice snapshots intact.

### Return unused item

After a merge, CASHIER uses the active billing root and its version to adjust a line from any session in the group. A return credits inventory from the session that originally received that line.

There is no separate return endpoint. CASHIER uses `setSessionItemQuantity`; the backend derives `RETURN_TO_MAIN` or
`RETURN_TO_LOOSE` from the sealed/opened disposition and stock policy. Loose stock never recreates a sealed case.

### Estimate and checkout

Estimate persists a server-time quote but creates no invoice and does not start checkout. First checkout sets both
`checkout_time_original` and `checkout_time`; the original is immutable. Pre-PAID adjustment is bounded to the canonical
non-cumulative 30-minute rule. Repeated checkout returns the current checkout quote; if an allowed pre-PAID item/return
edit invalidated that quote, the server recalculates it at the stored `checkout_time`, never at a new server timestamp.
Checkout does not create a draft invoice and the session remains `ACTIVE` until payment. Transfer, merge and resume are
forbidden once `checkout_time_original` exists, while item/return/payment-method edits remain allowed until `PAID`.

### Transfer and merge

Transfer retains the same session, shift, business date, items, and session stock; it closes the old segment, opens the
target segment, moves source room to CLEANING, and does not create a second stock allocation. Merge is pre-checkout,
requires compatible surcharge snapshots, preserves source stock/session history, completes source sessions as
`MERGED`, and leaves one active billing root. Both use rooms/sessions sorted by UUID.

### Confirm Payment

CASHIER selects `CASH` or `BANK_TRANSFER` and confirms with the same authoritative total. One transaction creates the
only `PAID` invoice and snapshot lines, inserts SALE movements, completes the root, closes the segment, moves the room to
CLEANING, writes audit/outbox, and completes idempotency. Invoice, lines, payment method, movement history, and paid
state are immutable. There is no VOID/refund/reversal.

### Cleaning and invoice print

CASHIER may complete CLEANING through the contracted command. Automatic recovery uses the same state invariant.
Printing occurs after payment; it appends a print record and never rolls payment back. Only CASHIER may execute the
print/reprint command; OWNER has read access to paid invoices.

### Stocktake and inventory adjustment

There is no separate stocktake endpoint. OWNER uses `POST /inventory/adjustments` with
`movementType=STOCKTAKE_ADJUSTMENT` and a signed `quantityBaseUnits`, or the documented positive outbound types for
internal use/damage/loss. A reason is mandatory. CASHIER may read balances but cannot create purchases, adjustments, or
read the administrative movement ledger.

### Owner administration and reports

OWNER manages Cashier accounts, room configuration/maintenance, catalog/pricing, feature flags, surcharge rules,
purchase-in, stocktake/adjustment, and reports/audit. Master data is soft-disabled; history is never hard-deleted.
OWNER does not gain CASHIER operational commands implicitly.

### SSE and replay

Both roles may connect to `/events/stream`. SSE `id` is the decimal outbox sequence; payload `eventId` is a stable UUID;
delivery is at least once. Reconnect sends `Last-Event-ID`. The server sends heartbeat comments every 15-30 seconds and
`Cache-Control: no-cache, no-transform`; Caddy must stream without buffering. Counter Web production code performs
client-visible stable-event dedupe and has existing unit coverage; browser live/reconnect UAT remains a separate gate.

## 13. Error catalogue

Only these frozen codes currently have canonical evidence:

- Generic fallback: `REQUEST_FAILED`, `INTERNAL_ERROR`.
- Authentication: `AUTH_REQUIRED`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `OPEN_SHIFT_LOGOUT_BLOCKED`, `FORBIDDEN`.
- Concurrency: `VERSION_MISMATCH`, `IDEMPOTENCY_KEY_REUSED`, `REQUEST_IN_PROGRESS`, `CONCURRENT_MODIFICATION`.
- Shift: `SHIFT_ALREADY_OPEN`, `SHIFT_NOT_OPEN`, `SHIFT_ALREADY_CLOSED`, `OPENING_CASH_LOCKED`,
  `ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE`.
- Room/session: `ROOM_UNAVAILABLE`, `ROOM_NOT_AVAILABLE`, `ROOM_IN_MAINTENANCE`, `ROOM_CLEANING`,
  `SESSION_NOT_ACTIVE`, `CHECK_IN_IN_FUTURE`, `CHECK_IN_TOO_EARLY`, `CHECK_IN_BEFORE_PREVIOUS_SESSION_END`,
  `CHECKOUT_NOT_STARTED`, `CHECKOUT_TIME_OUT_OF_RANGE`, `CHECKOUT_TIME_IN_FUTURE`, `NEGATIVE_SESSION_DURATION`,
  `INVALID_MERGE_TARGET`, `ALREADY_PAID`, `TOTAL_CHANGED`, `CHECKOUT_ALREADY_STARTED`,
  `SURCHARGE_SNAPSHOT_MISMATCH`.
- Inventory: `INSUFFICIENT_STOCK`, `INVALID_PRODUCT_UNIT`, `INVALID_RETURN_DISPOSITION`,
  `LOOSE_STOCK_NOT_ALLOCATABLE`, `STOCK_BALANCE_WOULD_BE_NEGATIVE`.

New codes require an explicit OpenAPI contract change; implementations must not synthesize similarly named variants.

## 14. Database entity mapping

| API module         | Canonical entities                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| Auth/Users         | `users`, `auth_sessions`                                                                          |
| Operations/Shifts  | `shifts`                                                                                          |
| Rooms              | `rooms`, `room_default_products`                                                                  |
| Sessions/Billing   | `room_sessions`, `room_usage_segments`, `session_items`, `session_quotes`                         |
| Catalog            | `product_categories`, `units`, `products`, `product_units`                                        |
| Inventory          | `stock_balances`, `session_stock_balances`, `inventory_movements`                                 |
| Invoices           | `invoices`, `invoice_session_links`, `invoice_room_lines`, `invoice_item_lines`, `invoice_prints` |
| Reliability/events | `idempotency_records`, `outbox_events`, `user_event_cursors`, `audit_logs`                        |
| Settings           | `feature_flags`, `special_day_surcharge_rules`                                                    |

The 27 Prisma models and 17 enums are structurally represented by the committed migration. Custom migration-only
guards include four lower-case functional unique indexes, four business concurrency/lifecycle partial unique indexes,
one one-base-unit partial unique index, one partial non-unique active-session lookup index, the surcharge GiST exclusion,
47 CHECK constraints, three trigger functions, and nine triggers.

Seed reruns update Owner metadata and the five disabled feature flags but intentionally do not rotate an existing
Owner password hash. Password rotation uses an authenticated/reset-password use case, not seed side effects.

## 15. Implementation coverage

| Area                                     | Status              | Evidence                                                                        |
| ---------------------------------------- | ------------------- | ------------------------------------------------------------------------------- |
| Prisma schema and initial migration      | IMPLEMENTED         | `apps/api/prisma/schema.prisma`; `20260813120000_init_internal/migration.sql`   |
| Database invariant tests                 | IMPLEMENTED, TESTED | `migration-invariants.int.spec.ts`; Phase 2 and Phase 3 acceptance              |
| Exact BigInt/Decimal serializer          | IMPLEMENTED         | `common/serialization/*`                                                        |
| Lock/retry/idempotency/outbox primitives | IMPLEMENTED         | `common/database/*`                                                             |
| SSE stream and session guard             | IMPLEMENTED         | `modules/events/*`; `modules/auth/sse-auth.guard.ts`                            |
| Full authentication and CSRF use cases   | IMPLEMENTED, TESTED | `modules/auth/*`; HTTP/PostgreSQL auth and authorization tests                  |
| Business REST operations                 | IMPLEMENTED, TESTED | 61/61 operations pass `pnpm api:conformance`; PostgreSQL HTTP flow tests        |
| Cashier and Owner UX/UI                  | IMPLEMENTED         | `apps/counter-web/src/*`; browser visual UAT remains pending                    |
| Counter production frontend              | IMPLEMENTED         | `apps/counter-web`; runtime/API/Caddy evidence in `docs/counter-web-roadmap.md` |
| Public booking/API                       | DEFERRED            | No internal v1 schema, migration, or endpoint                                   |

The Phase 3 implementation corrected both freeze-time mismatches: idempotency reuse now emits
`IDEMPOTENCY_KEY_REUSED`, and HTTP/SSE session failures emit HTTP 401 with `AUTH_REQUIRED` for missing, invalid,
expired, revoked, inactive-user, and locked-user sessions. PostgreSQL HTTP tests cover those cases. Counter Web now
contains the client-side SSE dedupe implementation; browser visual/reconnect acceptance remains pending.

## 16. Deferred and out-of-scope

| Item                                      | Status              | Re-entry condition                                                              |
| ----------------------------------------- | ------------------- | ------------------------------------------------------------------------------- |
| Forced password change flag/flow          | DEFERRED            | Canonical business + OpenAPI field/behavior decision                            |
| Client-side SSE dedupe                    | IMPLEMENTED, TESTED | Counter Web event helper and existing client unit coverage; browser UAT pending |
| Public booking/API/lookup/OTP/CAPTCHA     | DEFERRED            | Separate public contract after internal system                                  |
| VOID/refund/reversal/session cancellation | OUT_OF_SCOPE        | Not permitted by v3.3.1 internal contract                                       |
| VAT/tip/mixed payment/manual discount     | OUT_OF_SCOPE        | Explicit future business contract                                               |
| Avatar/email/phone                        | OUT_OF_SCOPE        | Canonical schema and API change                                                 |
| Hard delete of business history           | OUT_OF_SCOPE        | Conflicts with lifecycle/immutability rules                                     |

## 17. AI anti-hallucination rules

1. If a field, operation, role, state, error, or rule is absent from the canonical sources, report `CONTRACT_GAP` and
   stop the affected implementation work.
2. Never infer that an OpenAPI operation has an implementation. Verify controller/service/test evidence.
3. Never infer that `DESIGNED` means `IMPLEMENTED` or `TESTED`.
4. Never infer authority from role ordering. OWNER does not inherit CASHIER commands.
5. Never add missing `x-roles` as both roles; authority must be explicitly decided.
6. Never use DBML-generated SQL as a migration.
7. Never use Figma/Galileo/export as an API/database/business source.
8. Never use JavaScript `number` for BigInt, money, quantity, or numeric identity values.
9. Never round individual room/item lines; round once at the final 1,000 VND boundary.
10. Never hard-delete business history or mutate PAID invoices/CLOSED shifts.
11. Never add a deferred feature to internal v1.
12. Never claim `IMPLEMENTED` or `TESTED` without matching code/runtime evidence.

## 18. Required reading order by task

| Task                           | Required order                                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Backend command implementation | PDF appendix -> Database Design -> OpenAPI -> this guide -> migration/schema -> existing primitives/tests               |
| API client/frontend            | OpenAPI -> this guide -> role/UI traceability docs -> generated/handwritten client code                                 |
| Database change                | PDF appendix -> Database Design -> Prisma schema -> full migration history -> invariant tests; DBML last                |
| UX/UI implementation           | OpenAPI -> this guide -> `docs/ui-ux/`; visual export only after contracts are understood                               |
| Reliability/SSE                | Production Baseline -> Database Design lock/outbox sections -> OpenAPI Events -> existing implementation/tests -> Caddy |
| Documentation/status update    | `docs/README.md` -> canonical sources -> implementation evidence -> roadmap/status vocabulary                           |
