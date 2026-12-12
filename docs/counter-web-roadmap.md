# Backend + Counter Web V1 roadmap

## Current delivery summary

| Phase | Scope                                     | Status               | Progress | Evidence                                                                                                                                                                                     | Remaining gate                                               | Next action                                   |
| ----- | ----------------------------------------- | -------------------- | -------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| 0     | Platform bootstrap                        | IMPLEMENTED, TESTED  |     100% | Node/pnpm, Compose, PostgreSQL, Caddy and CI history                                                                                                                                         | None for this scope                                          | Maintain baseline                             |
| 1     | Business and technical contracts          | CONTRACTED           |     100% | Canonical PDF, database design, OpenAPI, production baseline and DBML                                                                                                                        | Contract change control                                      | Do not alter frozen semantics silently        |
| 2     | Database/backend foundation               | IMPLEMENTED, TESTED  |     100% | Clean migration/seed, PostgreSQL invariants, exact values, reliability primitives and SSE foundation                                                                                         | None for accepted foundation                                 | Reuse the reviewed migration                  |
| 2.5   | Internal contract freeze and UX/UI design | CONTRACTED, DESIGNED |     100% | 61-operation OpenAPI boundary and Cashier/Owner UX handoff                                                                                                                                   | None for frozen internal V1                                  | Treat design as visual/functional input only  |
| 3     | Core internal backend                     | IMPLEMENTED, TESTED  |     100% | 61/61 operation conformance, generated client, PostgreSQL flows and HTTP/SSE acceptance                                                                                                      | Full integration rerun on final HEAD                         | Run the existing opt-in suite once            |
| 3.1   | Corrective backend acceptance             | IMPLEMENTED, TESTED  |     100% | Auth/RBAC, status/filter/pagination, transaction locks, checkout, cleaning, merge, signed stocktake and SSE evidence                                                                         | Revalidation after frontend/CORS changes                     | Preserve the four corrective commits          |
| 4     | Counter Web production implementation     | IMPLEMENTED          |        — | Canonical checkout reconciliation, intent-stable commands, auth/deep links, SSE convergence, Cashier/Owner workflows, accessibility primitives and route-level chunks are in production code | Final Node 24 quality gate and browser acceptance            | Preserve runtime evidence; do not inflate UAT |
| 5     | Counter Web browser UAT and stabilization | TESTED (core paths)  |        — | Cashier and Owner journeys on an isolated stack with Caddy. Selected responsive and keyboard checks are recorded below.                                                                      | Physical print and remaining visual coverage                 | Validate during pilot preparation             |
| 6     | Production readiness and pilot            | DEFERRED             |       0% | Depends on Phase 5 acceptance                                                                                                                                                                | TLS/domain, secrets, backup/restore, runbook and pilot gates | Start only after Counter Web V1 acceptance    |

The canonical backend correction passed PostgreSQL integration. The internal release candidate has browser evidence for the main Cashier and Owner journeys. The remaining production and design work is tracked separately below.

## Latest release gates

- Node 24.19.0, pnpm 11.21.0 and PostgreSQL 18.4. The existing suite passed 255 tests with zero skips, including PostgreSQL integration. OpenAPI generation and conformance, Prisma migration/status/drift, dual seed, format, lint, typecheck, build and Full Compose image build passed.
- Caddy smoke passed for direct and proxied API health, authenticated SSE, replay by `Last-Event-ID`, heartbeat and same-origin cookie/CSRF. Both transports delivered the same UUID event ID for each sequence. Concurrent cursor writes retained the highest submitted sequence.
- On 2026-12-12, the production audit went from 75 advisories to zero after updating dependencies and regenerating the root lockfile. Frozen install, generated API checks and the 255 existing tests passed with the updated graph.
- Browser UAT through Caddy exercised the opening-shift guard, focus return on Escape, item reconciliation and return after checkout, fixed-time quote replay, transfer, merge with defaults, time adjustment, payment confirmation, invoice detail, cleaning and closing reconciliation. The isolated database recorded CASH and BANK_TRANSFER invoices and one browser-initiated print record.
- Owner UAT covered the administration routes, saving room defaults, invoice and shift details, report totals and the absence of Cashier actions in the read-only room map. The Cashier close summary and Owner invoice detail showed no root horizontal overflow at 1440×900, 1280×720 and 1024×768.
- Physical printer output and an exhaustive visual review of every screen remain open. Product conversion editing, default item ordering and print counts still have the scope limits noted below.

## Corrective release-candidate workstreams

| Workstream                                                          | Current status            | Acceptance boundary                                                                                                                                     |
| ------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Post-checkout item/unused-return/payment-method edits before `PAID` | IMPLEMENTED, TESTED       | Node 24/PostgreSQL 18 integration and direct API/SQL acceptance preserve timestamps, invalidate the old quote and replay at stored `checkout_time`      |
| Transfer, merge and resume after checkout                           | IMPLEMENTED, TESTED       | Direct API acceptance returns `CHECKOUT_ALREADY_STARTED` for transfer and merge after checkout                                                          |
| Stable idempotency key per user intent and double-submit protection | IMPLEMENTED               | Shared intent hook reuses the key after ambiguous transport failure and locks duplicate submissions                                                     |
| Problem Details, auth expiry and deep-link recovery                 | IMPLEMENTED               | Stable-code Vietnamese mapping, 401 session cleanup and post-login deep-link restoration                                                                |
| SSE parsing, cursor acknowledgement and broad convergence           | IMPLEMENTED               | Bootstrap cursor, CRLF/comment/multiline parsing, exact decimal sequence, persistent stable-event dedupe, batched monotonic acknowledgement and refetch |
| Cashier and Owner screen parity                                     | PARTIAL                   | Core journeys passed. Remaining design details and broader visual coverage are tracked separately.                                                      |
| Modal accessibility and responsive behavior                         | TESTED (selected screens) | Escape restored focus to the opening-shift trigger. The close summary and invoice detail passed horizontal overflow checks at three viewports.          |

## Phase 2 and Phase 3 evidence retained from completed work

- The reviewed Prisma foundation contains 27 models, 17 enums, the committed internal migration, cross-row guards, exact BigInt/Decimal serialization, idempotency/retry/lock/outbox primitives, and authenticated replayable SSE.
- The frozen internal API covers all 61 OpenAPI operations with explicit role authority, cookie sessions, CSRF, Problem Details, optimistic versions, idempotency, transactions, audit/outbox effects, reports, settings, and the generated API client.
- Phase 3.1 corrective work is preserved in commits `9f602f2`, `cf60c51`, `c2f2209`, and `b3bebed`. The opt-in integration suite passed on the recovered corrective tree. The only test-source change updates the existing post-checkout item assertion to match the binding rule.
- A low Prisma `pg` upstream deprecation warning remains documented. It is not a known functional failure and must not be hidden by changing the contract.

## Phase 4 implementation boundary

Production implementation is in `apps/counter-web` and uses the generated client. OWNER and CASHIER route trees are separate; OWNER never inherits Cashier commands. The backend remains authoritative for money, stock, shift, invoice, session, and authorization rules.

Existing route groups under corrective review:

- Authentication and account: `/login`, `/account`.
- Cashier: `/open-shift`, `/rooms`, `/sessions/:sessionId`, `/sessions/:sessionId/checkout`, `/shift`, `/invoices/*`, `/inventory`.
- Owner monitoring: `/owner`, `/owner/operations`, `/owner/sessions/:sessionId`, `/owner/shifts`, `/owner/invoices/*`.
- Owner management: `/owner/staff`, `/owner/rooms`, `/owner/catalog`, `/owner/inventory`, `/owner/surcharges`, `/owner/features`, `/owner/reports`, `/owner/audit`.

The client uses same-origin `/api/v1`, cookie authentication, CSRF headers, `Idempotency-Key`, `If-Match`, exact string formatting and stable UUID event deduplication. Command-key lifecycle, Problem Details coverage and SSE parser/acknowledgement are `IMPLEMENTED`. Transport replay passed; browser offline/reconnect visuals and client dedupe were not independently accepted. No browser storage contains bearer credentials.

Approved Phase 5 read extensions:

- `GET /invoices?query=` performs server-side invoice-code or exact invoice-number search while retaining date/payment/cursor/limit semantics.
- `GET /inventory/movements` exposes persisted request, actor, invoice/session and before/after balance references as exact strings to OWNER.
- No migration was added: all movement audit columns already exist in `inventory_movements`.
- Session cashier metadata remains `DEFERRED`; `room_sessions` has no authoritative opened-by actor.
- Low-stock alerts remain `DEFERRED`; zero stock is shown separately and no threshold is invented.

Canonical checkout edit boundary:

- Before `PAID`, Cashier may add items, change quantities, record unused returns and change the payment method even after checkout has started.
- Those edits do not change `checkout_time_original` or `checkout_time`, do not resume the room timer, and invalidate the previous current checkout quote.
- Re-entering checkout recalculates at the stored `checkout_time` when the previous quote was invalidated.
- Transfer, merge and resume remain forbidden after `checkout_time_original` exists; all mutations remain forbidden after `PAID`.

## Phase 4 runtime evidence

Previous Full Compose runtime evidence has exercised:

- CASH and BANK_TRANSFER journeys from shift/open room through checkout, payment, invoice/reprint, cleaning and shift close.
- Transfer and merge while preserving the same session and allocated stock.
- Repeated checkout with immutable original timestamp and valid time adjustment.
- Owner staff, rooms/defaults, catalogue, inventory, surcharge, feature flag, report and audit flows.
- Cookie/CSRF, CORS allow/deny, role rejection, security headers and same-origin Caddy proxy.
- Direct and Caddy SSE replay, heartbeat, flush behavior and later-event cursor handling.
- Final clean runtime state: no open shift, no active session, no session stock allocation and all five feature flags disabled.

## Phase 5 browser/UAT checklist

Use this checklist to reproduce the accepted paths and identify cases that need broader pilot coverage:

1. Run Counter Web through Caddy with the API on the same origin.
2. Complete the Cashier journey: login, opening-shift gate, open room, item reconciliation, estimate, transfer, merge, checkout replay, time adjustment, CASH, BANK_TRANSFER, invoice/reprint, cleaning and shift close.
3. Complete the Owner journey: monitoring, staff, room/defaults, catalogue, inventory, surcharge, feature flags, reports, audit and account/logout.
4. Verify anonymous/expired/revoked/inactive/locked sessions, CASHIER-to-OWNER denial, Owner bypass of the Cashier opening-shift gate, CSRF and cookie attributes.
5. Inspect browser Console and Network for uncaught errors, wrong-origin calls, mock calls, duplicate mutations and Problem Details behavior.
6. Verify SSE live update, reconnect, cursor, dedupe and connected/reconnecting/offline UI states.
7. Compare desktop, small laptop and landscape tablet layouts; check keyboard focus, labels, dialog focus, disabled/loading buttons, contrast and touch targets.
8. Record browser and API evidence separately. The core journeys are covered above. Production rollout and physical printer checks remain separate.

## Explicit exclusions

Public booking/API, promotion/discount, VAT, tips, mixed payment, VOID, refund, reversal, session cancellation, offline mutation, kitchen/bar workflows, multi-location support, and deployment are outside this V1 roadmap.
