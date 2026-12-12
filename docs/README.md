# Karaoke Webapp documentation

This directory separates binding contracts, implementation guidance, and delivery roadmaps. Start with the roadmap index, then use the canonical source that owns the question you are answering.

## Start here

| Need                                           | Read                                          |
| ---------------------------------------------- | --------------------------------------------- |
| Current delivery priority and phase status     | [Roadmap index](roadmap.md)                   |
| Backend + Counter Web V1 scope and acceptance  | [Counter Web roadmap](counter-web-roadmap.md) |
| Future Public Web context                      | [Public Web roadmap](public-web-roadmap.md)   |
| System boundaries and data ownership           | [Architecture](architecture.md)               |
| Repository setup, migration and runtime checks | [Development guide](development.md)           |
| Internal HTTP/SSE operation mapping            | [API contract guide](api-contract.md)         |
| Counter Web design and UAT reference           | [UX/UI index](ui-ux/README.md)                |

## Canonical source hierarchy

These five documents are the approved Phase 1 sources and must not be changed to make implementation appear compliant:

1. [Business specification v3.3.1](Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf), including its binding clarification.
2. [Database Design v1](database-design-v1.md).
3. [OpenAPI v1](openapi-v1.yaml).
4. [Production readiness baseline v1](production-readiness-baseline-v1.md).
5. [Corrected internal DBML](karaoke-internal-v3.3.1-corrected.dbml), for relationship visualization only.

When sources conflict, stop the affected work with `CONTRACT_BLOCKED`/`CONTRACT_GAP` and record the decision. `openapi-v1.yaml` is the machine-readable HTTP/SSE authority; [api-contract.md](api-contract.md) is a human-readable mapping and may not add operations, fields, roles, states, errors, or permissions.

## Current snapshot

- Phase 0: `IMPLEMENTED`, `TESTED`.
- Phase 1: `CONTRACTED`.
- Phase 2: `IMPLEMENTED`, `TESTED` for the reviewed foundation scope.
- Phase 2.5: `CONTRACTED`, `DESIGNED`.
- Phase 3 and 3.1: `IMPLEMENTED`, `TESTED` for the frozen internal API boundary and corrective acceptance.
- Phase 4 Counter Web: Core Cashier/Owner paths are implemented. The production dependency audit passed after remediation.
- Phase 5 Counter Web UAT: Core browser journeys passed on an isolated stack. See the Counter Web roadmap for the exact screen coverage, unverified design details and production prerequisites.
- Public Web V2: `DEFERRED`.

## Documentation conventions

- Keep canonical contracts at the `docs/` root with stable filenames.
- Keep UX/UI references under `docs/ui-ux/`; visual exports are not business, API, database, or authorization authorities.
- Use evidence vocabulary precisely: `DOCUMENTED`, `CONTRACTED`, `DESIGNED`, `IMPLEMENTED`, `TESTED`, `DEFERRED`, `OUT_OF_SCOPE`, and `BLOCKED`.
- A roadmap status never replaces command, HTTP, SQL, test, or browser evidence.
- Keep one root `pnpm-lock.yaml`; never commit `.env`, credentials, dumps, generated build output, coverage, cache, or nested lockfiles.
- OWNER does not inherit CASHIER commands. Money, inventory, shifts, invoices, sessions, and authorization remain backend responsibilities.
- Do not introduce public booking, cancellation, VOID, refund, reversal, VAT, tips, mixed payment, or offline mutation into Internal V1.
