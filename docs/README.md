# Karaoke Webapp documentation

This directory is the documentation index for the Karaoke Webapp monorepo. It separates binding contracts from implementation notes, delivery planning, and the Counter Web UX/UI handoff so a reviewer can identify the source of truth before reading code.

## Start here

| Need                                     | Read                                             |
| ---------------------------------------- | ------------------------------------------------ |
| Understand the system boundaries         | [Architecture](architecture.md)                  |
| Implement or review an API operation     | [API contract guide](api-contract.md)            |
| Set up the repository and run checks     | [Development guide](development.md)              |
| See phase status and the next slice      | [Delivery roadmap](roadmap.md)                   |
| Review the completed backend foundation  | [Phase 2 foundation notes](phase2-foundation.md) |
| Review the complete internal backend API | [Phase 3 backend record](phase3-backend.md)      |
| Review Counter Web UX/UI decisions       | [UX/UI blueprint](ui-ux/README.md)               |

## Source-of-truth hierarchy

The following five documents are the approved Phase 1 contracts. They are not generated from the application and must not be changed to make an implementation appear compliant.

1. [Business specification v3.3.1](Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf) - operational behavior and Vietnamese terminology. The binding v3.3.1 appendix supersedes conflicting older text in the main PDF; sessions therefore have only `ACTIVE` and `COMPLETED`, never `CANCELLED`.
2. [Database design v1](database-design-v1.md) - relational invariants, state rules, money, inventory, and transaction requirements.
3. [OpenAPI v1](openapi-v1.yaml) - HTTP/SSE boundary, roles, request/response shapes, and Problem Details.
4. [Production readiness baseline v1](production-readiness-baseline-v1.md) - migration, reliability, security, and acceptance requirements.
5. [Internal DBML](karaoke-internal-v3.3.1-corrected.dbml) - visualization of the internal relational model; the relational design remains authoritative when the two differ.

When documents conflict, resolve the conflict at the contract level and record the decision before changing production code. Do not silently reinterpret a canonical contract in a feature document or UI mockup.

`openapi-v1.yaml` is the machine-readable HTTP authority. [api-contract.md](api-contract.md) explains it for humans and AI but must not introduce an endpoint, field, schema, permission, state, or error that OpenAPI does not define.

## Implementation and delivery notes

| Area                | Document                                         | What it answers                                                        |
| ------------------- | ------------------------------------------------ | ---------------------------------------------------------------------- |
| Platform boundaries | [Architecture](architecture.md)                  | What each app/package owns and which rules stay server-side            |
| Local workflow      | [Development guide](development.md)              | Tooling, migrations, seed, tests, Compose, and troubleshooting         |
| Foundation evidence | [Phase 2 foundation notes](phase2-foundation.md) | What the reviewed database/API foundation actually delivers            |
| Backend evidence    | [Phase 3 backend record](phase3-backend.md)      | What the frozen internal API implementation and acceptance deliver     |
| API implementation  | [API contract guide](api-contract.md)            | Role authority, operation matrix, transactions, errors, and coverage   |
| Delivery planning   | [Roadmap](roadmap.md)                            | Phase entry/exit criteria and current status                           |
| Counter Web design  | [UX/UI blueprint](ui-ux/README.md)               | Role-aware flows, states, traceability, and design-to-production rules |

## Documentation conventions

- Keep canonical contracts at the `docs/` root with stable filenames so links and review scripts remain deterministic.
- Put UX/UI artifacts under `docs/ui-ux/`; its README is the local index for that design stream.
- Keep status claims evidence-based. A roadmap or foundation note describes repository scope; it does not replace runtime acceptance evidence.
- Use only `DOCUMENTED`, `CONTRACTED`, `DESIGNED`, `IMPLEMENTED`, `TESTED`, `DEFERRED`, `OUT_OF_SCOPE`, or `BLOCKED`; do not introduce ambiguous legacy status labels.
- Use repository-relative Markdown links and update links in the same change when a document is renamed.
- Never commit secrets, environment files, generated build output, database dumps, or nested lockfiles.

## AI and implementation guardrails

- If a requested field, endpoint, role, state, error, or rule is absent from the canonical sources, report `CONTRACT_GAP` and stop the affected work.
- OWNER does not inherit CASHIER commands. Missing `x-roles` never means both roles or public access.
- OpenAPI presence means `CONTRACTED`, not that a controller exists. `DESIGNED` does not mean `IMPLEMENTED`.
- Never use DBML-generated SQL as a migration or use Figma/Galileo/design export as an API/database/business source.
- Design exports are Phase 4 visual inputs. Phase 3 backend work must not read them.
- Never use JavaScript `number` for BigInt/money/quantity/sequence values or round each billing line.
- Never hard-delete business history or add public booking, cancellation, VOID, refund, reversal, or another deferred feature.

## Current snapshot

- Phase 0: `IMPLEMENTED`, `TESTED`.
- Phase 1 canonical sources: `CONTRACTED`.
- Phase 2 database/backend foundation: `IMPLEMENTED`, `TESTED` for the reviewed scope.
- Phase 2.5 internal API/role freeze: `CONTRACTED`; Cashier/Owner functional UX: `DESIGNED`.
- Phase 3 internal business backend: `IMPLEMENTED`, `TESTED`; all 61 frozen operations have conformance coverage.
- Phase 4 Counter Web production integration remains `DOCUMENTED`. Client-side SSE action deduplication is `DEFERRED` to Phase 4.
- Public booking, VOID/refund/reversal, session cancellation, VAT, tips, mixed payment, and offline mutation remain `OUT_OF_SCOPE`.
