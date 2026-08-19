# Repository guidance

Karaoke Webapp is a TypeScript-strict pnpm monorepo for a karaoke venue. It contains a NestJS/Fastify modular-monolith API, a Vite/React internal SPA, a Next.js public site, PostgreSQL/Prisma, and small shared packages.

## Layout and commands

- Apps: `apps/api`, `apps/counter-web`, `apps/public-web`.
- Packages: `packages/api-client`, `packages/contracts`, `packages/ui`, `packages/config`.
- Use pnpm only; keep the sole `pnpm-lock.yaml` at the root.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` after relevant changes.
- Database commands: `pnpm db:generate`, `pnpm db:migrate:dev`, `pnpm db:studio`.

## Durable constraints

- Keep TypeScript strict. Do not move money, inventory, shift, invoice, or authorization rules into a frontend.
- Store VND as `BIGINT` or `NUMERIC(18,0)`, never floating point. A `PAID` invoice and its lines are immutable.
- Commit and review migrations; never auto-synchronize a production schema.
- Do not add Redis, Kafka, RabbitMQ, Kubernetes, GraphQL, Redux, microservices, or replacement frameworks without an explicit requirement.
- Explain every new production dependency. Do not create nested lockfiles.
- Preserve user changes. Do not commit or push unless the user explicitly requests it.

## Contract guardrails

- Read the binding v3.3.1 PDF appendix, `docs/database-design-v1.md`, and `docs/openapi-v1.yaml` before implementing a business slice. The appendix supersedes older conflicting PDF text.
- Treat `docs/openapi-v1.yaml` as the machine-readable HTTP/SSE authority and `docs/api-contract.md` as its human-readable mapping. Report `CONTRACT_GAP` and stop the affected work instead of inventing a field, endpoint, role, state, error, or rule.
- `OWNER` is administrative/supervisory and does not inherit `CASHIER` commands. Authorization comes from the backend session and explicit OpenAPI `x-roles`, never from UI visibility or a role selector.
- DBML and Figma/Galileo/design exports are references only. Never generate a migration from DBML or derive API/database/business rules from visual exports. Design exports are Phase 4 inputs and must not be read as Phase 3 backend instructions.
- Never coerce BigInt, exact money, quantity, or numeric identity values to JavaScript `number`; never round individual billing lines.
- Use soft-disable for managed master data. Never hard-delete business history, mutate `PAID` invoices or `CLOSED` shifts, or add deferred features such as public booking, cancellation, VOID, refund, or reversal.
- Use the evidence vocabulary `DOCUMENTED`, `CONTRACTED`, `DESIGNED`, `IMPLEMENTED`, `TESTED`, `DEFERRED`, `OUT_OF_SCOPE`, and `BLOCKED`. Do not claim `IMPLEMENTED` or `TESTED` without matching code or test evidence.
