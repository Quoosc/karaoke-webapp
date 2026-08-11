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
