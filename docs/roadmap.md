# Delivery roadmap index

`ACTIVE PRIORITY: Backend + Counter Web V1`
`DEFERRED: Public Web V2`

This file is an index, not a second source of phase detail. The two roadmap files below are the only delivery-tracking authorities. Canonical business, database, HTTP/SSE, and production-readiness documents remain authoritative for behavior.

| Roadmap                                            | Scope                                                              | Status                                                      | Next gate                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------- |
| [Backend + Counter Web V1](counter-web-roadmap.md) | Internal platform, contracts, backend, Counter Web and browser UAT | IMPLEMENTED through Phase 4; Phase 5 BLOCKED on browser UAT | Run the Phase 5 browser checklist and stabilize P0/P1/P2 findings |
| [Public Web V2](public-web-roadmap.md)             | Public content, public API, booking and promotion context          | DEFERRED                                                    | Counter Web V1 acceptance and a separate public contract          |

## Operating rules

- Counter Web is the active delivery target. Public Web is not implemented in parallel and is not a blocker for internal operations.
- The five canonical sources in `docs/` outrank implementation notes, roadmaps, and visual references.
- A roadmap status never replaces runtime evidence. Use `DOCUMENTED`, `CONTRACTED`, `DESIGNED`, `IMPLEMENTED`, `TESTED`, `DEFERRED`, `OUT_OF_SCOPE`, and `BLOCKED` precisely.
- Update the relevant roadmap after each task; do not create another phase report or duplicate status document.
- Do not add public booking, VAT, tips, mixed payment, VOID, refund, reversal, cancellation, or offline mutation to the internal V1 contract.

## Canonical source order

1. [Business specification v3.3.1](Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf) and its binding clarification.
2. [Database Design v1](database-design-v1.md).
3. [OpenAPI v1](openapi-v1.yaml).
4. [Production readiness baseline v1](production-readiness-baseline-v1.md).
5. [Corrected internal DBML](karaoke-internal-v3.3.1-corrected.dbml), for relationship visualization only.
6. [Human-readable API contract](api-contract.md), which cannot expand OpenAPI.

The [documentation hub](README.md) explains how to choose the right source before implementation.
