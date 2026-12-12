# Counter Web design brief

## Product context

Counter Web is an internal operations surface for a single karaoke venue with fewer than ten rooms. It supports quick, reliable work at a counter where staff need to see room occupancy, shift state, payment state, and server conflicts without navigating through decorative screens.

## Users and environment

- `OWNER`: supervises operations and administers staff, rooms, catalog/pricing, inventory, settings, reports, and audit; OWNER does not operate the Cashier shift/room/payment flow.
- `CASHIER`: operates the current shift, rooms, sessions, checkout, and payment actions allowed by backend policy.
- Device target: desktop first, tablet usable; keyboard and touch targets must both be practical.
- Network: normal connected operation. Network failure shows recovery/reconnect state; the UI never promises offline mutations.

## Confirmed functional constraints

- Backend authorization is authoritative. Role-based visibility may reduce clutter, but hiding a button is not a security control.
- VND must be easy to read and remain exact. Do not convert BigInt, money, identity numbers, or `numeric(20,6)` snapshots to JavaScript `number`.
- Critical financial and state-changing actions require explicit confirmation and a clear result.
- A checkout records an immutable original checkout time; later allowed time adjustment must not rewrite that original timestamp.
- Transfer keeps the same session and must not subtract or allocate stock twice.
- Merge is available only when the server accepts compatible surcharge snapshots.
- Payment, invoice creation, inventory sale, session completion, and room transition are one server transaction when the business endpoint is implemented.
- `PAID` invoices and their lines are immutable.
- Main stock, loose stock, and room-allocated stock are distinct concepts.
- There is no cancellation flow, VOID, refund, or reversal flow in this product scope.

## Visual decisions from the scanned export

The read-only export at `D:\karaoke webapp` defines the reference direction now used by Counter Web:

- KARAOKE NAM PHONG internal-operations brand treatment; no unapproved logo asset is copied.
- Inter for UI text and JetBrains Mono/tabular numerals for money and identity values.
- Coinbase blue `#0052FF` with white canvas and neutral gray surfaces.
- Cyan/blue supervisory sidebar gradient; no separate Owner theme.
- Semantic green, blue, purple, red and amber status colors with text/icon/shape support.
- 8px control radius, 16px card radius, thin hairlines and restrained shadows.
- Desktop-first counter layout with tablet-landscape fallback; target viewports are 1440×900, 1280×720 and tablet landscape.
- Compact tables/cards, sticky operational actions, explicit confirmation/conflict surfaces and visible focus rings.

These are visual decisions only. Canonical business, role, state, money, inventory and API rules remain authoritative.

## Cashier and Owner design scope

The design stream covers the complete Cashier workflow and production implementation is `IMPLEMENTED, TESTED` at API/static-gate level: login/authentication states, mandatory Open Shift gate, Room Map, Open Room, Active Session POS, unused-item reduction/return, estimate, checkout-time adjustment before `PAID`, transfer, merge, payment method, irreversible payment confirmation, paid invoice/print, cleaning, current-shift close/reconciliation, read-only inventory balance, and account/password/logout states. Browser verification is still `BLOCKED`.

Owner Administration is `IMPLEMENTED` as a separate supervisory stream: staff management, room/catalog/pricing configuration, inventory writes and movement ledger, reports, settings, surcharge management, audit, and shift history. Browser visual acceptance remains pending. Cashier controls must not expose those OWNER commands. Conversely, OWNER screens must not expose opening cash, open/close shift, room/session mutations, payment, cleaning completion, or invoice-print commands reserved for CASHIER.

## Design guardrails

- Do not display a client-calculated total as authoritative; label estimates and refresh from the API.
- Do not imply that a disabled action is permanently unavailable when the actual reason is missing shift, stale version, permission, or network state.
- Use text plus icon/shape for status; never communicate an important state with color alone.
- Keep audit-relevant actions attributable to the signed-in user in the interaction copy without exposing credential material.
