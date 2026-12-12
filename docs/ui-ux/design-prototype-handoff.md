# Galileo AI/Figma design prototype handoff

## Status

- `UI_UX_BLUEPRINT: DESIGNED`
- `CASHIER_PRODUCTION_WORKFLOW: IMPLEMENTED, TESTED` for the core journey
- `OWNER_PRODUCTION_WORKFLOW: IMPLEMENTED, TESTED` for the covered screens and actions
- `BROWSER_VISUAL_UAT: PARTIAL`. See the [Counter Web roadmap](../counter-web-roadmap.md) for viewport coverage and remaining checks.

This handoff records functional design only. Any Galileo/Figma/export material is a Phase 4 visual reference; canonical business/API/database documents remain authoritative.

## Product context

Design the internal Counter Web for one karaoke venue with fewer than ten rooms. The operator needs to move from room map to session to payment quickly and safely. This is not a public booking product.

## Users and environment

- `CASHIER` is the active design persona for day-to-day room, shift, session, checkout, payment, cleaning, invoice, and read-only inventory work.
- `OWNER` has a separate supervisory/administrative design stream and never inherits CASHIER operational commands.
- Staff work at a desktop or tablet counter.
- The network is normally connected; show reconnecting/recovery states without promising offline writes.
- Backend authorization, money, stock, shift, invoice, and session rules are authoritative.

## Full Cashier workflow to prototype

1. Login, invalid/locked/expired session, current account, normal change password, and logout. Forced password change is `DEFERRED` because frozen OpenAPI has no such field.
2. Mandatory Open Shift gate, current shift, opening cash edit before the first PAID invoice, and shift-not-open blocker.
3. Room Map with `AVAILABLE`, `IN_USE`, `CLEANING`, and `MAINTENANCE` states.
4. Open Room modal with server defaults and initial room allocation.
5. Active Session POS with time, room segments, default products, item additions, quantity reduction, unused-item return, and exact estimate.
6. Checkout start with immutable `checkout_time_original`; allowed effective-time adjustment before `PAID`.
7. Transfer preserving the same session, items, stock, shift, and business date.
8. Merge with surcharge-snapshot compatibility and no second stock movement.
9. Payment method selection limited to `CASH` or `BANK_TRANSFER`, followed by irreversible Confirm Payment.
10. Payment success, paid invoice detail, print/reprint, and room transition to `CLEANING`.
11. Cleaning and manual `Dọn xong` completion to `AVAILABLE`.
12. Current shift preview, blocker list, close-shift cash reconciliation, and transfer total calculated by the system.
13. Read-only inventory balance; no purchase, adjustment, or movement-ledger controls for Cashier.

## Owner administration workflow to prototype

1. Supervisory bootstrap, current operations, room map, paid invoice reads, and SSE state without Cashier command controls.
2. Cashier account creation, soft-disable/lock, and password reset.
3. Room configuration/maintenance plus category, unit, product, price, and surcharge administration.
4. Inventory balances, purchase-in, stocktake/adjustment with mandatory reason, and append-only movement history.
5. Shift history, revenue/inventory reports, feature flags, surcharge rules, and audit log.

## Required state variants

Show loading, empty, validation error, permission denied, stale version/conflict, shift not open, reconnecting SSE, and successful command states. Include payment submitted/processing/success/failure and clear irreversible-action confirmation.

## Functional constraints that must survive visual design

- Exact VND and identity strings; no client-side floating point.
- `business_date` comes from the shift and does not change at midnight.
- Estimates do not create an invoice or start checkout.
- Checkout records the immutable original time; after checkout, transfer, merge, and resume are forbidden.
- Before `PAID`, item additions, quantity/unused-return edits and payment-method changes remain allowed after checkout.
  Those edits do not change either checkout timestamp; they invalidate the current quote and checkout replay recalculates
  at the stored effective checkout time.
- Transfer keeps one session and its allocated stock; it does not create a new billing root or movement.
- Merge requires compatible surcharge snapshots.
- Final totals round up once to 1,000 VND.
- Only cash or bank transfer is supported; mixed payment is not a design option.
- Confirm Payment is irreversible and atomically produces the paid invoice, stock sale, session completion, and cleaning state.
- No VAT, manual discount, VOID, refund, reversal, session cancellation, kitchen/bar notification, public booking, or offline mutation screens.

## Phase 4 exported-code reference policy

Phase 3 backend work must not read Galileo/Figma/design exports. Phase 4 may use them to inspect visual spacing, composition, tokens, and interaction reference. Exported code is not production implementation:

- Do not copy generated components directly into `apps/counter-web`.
- Do not add an export folder, fake API, mock business data, generated authentication, generated routing, or generated state manager to the production build.
- Do not add exported code as a runtime dependency.
- Reuse assets/icons only after origin and license review.
- Rewrite production code cleanly in `apps/counter-web` using the repository's Vite, React, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod, and shared client/contract boundaries.

## Visual reference resolution

The scanned export fixes the visual direction for implementation: Inter/JetBrains Mono, `#0052FF` primary blue,
white/neutral canvas, cyan-blue sidebar, semantic status palette, compact counter density, 8/16px radii, hairlines,
restrained shadows, desktop 1440×900/1280×720 and landscape-tablet targets. Vietnamese operational wording remains
the production default. Pixel, responsive and accessibility claims remain `NOT_AVAILABLE` until browser UAT.

## Handoff acceptance checklist

- The full Cashier workflow and separate Owner Administration stream are represented without role-command inheritance.
- Role visibility does not imply client-side authorization.
- Every critical action has confirmation and success/failure feedback.
- State variants are represented without inventing endpoints or status values.
- Money, time, stock, invoice, and shift states are legible at counter distance.
- Keyboard focus, contrast, non-color status cues, and touch targets are addressed.
- Open questions and unapproved visual decisions are documented with the prototype.

## Production implementation mapping

Phase 4 rewrites the approved functional design in `apps/counter-web`; it does not copy exported prototype code.

| Design flow             | Production route                                                         | Primary component                                    | Contract integration                                                                             | Status      |
| ----------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------- |
| Login and account       | `/login`, `/account`                                                     | `LoginPage`, `AccountPage`                           | `/auth/login`, `/auth/me`, `/auth/change-password`, `/auth/logout`                               | IMPLEMENTED |
| Opening-shift gate      | `/open-shift`, `/shift`                                                  | `OpenShiftPage`, `CurrentShiftPage`                  | `/shifts`, `/shifts/current`, opening-cash, preview-close, close                                 | IMPLEMENTED |
| Room map and lifecycle  | `/rooms`                                                                 | `RoomMapPage`                                        | `/rooms/map`, `/sessions/open`, cleaning completion                                              | IMPLEMENTED |
| Session POS             | `/sessions/:sessionId`                                                   | `SessionPage`                                        | session detail, items, estimate, transfer, merge, checkout                                       | IMPLEMENTED |
| Checkout and payment    | `/sessions/:sessionId/checkout`                                          | `CheckoutPage`                                       | repeated checkout, time adjustment, CASH/BANK_TRANSFER payment                                   | IMPLEMENTED |
| Invoice and stock reads | `/invoices/*`, `/inventory`                                              | `InvoicesPage`, `InvoiceDetailPage`, `InventoryPage` | server invoice search/date/payment/cursor/limit, immutable detail/reprint and inventory balances | IMPLEMENTED |
| Owner monitoring        | `/owner`, `/owner/operations`, `/owner/shifts`, `/owner/invoices/*`      | Owner dashboard plus read-only shared screens        | bootstrap, reports, room/session, shift and invoice reads                                        | IMPLEMENTED |
| Owner administration    | `/owner/staff`, `/owner/rooms`, `/owner/catalog`, `/owner/inventory`     | Owner management pages                               | users, rooms/defaults, catalogue, purchase, adjustment, movement filters/detail/audit ledger     | IMPLEMENTED |
| Owner controls          | `/owner/surcharges`, `/owner/features`, `/owner/reports`, `/owner/audit` | Owner control pages                                  | surcharge rules, feature flags, reports and audit log                                            | IMPLEMENTED |
| Live state              | all authenticated shell routes                                           | `useLiveEvents`                                      | authenticated SSE, decimal cursor, reconnect, stable-event dedupe                                | IMPLEMENTED |

Loading, empty, error, stale-version/conflict, irreversible confirmation, and SSE reconnect states are production UI states. The browser checks are documented in the roadmap. Invoice search is an approved additive existing-operation extension. Inventory audit fields are exposed from existing persisted columns. Session cashier metadata remains `DEFERRED` because no authoritative session opener is stored.
