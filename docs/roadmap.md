# Delivery roadmap

This roadmap describes delivery status, not a promise that a foundation module is a finished business use case. Canonical business and technical contracts remain the source of truth.

| Phase | Scope                            | Current status       | Entry criteria                | Exit criteria                                                                         |
| ----- | -------------------------------- | -------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| 0     | Platform bootstrap               | IMPLEMENTED, TESTED  | -                             | Runtime, CI, Compose, Caddy, and scaffolds healthy                                    |
| 1     | Business and technical contracts | CONTRACTED           | Phase 0                       | Canonical PDF, Database Design, OpenAPI, Production Baseline, and DBML synchronized   |
| 2     | Database/backend foundation      | IMPLEMENTED, TESTED  | Phase 1                       | Reviewed migration, invariants, seed, reliability primitives, and SSE acceptance pass |
| 2.5   | Contract freeze and UX/UI design | CONTRACTED, DESIGNED | Phase 1 and Phase 2           | OpenAPI roles frozen; API guide and Cashier/Owner functional design synchronized      |
| 3     | Core business backend            | IMPLEMENTED, TESTED  | Frozen contract plus UX flows | 61 internal operations, PostgreSQL flows, conformance, and typed client pass          |
| 4     | Counter Web implementation       | IMPLEMENTED          | API slices plus approved UI   | Operational UI integrated; browser visual/UAT acceptance remains in Phase 5           |
| 5     | UAT, hardening, and deployment   | DOCUMENTED           | Internal MVP implemented      | UAT, security, backup/restore, and deployment gates pass                              |

## Phase 2.5 guidance

Phase 2.5 freezes the internal HTTP/role contract and records Cashier/Owner functional design. It does not imply that a controller, service, repository, or production React screen exists. Phase 3 implements backend vertical slices against `openapi-v1.yaml` and `api-contract.md`; Phase 4 implements the production Counter Web.

Phase 3 is recorded in [Phase 3 backend](phase3-backend.md). The backend and generated client are implemented and
tested. Phase 4 production integration, including client-side SSE cursor handling and action deduplication, is recorded in [Phase 4 Counter Web](phase4-counter-web.md). Runtime API, PostgreSQL, Caddy, and SSE checks have been exercised; browser visual acceptance remains a Phase 5/UAT activity where a browser backend is available.

Public booking and public API remain deferred and are not part of the current Counter Web contract. The Blueprint and reviewed visual design are `DESIGNED` inputs, not business/API authorities or production code.

## Design-to-production workflow

```text
Canonical business and API documents
-> UX/UI blueprint
-> Galileo AI/Figma high-fidelity design
-> Clickable prototype review
-> Exported UI code as Phase 4 visual reference
-> Clean production implementation in apps/counter-web
-> API integration and acceptance tests
```

Exported code must not be read as Phase 3 backend input, copied directly into production, become a runtime dependency, define business logic, replace state management, or change the API contract. It is consulted only during Phase 4 visual implementation. Production code is rewritten in `apps/counter-web` using the repository's existing stack and frozen contract boundaries.
