# Counter Web UX/UI Blueprint

**Status: `UI_UX_BLUEPRINT: READY`**
**Cashier design:** `CASHIER_FIGMA_DESIGN: IN_PROGRESS`

This folder is the functional UX/UI handoff for the internal Counter Web. Galileo AI/Figma is the current high-fidelity design workflow. This documentation does not implement React screens, create API endpoints, or change any canonical contract.

## Scope

- Internal counter operations for one venue with fewer than ten rooms.
- Primary users: `OWNER` and `CASHIER`.
- Desktop/tablet, counter-first operation with fast scanning of room, shift, payment, and conflict state.
- Public Web, booking, OTP/CAPTCHA, public lookup, and booking notifications are excluded.
- No VOID, refund, reversal, or session-cancellation flow is designed.

## Source hierarchy

1. `docs/Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf` for business behavior and Vietnamese operational terminology.
2. `docs/database-design-v1.md` for relational invariants, state tuples, money, inventory, and transaction rules.
3. `docs/openapi-v1.yaml` for API operations, request/response boundaries, roles, and Problem Details.
4. `docs/production-readiness-baseline-v1.md` for reliability, security, observability, and acceptance constraints.
5. `docs/karaoke-internal-v3.3.1-corrected.dbml` for visualization only.
6. Current implementation for evidence of what Phase 2 foundation actually exists.

If a mockup conflicts with a higher source, the source wins. Do not resolve a contract conflict by silently editing a canonical document; record it as a `CONTRACT GAP` or product decision.

## Artifacts

- [Design brief](counter-design-brief.md)
- [Screen inventory](screen-inventory.md)
- [Role and permission matrix](role-permission-matrix.md)
- [User flows](user-flows.md)
- [Screen-state matrix](screen-state-matrix.md)
- [Information architecture](information-architecture.md)
- [Design-system foundation](design-system-foundation.md)
- [Design prototype handoff](design-prototype-handoff.md)
- [Traceability matrix](traceability-matrix.md)

## Design-to-production workflow

```text
Canonical business and API documents
-> UX/UI blueprint
-> Galileo AI/Figma high-fidelity design
-> Clickable prototype review
-> Exported UI code as visual reference
-> Clean production implementation in apps/counter-web
-> API integration and acceptance tests
```

Figma/Galileo design and exported code are not the business source of truth. The priority is canonical business specification -> OpenAPI/database/production contracts -> UX/UI blueprint -> approved Figma design -> exported reference code. Exported code is never copied directly into production, added as a runtime dependency, or allowed to define architecture, business logic, API contracts, routing, authentication, state management, or calculations. Production UI is rewritten in `apps/counter-web` using the existing repository stack.

A future reference folder may be named `design-references/cashier-figma-export/`. No export folder is created until a real, licensed export is supplied. Assets/icons may be reused only after origin and license review.

## Rules for design output

- Treat server responses and Problem Details as authoritative; do not invent client-side money, stock, shift, invoice, or authorization rules.
- Render VND money, identity numbers, and exact decimal values as strings without coercing to JavaScript `number`.
- Make critical actions, conflicts, permission denial, stale-version responses, and idempotency progress visible.
- Do not promise offline writes. Reconnecting SSE is a recovery state, not permission to mutate while disconnected.
- Client-side SSE deduplication is deferred until a client implementation and test exist.

## Visual decisions still needed in Galileo AI/Figma

The design session must confirm brand name/logo treatment, color direction, typography, information density, icon style, light/dark preference, target viewport sizes, and the visual treatment of destructive/financial confirmation. None of those values is approved by this repository yet.

## Current design scope

The active design is the full Cashier workflow: authentication states, mandatory Open Shift gate, Room Map, Open Room, Active Session POS, item reduction/returns, estimate, checkout time adjustment before `PAID`, transfer, merge, payment method, irreversible Confirm Payment, paid invoice/print, cleaning, current-shift close/reconciliation, read-only inventory balance, and account/password/logout states. Owner Administration is documented for permission traceability but is `OUT_OF_SCOPE_FOR_CURRENT_CASHIER_DESIGN` and remains a future design stream.
