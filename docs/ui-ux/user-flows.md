# Counter Web user flows

Each flow names existing OpenAPI paths. Production route names are recorded where implemented; business outcomes remain
server-authoritative.
Flows 2-12 are CASHIER operational flows unless a read is explicitly shared; OWNER does not inherit their commands.

## 1. Login and password change

1. User submits credentials to `POST /auth/login`; the UI may remember username only and never stores password/token/CSRF.
2. On success, load `GET /operations/bootstrap` and connect `/events/stream`.
3. Offer normal authenticated password change through `POST /auth/change-password`. Forced password change is `DEFERRED`; do not invent a response flag or route.
4. On `401`, show an actionable invalid-session message without echoing credentials. On `423`, show account locked. On `429`, show rate-limit recovery guidance.

Precondition: an Owner-created account and a live server session. Postcondition: authenticated server state is loaded; no password or token is placed in UI state or logs. CASHIER logout is blocked while the operational shift remains open; OWNER is not treated as the shift operator.

## 2. Open shift

1. Show `GET /shifts/current` as open, closed/none, or loading. Until a shift is open, lock all Cashier room/session/checkout operations and direct the CASHIER to this gate. OWNER has read-only supervision and no open-shift control.
2. Submit `POST /shifts` with an idempotency key and opening cash when no shift is open.
3. Refresh bootstrap and the room map after success.

Failure states: an existing open shift (`409`), validation (`422`), stale session (`401`), and reconnecting network. Do not show an optimistic shift as open before the server response.

## 3. Open room with defaults

1. From `GET /rooms/map`, select an available room while an open shift exists.
2. Submit `POST /sessions/open`.
3. Render the returned session detail, default items, and room-allocated stock from `GET /sessions/{sessionId}`.

Failure states: no open shift, room state changed, insufficient stock, stale version, or conflict. Keep the map usable and offer refresh; do not create a second local session.

## 4. Add, change, and return unused items

1. In session detail, add an item with `POST /sessions/{sessionId}/items`.
2. Change quantity with `PATCH /sessions/{sessionId}/items/{itemId}` and an `If-Match` version.
3. If unused defaults are returned, collect the server-required disposition before submitting.
4. Keep these controls available while the session is ACTIVE and pre-PAID, including after checkout has started.
5. After a post-checkout edit, retain both checkout timestamps, mark the prior quote stale and direct the Cashier back
   to checkout for an authoritative recalculation at the stored effective checkout time.
6. Refresh session detail and show the resulting allocation/movement state.

The UI must not calculate stock or return destinations. On `409`/`412`, preserve the user's context and reload authoritative state. After checkout, only transfer, merge and resume are disabled; item/return/payment-method edits remain available until `PAID`.

## 5. Edit allowed pre-PAID data

While the session is still editable, the operator may change item quantities, return unused defaults, adjust the effective checkout time where permitted, and select a payment method through the session paths above. The screen must clearly show which values are still mutable and which snapshots are already fixed.

Once the invoice is `PAID`, the UI removes edit controls and treats the invoice, lines, payment method, and inventory history as immutable. There is no client-side workaround and no VOID/refund/reversal action.

## 6. Estimate without blocking navigation

1. Request `POST /sessions/{sessionId}/estimate`.
2. Display room subtotal, item subtotal, surcharge snapshot, and exact total returned by the server.
3. Label the result as an estimate and allow the operator to continue editing.

An estimate is not an invoice and must not create a draft invoice. If the response is stale or fails, show the last known server result as stale rather than silently recalculating in the browser.

## 7. Checkout, time adjustment, and payment method

1. Submit `POST /sessions/{sessionId}/checkout` once the operator starts checkout; preserve the immutable original checkout time returned by the server.
2. Before payment, use `POST /sessions/{sessionId}/time-adjustment` only when the server allows the edit.
3. Choose exactly `CASH` or `BANK_TRANSFER` with `PUT /sessions/{sessionId}/payment-method`; mixed payment is not a UI option.
4. Re-request the authoritative estimate if the server requires it.

Failure states: checkout already started, invalid time range, stale version, or session no longer payable. Never imply that editing the effective time rewrites the original time.

## 8. Confirm payment atomically

1. Show a confirmation with method, exact total, and the irreversible nature of `PAID`.
2. Submit `POST /sessions/{sessionId}/payment` with an idempotency key.
3. On success, render the paid invoice/session result and the room's `CLEANING` state from server response/events.

Payment, invoice, stock sale, session completion, shift linkage, and room transition are one backend transaction. The UI never creates a draft invoice, retries a domain error, or exposes VOID/refund/reversal actions. A timeout offers safe status refresh using the same idempotency key, not a blind second payment.

## 9. Transfer without a new session

1. From an active session before checkout, choose a target room.
2. Submit `POST /sessions/{sessionId}/transfer`.
3. Render the same session identity with a new room segment and preserved allocated stock.

The UI must not show a new billing root or a second stock deduction. On schedule conflict, insufficient target availability, or stale version, keep source session state visible and ask the operator to refresh.

## 10. Merge compatible sessions

1. Select a second active billing group from the session detail.
2. Submit `POST /sessions/{sessionId}/merge` only after the server accepts surcharge snapshot compatibility.
3. Render the target root and mark the source as merged according to the response.

If the server reports `SURCHARGE_SNAPSHOT_MISMATCH` or any schedule conflict, explain the conflict and do not offer a client-side workaround. Merge does not create an invoice or subtract stock a second time.

## 11. Complete cleaning

1. After payment/session completion, show the room as `CLEANING`.
2. When staff confirms cleaning, submit `POST /rooms/{roomId}/cleaning/complete` with the current version.
3. Show `AVAILABLE` only after the server accepts the transition.

If the cleaning state reaches its server-defined expiry/recovery condition, show the resulting server state and require the same explicit manual `Dọn xong` action where applicable; never infer availability from a client timer.

## 12. Close shift and reconcile

1. Before the first PAID invoice, allow opening-cash edit through `PATCH /shifts/current/opening-cash` with the current version. After the first PAID invoice, remove this control.
2. Open the close preview with `POST /shifts/current/preview-close`.
3. Show cash, bank-transfer, paid-invoice count, expected cash, and variance from the server snapshot.
4. Submit `POST /shifts/current/close` after explicit confirmation.
5. Render the immutable closed-shift snapshot and prevent further edits.

The variance does not mutate invoices, revenue, or stock. A close conflict keeps the preview visible and requests a fresh server state.

## 13. Owner inventory adjustment

1. OWNER reviews `GET /inventory/balances` and movement history.
2. Submit `POST /inventory/adjustments` with the mandatory reason and idempotency key.
3. Show the append-only movement/audit result from the response.

Cashier controls are not shown. The UI never edits a balance in place or treats a stocktake adjustment as a sale/return.

## 14. Read-only audit and search extensions

1. Invoice list uses `GET /invoices` with server-side `query`, business-date range, payment method, cursor and limit.
2. Owner movement ledger uses `GET /inventory/movements` and opens a detail drawer for the persisted request, actor,
   invoice/session references and before/after balance snapshots.
3. These are additive read paths; no mutation role or database migration changes.

## 15. Explicit limits

- Low-stock alerts remain `DEFERRED`; zero stock is not labelled low stock.
- Session cashier is not shown as the current viewer because no authoritative session opener is stored.
- Independent long-term room history and Owner invoice print remain outside the frozen contract.
