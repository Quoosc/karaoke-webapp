# Counter Web screen inventory

Status describes design evidence only. `DESIGNED` does not mean a production React screen or backend controller is
`IMPLEMENTED`.

| ID           | Screen                     | Role           | Primary outcome                                      | Existing OpenAPI path(s)                                                         | Priority | Backend slice     | Design status |
| ------------ | -------------------------- | -------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------- | -------- | ----------------- | ------------- |
| AUTH-01      | Login                      | PUBLIC         | Create an OWNER/CASHIER session                      | `POST /auth/login`                                                               | P0       | Phase 3 auth      | DESIGNED      |
| AUTH-02      | Change password            | OWNER, CASHIER | Normal authenticated password change                 | `POST /auth/change-password`                                                     | P0       | Phase 3 auth      | DESIGNED      |
| AUTH-03      | Account/session menu       | OWNER, CASHIER | Current account and logout                           | `GET /auth/me`, `POST /auth/logout`                                              | P0       | Phase 3 auth      | DESIGNED      |
| SHIFT-01     | Open/current shift         | CASHIER        | Apply shift gate and open one shift                  | `GET /shifts/current`, `POST /shifts`                                            | P0       | Phase 3 shifts    | DESIGNED      |
| SHIFT-02     | Opening cash edit          | CASHIER        | Edit before first PAID invoice                       | `PATCH /shifts/current/opening-cash`                                             | P0       | Phase 3 shifts    | DESIGNED      |
| SHIFT-03     | Preview/close shift        | CASHIER        | Reconcile and close                                  | `POST /shifts/current/preview-close`, `POST /shifts/current/close`               | P0       | Phase 3 shifts    | DESIGNED      |
| ROOM-01      | Room map                   | OWNER, CASHIER | Scan operational room state                          | `GET /rooms/map`                                                                 | P0       | Phase 3 rooms     | DESIGNED      |
| ROOM-02      | Open room modal            | CASHIER        | Open room with server defaults/allocation            | `POST /sessions/open`                                                            | P0       | Phase 3 sessions  | DESIGNED      |
| SESSION-01   | Active session POS         | CASHIER        | Operate time, items, estimate, and billing group     | `GET /sessions/{sessionId}`                                                      | P0       | Phase 3 sessions  | DESIGNED      |
| SESSION-02   | Item/return controls       | CASHIER        | Add/change/reduce/return items                       | `POST /sessions/{sessionId}/items`, `PATCH /sessions/{sessionId}/items/{itemId}` | P0       | Phase 3 sessions  | DESIGNED      |
| SESSION-03   | Estimate                   | CASHIER        | Request authoritative non-invoice quote              | `POST /sessions/{sessionId}/estimate`                                            | P0       | Phase 3 sessions  | DESIGNED      |
| SESSION-04   | Checkout/payment           | CASHIER        | Time adjustment, method, irreversible payment        | `/checkout`, `/time-adjustment`, `/payment-method`, `/payment`                   | P0       | Phase 3 checkout  | DESIGNED      |
| SESSION-05   | Transfer room              | CASHIER        | Preserve same session in target room                 | `POST /sessions/{sessionId}/transfer`                                            | P1       | Phase 3 sessions  | DESIGNED      |
| SESSION-06   | Merge sessions             | CASHIER        | Merge compatible billing groups                      | `POST /sessions/{sessionId}/merge`                                               | P1       | Phase 3 checkout  | DESIGNED      |
| ROOM-03      | Complete cleaning          | CASHIER        | Move CLEANING room to AVAILABLE                      | `POST /rooms/{roomId}/cleaning/complete`                                         | P0       | Phase 3 rooms     | DESIGNED      |
| INVOICE-01   | Paid invoice list/detail   | OWNER, CASHIER | Search/view immutable paid invoices                  | `GET /invoices`, `GET /invoices/{invoiceId}`                                     | P1       | Phase 3 invoices  | DESIGNED      |
| INVOICE-02   | Print/reprint              | CASHIER        | Record post-payment print                            | `POST /invoices/{invoiceId}/print`                                               | P1       | Phase 3 invoices  | DESIGNED      |
| INVENTORY-01 | Inventory balance read     | OWNER, CASHIER | View balances without Cashier writes                 | `GET /inventory/balances`                                                        | P1       | Phase 3 inventory | DESIGNED      |
| OWNER-00     | Operations supervision     | OWNER          | Read bootstrap/current shift/rooms/sessions/invoices | Existing protected GET operations                                                | P0       | Phase 3 reads     | DESIGNED      |
| OWNER-01     | Cashier administration     | OWNER          | Create, soft-disable/lock, reset accounts            | `/users*`                                                                        | P1       | Phase 3 users     | DESIGNED      |
| OWNER-02     | Room/catalog/pricing admin | OWNER          | Configure rooms/categories/units/products/prices     | `/rooms*`, `/categories*`, `/units*`, `/products*`                               | P1       | Phase 3 admin     | DESIGNED      |
| OWNER-03     | Inventory administration   | OWNER          | Purchase, stocktake/adjust, inspect movements        | `/inventory/*`                                                                   | P1       | Phase 3 inventory | DESIGNED      |
| OWNER-04     | Reports/settings/audit     | OWNER          | Reports, flags, surcharge, audit                     | `/reports/*`, `/settings/*`, `/audit-logs`                                       | P1       | Phase 3 admin     | DESIGNED      |
| OWNER-05     | Shift history              | OWNER          | Inspect immutable shift history                      | `GET /shifts`, `GET /shifts/{shiftId}`                                           | P1       | Phase 3 shifts    | DESIGNED      |

## Design coverage by domain

| Domain                                                   | Status      | Evidence                                     |
| -------------------------------------------------------- | ----------- | -------------------------------------------- |
| Authentication/account/normal password change            | DESIGNED    | `AUTH-01` to `AUTH-03`                       |
| Forced password change                                   | DEFERRED    | No frozen OpenAPI field or behavior          |
| Cashier shift/room/session/payment workflow              | DESIGNED    | `SHIFT-*`, `ROOM-*`, `SESSION-*`             |
| Paid invoice read and Cashier print                      | DESIGNED    | `INVOICE-01`, `INVOICE-02`                   |
| Inventory balance and Owner administration               | DESIGNED    | `INVENTORY-01`, `OWNER-03`                   |
| Owner supervision/administration                         | DESIGNED    | `OWNER-00` to `OWNER-05`                     |
| Loading/empty/reconnect/stale/conflict/permission states | DESIGNED    | `screen-state-matrix.md`                     |
| Production React screens                                 | IMPLEMENTED | Counter Web code exists; browser UAT pending |
| Public booking/public Web                                | DEFERRED    | Outside internal v1                          |

Do not add screens for booking notifications, VAT, tips, mixed payment, manual discount, kitchen/bar notification,
VOID, refund, reversal, or session cancellation. OpenAPI presence means `CONTRACTED`, not implemented backend code.

The table above preserves the original design-evidence label. The production status is tracked explicitly below so a
design artifact is never mistaken for implementation or browser acceptance.

| Screen/state group                             | Current implementation status | Evidence / remaining gap                                                                         |
| ---------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------ |
| AUTH-01..03                                    | IMPLEMENTED                   | `apps/counter-web/src/pages/login-page.tsx`, auth context and account route; browser UAT pending |
| SHIFT-01..03                                   | IMPLEMENTED                   | open/current/preview/close routes and role gate; browser UAT pending                             |
| ROOM-01..03                                    | IMPLEMENTED                   | room map/open/cleaning routes; browser UAT pending                                               |
| SESSION-01..06                                 | IMPLEMENTED                   | session detail/items/estimate/transfer/merge; cashier metadata is DEFERRED                       |
| INVOICE-01..02                                 | IMPLEMENTED                   | server search/date/payment/cursor/limit and Cashier print; Owner print remains forbidden         |
| INVENTORY-01                                   | IMPLEMENTED                   | read-only balance with SKU/category/zero-stock states; low-stock DEFERRED                        |
| OWNER-00..05                                   | IMPLEMENTED                   | supervisory/admin routes and movement audit drawer; browser UAT pending                          |
| Shared loading/error/conflict/reconnect states | PARTIAL                       | static UI states exist; browser console/network/accessibility verification pending               |

## Phase 5 implementation status

The scanned export at `D:\karaoke webapp` was inventoried read-only (`App.tsx`, `data.ts`, `index.css`, `main.tsx`, all
directly imported text specs and six image assets). Production uses its own API-backed React components; exported mock
data/auth/router/state are not imported. The current Counter Web route set is `IMPLEMENTED` statically, with browser
visual/responsive/accessibility status `BLOCKED` until UAT.

| Target/state                       | Production evidence                                             | Status      | Remaining gap                                     |
| ---------------------------------- | --------------------------------------------------------------- | ----------- | ------------------------------------------------- |
| Remember username                  | `LoginPage` localStorage username only                          | IMPLEMENTED | Browser UAT                                       |
| Server time/open-shift explanation | `OpenShiftPage` + `/operations/bootstrap`                       | IMPLEMENTED | Browser UAT                                       |
| Checkout-awaiting-payment          | `RoomCard.activeSession.checkoutTimeOriginal`                   | IMPLEMENTED | Backend `alerts` array remains empty; browser UAT |
| Invoice search                     | `/invoices?query=` server extension and UI search               | IMPLEMENTED | Browser/API acceptance                            |
| Inventory audit detail             | existing movement snapshots/references exposed and Owner drawer | IMPLEMENTED | Browser/API acceptance                            |
| Session cashier label              | no authoritative session opener in DB                           | DEFERRED    | Do not show current viewer as cashier             |
| Low-stock alert                    | no threshold in canonical contract                              | DEFERRED    | Product decision/contract extension               |
