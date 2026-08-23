# Development guide

## Requirements

- Node.js `24.19.0`, locked by `.nvmrc`, Dockerfiles and CI.
- Corepack with pnpm `11.21.0`.
- Git and Docker Engine/Desktop with Docker Compose v2.

Use the repository package manager only:

```text
corepack enable
corepack prepare pnpm@11.21.0 --activate
corepack pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env` for local secrets; never commit `.env` or credentials.

## Local development

```text
corepack pnpm compose:up
corepack pnpm db:generate
corepack pnpm dev
```

`dev` builds shared packages and starts API (`3001`), Counter Web (`5173`) and Public Web (`3000`). For acceptance, use Node 24.19.0; a different local Node version is only a baseline and is not final evidence.

Run one app when needed:

```text
corepack pnpm --filter @karaoke/api dev
corepack pnpm --filter @karaoke/counter-web dev
corepack pnpm --filter @karaoke/public-web dev
```

## Quality commands

```text
corepack pnpm format:check
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm audit --prod
```

Do not create or expand test source as part of ordinary feature work unless the task explicitly changes that policy. Existing tests may be run unchanged. Browser UAT is manual and must not be replaced with a new automation suite.

## Migration, seed and existing integration tests

Use the reviewed migration in CI/production-like environments:

```text
corepack pnpm --filter @karaoke/api exec prisma migrate deploy
corepack pnpm --filter @karaoke/api exec prisma migrate status
corepack pnpm --filter @karaoke/api exec prisma validate
corepack pnpm db:generate
corepack pnpm db:seed
```

The seed requires `DATABASE_URL`, `BOOTSTRAP_OWNER_USERNAME`, `BOOTSTRAP_OWNER_DISPLAY_NAME`, and `BOOTSTRAP_OWNER_PASSWORD`. It is idempotent and creates only the bootstrap Owner and five disabled feature flags; it does not invent rooms, products, prices, or opening inventory.

The existing database integration suite is opt-in and must run against a clean PostgreSQL 18 database when acceptance requires it:

```text
RUN_DB_INTEGRATION_TESTS=true corepack pnpm --filter @karaoke/api test
```

Do not edit test source or add a test to make a failure disappear. Report suite/test counts and skipped cases separately.

## Contract validation

Before implementing a business slice, read the canonical sources through [the documentation hub](README.md), then validate the frozen OpenAPI and API mapping. OpenAPI presence is `CONTRACTED`; controller, runtime and test evidence are required for `IMPLEMENTED`/`TESTED`.

The exact-value HTTP test-only route is mounted only when `NODE_ENV=test` and `ENABLE_TEST_ONLY_ROUTES=true`; production always returns `404`. It is not a business API.

Figma/Galileo and exported UI code are visual references only. Do not derive API, database, authorization, or business rules from them.

## Full Compose and Caddy

Database only:

```text
docker compose up -d postgres
docker compose ps
```

Full stack:

```text
docker compose --profile full up --build -d
docker compose --profile full ps
```

Caddy listens on `http://localhost:8080`. `localhost` serves Public Web; `counter.localhost` serves Counter Web; `counter.localhost:8080/api/*` and `/api/v1/events/stream` proxy to API; `api.localhost` serves the direct API virtual host. Counter Web builds with same-origin `/api/v1`, while direct API ports remain available for diagnostics.

## Runtime/manual acceptance

Use real HTTP/SQL/runtime checks after the stack is healthy:

1. Check Node, pnpm, Docker, PostgreSQL and service health.
2. Verify direct and Caddy health, Swagger, deep-link SPA fallback, security headers and same-origin API.
3. Exercise existing acceptance setup for Cashier and Owner journeys: shift, rooms, sessions, estimate, transfer, merge, checkout/payment, cleaning, invoice/reprint, inventory and management.
4. Verify cookies, CSRF, CORS allow/deny, role boundaries, Problem Details and idempotency/version headers.
5. Verify SSE authentication, replay, decimal cursor, heartbeat, no proxy buffering and reconnect behavior.
6. Inspect bundle/network for wrong-origin API calls, mock data, bearer tokens and BigInt/Decimal coercion.

Use ephemeral scripts outside the repository and remove them after use. If no browser backend is available, record browser visual/manual acceptance as `NOT_AVAILABLE` or `BLOCKED`; do not claim it passed.

## Common issues

- `Unsupported engine`: verify Node `24.19.0`; do not lower the engine constraint.
- `pnpm is not recognized`: run the Corepack commands above in a new terminal.
- Port `5432` is busy: stop the other PostgreSQL or use an isolated Compose project.
- API health is `503`: inspect PostgreSQL health, logs and `DATABASE_URL`.
- Prisma Client is missing: run `corepack pnpm db:generate`.
- Docker reports a changed lockfile: use pnpm `11.21.0` and keep only the root lockfile.
