# Counter Web screen-state matrix

Every state has a trigger, a user message, allowed actions, and forbidden actions. Messages are examples; API Problem Details, current server state, and frozen OpenAPI `x-roles` remain authoritative. An action listed here is shown only to its contracted role; OWNER never inherits CASHIER commands.

| State                            | Trigger                                     | Message intent                                                      | Allowed actions                                       | Forbidden actions                                         |
| -------------------------------- | ------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------- |
| Loading                          | Initial request or command                  | Explain which server state is loading                               | Cancel navigation where safe; wait                    | Duplicate command clicks                                  |
| Empty                            | No shift, no rooms, no invoices, or no rows | Explain what is absent and the next role-authorized step            | Cashier open shift; Owner configure; change filter    | Pretend an empty result is an error                       |
| Populated                        | Successful response                         | Show server timestamp/version where useful                          | Navigate and submit supported commands                | Client-side mutation of totals/stock                      |
| Validation error                 | `422` Problem Details                       | Point to the field and preserve input                               | Correct and resubmit                                  | Hide the server error or retry unchanged                  |
| Permission denied                | `403`                                       | Explain that the account cannot perform the action                  | Return to allowed view or request Owner               | UI workaround or alternate endpoint                       |
| Unauthenticated/expired          | `401` or SSE disconnect caused by auth      | Ask user to sign in again                                           | Re-authenticate and reload bootstrap                  | Reuse a stale token or expose it                          |
| Offline/network error            | Fetch/stream failure                        | Explain reconnecting and data freshness                             | Retry read, reconnect SSE                             | Claim offline writes or queue business commands silently  |
| Reconnecting SSE                 | Stream closes or heartbeat timeout          | Show reconnecting indicator                                         | Reconnect with `Last-Event-ID`, refresh state         | Apply duplicate client-visible action without dedupe test |
| Stale version                    | `412` or version conflict                   | Tell user another operator changed the record                       | Reload and review current state                       | Overwrite without a fresh `If-Match`                      |
| Conflict/idempotency in progress | `409` or same request still processing      | Show server conflict or processing state                            | Poll/read status using same idempotency key           | Generate a second command key blindly                     |
| Shift not open                   | Command requires an open shift              | Explain that the shift must be opened first                         | Navigate to Open Shift                                | Open room/session locally                                 |
| Room AVAILABLE                   | Room map state                              | Ready to open                                                       | Open session                                          | Add items without a session                               |
| Room IN_USE                      | Active session exists                       | Show room/session owner and duration                                | Open session detail, add/edit allowed items, checkout | Open a second active session                              |
| Room CLEANING                    | Payment/session completion finished         | Show cleaning required                                              | Complete cleaning                                     | Open room before completion                               |
| Room MAINTENANCE                 | Owner maintenance state                     | Show unavailable reason                                             | Return to map or Owner maintenance action             | Open room                                                 |
| Session ACTIVE                   | No checkout started                         | Show running time, items, estimate                                  | Add/update/return, estimate, transfer, merge          | Confirm payment without checkout rules                    |
| Session checkout started         | Original checkout timestamp set             | Show immutable original time and editable effective time if allowed | Time adjustment, payment method, payment              | Transfer, merge, resume as active                         |
| Session COMPLETED/PAID           | Atomic payment success                      | Show paid invoice and immutable state                               | Both view; Cashier print                              | Edit invoice, refund, reverse, void                       |
| Session COMPLETED/MERGED         | Merge success                               | Show source-to-root relationship                                    | Continue at target root                               | Charge or subtract stock for source again                 |
| Insufficient stock               | Open/item/payment command rejected          | Explain product and available quantity from server                  | Adjust quantity or ask Owner                          | Manufacture stock or use loose stock implicitly           |
| Surcharge mismatch               | Merge rejected                              | Explain captured rule/rate mismatch                                 | Keep sessions separate; ask product decision          | Recalculate or override in client                         |
| Payment submitted                | Payment command in flight                   | Prevent accidental duplicate submit                                 | Wait, refresh with same key                           | Send another payment key                                  |
| Payment success                  | `PAID` response                             | Show receipt/invoice and next room state                            | Cashier print/clean; Owner may view                   | Modify paid data                                          |
| Payment failure                  | Domain/validation/network error             | Show safe retry guidance                                            | Correct input or retry read/status                    | Create draft invoice or mutate stock locally              |

## Accessibility requirements

All states need a visible text label, keyboard focus behavior, screen-reader announcement for command result, and a non-color indicator. Focus must move to the relevant error or confirmation without trapping the operator in an overlay.

## Phase 5 resolution notes

- Zero stock is distinct from low stock. Low-stock alerts remain `DEFERRED` because no threshold is canonical.
- Checkout-awaiting-payment is derived from the server `checkoutTimeOriginal`; the frontend does not invent a room state.
- Invoice search is server-side through the approved `query` extension; a single page is never locally filtered.
- Inventory movement detail renders persisted request, actor, invoice/session and before/after references as exact strings.
- Session cashier is shown as unavailable rather than using the current viewer; no authoritative opener is stored.
- Browser visual, responsive and accessibility evidence remains `BLOCKED` until real UAT.
