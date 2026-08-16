# Delivery roadmap

This roadmap describes delivery status, not a promise that a foundation module is a finished business use case. Canonical business and technical contracts remain the source of truth.

| Phase | Scope                            | Current status | Entry criteria                 | Exit criteria                                                                         |
| ----- | -------------------------------- | -------------- | ------------------------------ | ------------------------------------------------------------------------------------- |
| 0     | Platform bootstrap               | COMPLETE       | -                              | Runtime, CI, Compose, Caddy, and scaffolds healthy                                    |
| 1     | Business and technical contracts | COMPLETE       | Phase 0                        | Canonical PDF, Database Design, OpenAPI, Production Baseline, and DBML approved       |
| 2     | Database/backend foundation      | COMPLETE       | Phase 1                        | Reviewed migration, invariants, seed, reliability primitives, and SSE acceptance pass |
| 2.5   | Counter UX/UI Blueprint          | NEXT           | Phase 1 and Phase 2            | UX flows, screen/state inventory, and Figma prototype handoff approved                |
| 3     | Core business backend            | PLANNED        | Phase 2 plus relevant UX flows | Authentication and core commands integrated and tested                                |
| 4     | Counter Web implementation       | PLANNED        | API slices plus approved UI    | Operational UI integrated and end-to-end tested                                       |
| 5     | UAT, hardening, and deployment   | PLANNED        | Internal MVP complete          | UAT, security, backup/restore, and deployment gates pass                              |

## Phase 2.5 guidance

Phase 2.5 is not a requirement to design every screen before writing backend code. UX flows and the data/state needed for a vertical slice should be settled before that slice is implemented. Phase 2.5 and Phase 3 may overlap by vertical slice.

Public booking and public API remain deferred and are not part of the current Counter Web blueprint. The Blueprint is functional design input for Galileo AI/Figma; it is not a high-fidelity visual decision made by the repository.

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

Exported code must not be copied directly into production, become a runtime dependency, define business logic, replace state management, or change the API contract. The production implementation is rewritten in `apps/counter-web` using the repository's existing Vite, React, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod, and shared client/contract boundaries. A future reference folder may be named `design-references/cashier-figma-export/`; no placeholder export is created in this phase.
