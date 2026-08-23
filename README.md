# Karaoke Webapp V3.3

Monorepo for an internal karaoke venue operations system. Backend + Counter Web V1 is the active delivery target; Public Web V2 remains deferred.

## Project status

- **Phase 0 - IMPLEMENTED/TESTED:** Node 24.19.0, pnpm 11, Docker Compose, Caddy, CI, and app/package scaffolds.
- **Phase 1 - CONTRACTED:** v3.3.1 business rules, relational design, OpenAPI, production baseline, and canonical DBML visualization.
- **Phase 2 - IMPLEMENTED/TESTED:** PostgreSQL/Prisma migration, bootstrap seed, database invariants, NestJS/Fastify foundation, exact serialization, reliability primitives, and authenticated/replayable SSE foundation.
- **Phase 2.5 - CONTRACTED/DESIGNED:** Internal API/role contract is frozen and Cashier/Owner functional UX is designed.
- **Phase 3/3.1 - IMPLEMENTED/TESTED:** The frozen 61-operation internal backend, generated client, authentication, transactions, reports, settings, audit and SSE acceptance are complete for the reviewed boundary.
- **Phase 4 - IMPLEMENTED:** Counter Web production routes, cookie/CSRF auth, role guards, Cashier/Owner workflows, exact values, API integration and Caddy/SSE runtime are implemented. Browser visual UAT remains pending.
- **Phase 5 - BLOCKED:** Browser visual, responsive, accessibility, Console and Network acceptance requires a browser backend.

Public booking, public API, promotion, deployment, and other deferred features remain future scope. An OpenAPI operation is `CONTRACTED`; its implementation status is tracked in the [Counter Web roadmap](docs/counter-web-roadmap.md).

## Requirements

- Node.js 24.19.0 (see `.nvmrc`)
- Corepack + pnpm 11.21.0
- Docker and Docker Compose v2
- Git

## Quick start

```text
corepack enable
corepack prepare pnpm@11.21.0 --activate
pnpm install
```

Copy `.env.example` to `.env`, then:

```text
pnpm compose:up
pnpm db:generate
pnpm dev
```

| Component   | Local URL                             |
| ----------- | ------------------------------------- |
| Public Web  | `http://localhost:3000`               |
| Counter Web | `http://localhost:5173`               |
| API         | `http://localhost:3001/api/v1`        |
| API health  | `http://localhost:3001/api/v1/health` |
| Swagger     | `http://localhost:3001/docs`          |
| PostgreSQL  | `localhost:5432`                      |
| Caddy       | `http://localhost:8080`               |

The default Compose command starts PostgreSQL only. Use `docker compose --profile full up --build -d` for the complete stack. Through Caddy, `localhost` serves Public Web, `counter.localhost` serves Counter Web, and `counter.localhost:8080/api/*` is proxied to the API. Counter Web uses same-origin `/api/v1`; direct API/Swagger ports remain available for diagnostics.

## Main commands

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm format
pnpm format:check

pnpm db:generate
pnpm db:migrate:dev
pnpm db:studio
pnpm db:seed

pnpm compose:up
pnpm compose:logs
pnpm compose:down
```

Use `prisma migrate deploy` for CI/production-like databases. Use `db:migrate:dev` only when intentionally authoring and reviewing a new migration. Seed only creates the bootstrap Owner and five disabled feature flags; it does not invent rooms, products, prices, or opening inventory.

## Repository layout

```text
apps/
  api/          NestJS + Fastify + Prisma
  counter-web/  Vite + React internal SPA
  public-web/   Next.js public site placeholder
packages/
  api-client/   Minimal API transport boundary
  contracts/    Selected shared contracts
  ui/           Shared neutral React primitives
  config/       TypeScript and ESLint configs
docker/         App images and Caddy configuration
docs/           Documentation hub, canonical contracts, architecture, roadmap, and UX/UI blueprint
```

Start with the [documentation hub](docs/README.md). The [roadmap index](docs/roadmap.md) links the active [Backend + Counter Web V1 roadmap](docs/counter-web-roadmap.md) and deferred [Public Web V2 roadmap](docs/public-web-roadmap.md). Read [api-contract.md](docs/api-contract.md) before implementing an OpenAPI operation; use [development.md](docs/development.md) for migration, seed, integration-test and runtime guidance.

## Setup notes

- Use only the root `pnpm-lock.yaml`; do not run `npm install` or `yarn` in an app.
- API health requires a real PostgreSQL connection.
- Do not place secrets in tracked files. Use `.env` locally and keep it ignored.
