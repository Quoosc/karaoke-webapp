# Role and permission matrix

This matrix maps visual capability to frozen OpenAPI authority. Backend session role and operation `x-roles` are
authoritative; hidden controls are only a usability measure. OWNER is not a superset of CASHIER commands. Login is the
only public operation, and no missing role/public classification may be inferred.

| Capability                      | Route(s)                                                           | OWNER             | CASHIER                                 | Contract status and notes                                               |
| ------------------------------- | ------------------------------------------------------------------ | ----------------- | --------------------------------------- | ----------------------------------------------------------------------- |
| Login                           | `POST /auth/login`                                                 | Public login      | Public login                            | `CONTRACTED`; only operation with `security: []` and `x-public: true`   |
| Current account/change password | `GET /auth/me`, `POST /auth/change-password`                       | Allowed           | Allowed                                 | Normal password change only; forced-change flag is `DEFERRED`           |
| Logout                          | `POST /auth/logout`                                                | Allowed           | Blocked while operational shift is open | `OPEN_SHIFT_LOGOUT_BLOCKED` applies to Cashier operation responsibility |
| Operations bootstrap            | `GET /operations/bootstrap`                                        | Supervisory state | Operational state                       | Response remains server-authoritative                                   |
| Current shift                   | `GET /shifts/current`                                              | Read              | Read                                    | Both roles may view                                                     |
| Shift history/detail            | `GET /shifts`, `GET /shifts/{shiftId}`                             | Read              | Forbidden                               | Explicit OWNER                                                          |
| Open shift                      | `POST /shifts`                                                     | Forbidden         | Allowed                                 | OWNER does not inherit CASHIER command                                  |
| Opening cash                    | `PATCH /shifts/current/opening-cash`                               | Forbidden         | Allowed                                 | Cashier only, before first PAID invoice                                 |
| Preview/close shift             | `POST /shifts/current/preview-close`, `POST /shifts/current/close` | Forbidden         | Allowed                                 | Cashier reconciliation command                                          |
| Room map/list/detail            | `GET /rooms/map`, `GET /rooms`, `GET /rooms/{roomId}`              | Read              | Read                                    | Operational/supervisory reads                                           |
| Room configuration/maintenance  | `POST/PATCH /rooms*`, `POST /rooms/{roomId}/maintenance`           | Administer        | Forbidden                               | Soft-disable/configuration is OWNER                                     |
| Complete cleaning               | `POST /rooms/{roomId}/cleaning/complete`                           | Forbidden         | Allowed                                 | CASHIER operational command                                             |
| Session detail                  | `GET /sessions/{sessionId}`                                        | Read              | Read                                    | OWNER supervision; CASHIER operation                                    |
| Open room/session               | `POST /sessions/open`                                              | Forbidden         | Allowed                                 | Requires open Cashier shift                                             |
| Items/returns/estimate          | `/sessions/{sessionId}/items*`, `/estimate`                        | Forbidden         | Allowed                                 | Server owns stock and calculation                                       |
| Checkout/time/payment method    | `/checkout`, `/time-adjustment`, `/payment-method`                 | Forbidden         | Allowed                                 | CASHIER only                                                            |
| Transfer/merge/payment          | `/transfer`, `/merge`, `/payment`                                  | Forbidden         | Allowed                                 | CASHIER only; irreversible payment                                      |
| Paid invoice list/detail        | `GET /invoices*`                                                   | Read              | Read                                    | No VOID/refund/reversal                                                 |
| Invoice print/reprint           | `POST /invoices/{invoiceId}/print`                                 | Forbidden         | Allowed                                 | CASHIER command; print is post-payment                                  |
| Cashier management              | `/users*`                                                          | Administer        | Forbidden                               | OWNER only; soft-disable/lock/reset                                     |
| Category/unit/product reads     | `GET /categories`, `GET /units`, `GET /products*`                  | Read              | Read                                    | Needed for administration/operation                                     |
| Category/unit/product writes    | `POST/PATCH /categories*`, `/units*`, `/products*`                 | Administer        | Forbidden                               | OWNER only                                                              |
| Inventory balances              | `GET /inventory/balances`                                          | Read              | Read                                    | CASHIER is read-only                                                    |
| Purchase/stocktake/adjustment   | `POST /inventory/purchases`, `POST /inventory/adjustments`         | Administer        | Forbidden                               | OWNER only; reason required                                             |
| Movement ledger                 | `GET /inventory/movements`                                         | Read              | Forbidden                               | OWNER administrative history                                            |
| Reports                         | `/reports/revenue`, `/reports/inventory`                           | Read              | Forbidden                               | OWNER only                                                              |
| Feature flags/surcharge rules   | `/settings/*`                                                      | Administer        | Forbidden                               | OWNER only                                                              |
| Audit log                       | `GET /audit-logs`                                                  | Read              | Forbidden                               | OWNER only                                                              |
| SSE/replay cursor               | `GET /events/stream`, `PUT /events/seen`                           | Allowed           | Allowed                                 | Authenticated; client dedupe is implemented, browser UAT pending        |

## UI enforcement rules

- A role selector changes presentation only; it never changes the authenticated role.
- A stale/crafted forbidden request receives HTTP 403 Problem Details even when the UI normally hides the control.
- Soft-disabled master data remains visible where historical references require it; no UI hard-delete control exists.
- Role labels may be displayed; credentials, session tokens, CSRF tokens, password values, and hashes are never logged or
  displayed.
- A production screen is not `IMPLEMENTED` merely because this matrix marks it `DESIGNED` or OpenAPI marks it
  `CONTRACTED`.

Phase 5 additions are read-only contract extensions: invoice `query` search and persisted inventory movement audit
fields. They do not alter role authority. OWNER may inspect invoice/movement metadata but cannot print invoices or
execute Cashier room/session/payment commands. Session cashier metadata remains unavailable because the database does not
store an authoritative session opener.
