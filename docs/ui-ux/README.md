# Counter Web UX/UI Blueprint

**Status: `UI_UX_BLUEPRINT: DESIGNED / CORE BROWSER UAT TESTED`**
**Cashier production workflow:** `IMPLEMENTED, TESTED` for the core journey
**Owner production workflow:** `IMPLEMENTED, TESTED` for the covered screens and actions

Production Counter Web implements the core Cashier/Owner workflows, canonical post-checkout reconciliation, intent-stable commands, live-state convergence and modal accessibility primitives. Browser UAT coverage and remaining visual checks are listed in [the Counter Web roadmap](../counter-web-roadmap.md).

This folder is the functional UX/UI handoff for the internal Counter Web. It does not implement React screens, create API endpoints, or change a canonical contract. The scanned reference export is `D:\karaoke webapp`; it is read-only and supplies visual/layout/interaction values only.

[Back to the documentation hub](../README.md)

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
4. `docs/api-contract.md` for the human-readable operation and implementation mapping.
5. `docs/production-readiness-baseline-v1.md` for reliability, security, observability, and acceptance constraints.
6. `docs/karaoke-internal-v3.3.1-corrected.dbml` for visualization only.
7. Scanned Figma/Galileo export for visual/layout/interaction reference only.
8. Current implementation for evidence of what the active Counter Web roadmap actually implements.

If a mockup conflicts with a higher source, the source wins. Record a missing decision as `CONTRACT_GAP`; do not silently invent it.

## Artifacts

- [Design brief](counter-design-brief.md)
- [Screen inventory](screen-inventory.md)
- [Role and permission matrix](role-permission-matrix.md)
- [User flows](user-flows.md)
- [Screen-state matrix](screen-state-matrix.md)
- [Information architecture](information-architecture.md)
- [Design-system foundation](design-system-foundation.md)
- [Design prototype handoff](design-prototype-handoff.md)
- [Đối chiếu giao diện Nam Phong và checklist nghiệm thu](nam-phong-visual-restoration.md)
- [Traceability matrix](traceability-matrix.md)

## Design-to-production workflow

```text
Canonical business and API documents
-> UX/UI blueprint
-> Approved functional and visual design
-> Phase 4 visual reference review
-> Clean production implementation in apps/counter-web
-> API integration and acceptance tests
```

Figma/Galileo design and exported code are not business sources. They are not read during Phase 3 backend implementation. Phase 4 may consult them for visual reference only; exported code is never copied directly into production, added as a runtime dependency, or allowed to define architecture, business logic, API contracts, routing, authentication, state management, or calculations.

The export remains outside the canonical documentation chain, is not a workspace package or runtime dependency, and is not committed to `karaoke-webapp`. No exported mock API, fake data, auth, router or state manager is used by production. Its image assets have no license metadata, so none were copied into production.

## Rules for design output

- Treat server responses and Problem Details as authoritative; do not invent client-side money, stock, shift, invoice, or authorization rules.
- Render VND money, identity numbers, and exact decimal values as strings without coercing to JavaScript `number`.
- Make critical actions, conflicts, permission denial, stale-version responses, and idempotency progress visible.
- Do not promise offline writes. Reconnecting SSE is a recovery state, not permission to mutate while disconnected.
- Client-side SSE deduplication is implemented in the Counter Web client and covered by its existing unit test; browser live/reconnect visual acceptance remains pending.

## Visual decisions outside the contract freeze

The scanned export fixes the visual direction used by production: Inter typography, JetBrains Mono for numeric values, Coinbase blue `#0052FF`, white canvas, neutral gray surfaces, cyan/blue sidebar gradient, semantic green/blue/purple/red/amber states, 8/16px radii, thin hairlines and restrained shadows. These values are visual-only and cannot change the frozen API, role, state, money, or lifecycle contract.

## Current design scope

Cashier functional design covers authentication, Open Shift, Room Map, sessions/items, estimate, checkout, transfer, merge, payment, paid invoice/print, cleaning, close/reconciliation, read-only inventory, and account/logout. Owner functional design covers supervision, users, room/catalog/pricing configuration, inventory administration, reports, settings, and audit. Production React contains these route groups in `apps/counter-web`. OWNER controls must never expose CASHIER operational commands. Core browser journeys passed; broader visual, responsive and accessibility acceptance remains partial. See the [Counter Web roadmap](../counter-web-roadmap.md) for current evidence.
