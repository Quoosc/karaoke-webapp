# Karaoke Webapp V3.3

Monorepo foundation for an internal karaoke venue operations system. Phase 0, Phase 1, and Phase 2 are complete at the platform, contract, database, and backend-foundation level. Counter Web business UI has not been implemented.

## Project status

- **Phase 0 - COMPLETE:** Node 24.19.0, pnpm 11, Docker Compose, Caddy, CI, and app/package scaffolds.
- **Phase 1 - COMPLETE:** v3.3.1 business rules, relational design, OpenAPI, production baseline, and canonical DBML visualization.
- **Phase 2 - COMPLETE:** PostgreSQL/Prisma migration, bootstrap seed, database invariants, NestJS/Fastify foundation, exact serialization, reliability primitives, and authenticated/replayable SSE foundation.
- **Phase 2.5 - NEXT:** Counter Web UX/UI Blueprint is `UI_UX_BLUEPRINT: READY`; `CASHIER_FIGMA_DESIGN: IN_PROGRESS`.

Full authentication use cases, cashier management, shift/room/session/catalog/inventory/checkout/payment/report endpoints, Counter Web business UI, public booking, and production deployment remain future scope. The current foundation is not a claim that the whole system is production-ready.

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

The default Compose command starts PostgreSQL only. Use `docker compose --profile full up --build -d` for the complete stack. Through Caddy, `localhost` serves Public Web, `counter.localhost` serves Counter Web, and `/api/*` is proxied to the API.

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
  counter-web/  Vite + React internal SPA scaffold
  public-web/   Next.js public site placeholder
packages/
  api-client/   Minimal API transport boundary
  contracts/    Selected shared contracts
  ui/           Shared neutral React primitives
  config/       TypeScript and ESLint configs
docker/         App images and Caddy configuration
docs/           Canonical contracts, architecture, roadmap, and UX/UI blueprint
```

See [development.md](docs/development.md) for migration, seed, integration-test, and Compose guidance. See [architecture.md](docs/architecture.md) for boundaries and data rules, [roadmap.md](docs/roadmap.md) for phase status, and [ui-ux/README.md](docs/ui-ux/README.md) for the Counter Web design handoff.

## Setup notes

- Use only the root `pnpm-lock.yaml`; do not run `npm install` or `yarn` in an app.
- API health requires a real PostgreSQL connection.
- Do not place secrets in tracked files. Use `.env` locally and keep it ignored.
