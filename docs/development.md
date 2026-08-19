# Development guide

## Requirements

- Node.js 24.19.0, locked by `.nvmrc` and the Docker/CI images
- Corepack and pnpm 11.21.0
- Git
- Docker Engine/Desktop with Docker Compose v2

Activate the repository package manager:

```text
corepack enable
corepack prepare pnpm@11.21.0 --activate
pnpm install
```

Copy `.env.example` to `.env`; never commit `.env`.

## Local development

```text
pnpm compose:up
pnpm db:generate
pnpm dev
```

`pnpm dev` builds shared packages, then runs API (`3001`), Counter Web (`5173`), and Public Web (`3000`). API health requires PostgreSQL. For acceptance, use Node 24.19.0; a different local Node version is only a baseline and is not final evidence.

To run one app:

```text
pnpm --filter @karaoke/api dev
pnpm --filter @karaoke/counter-web dev
pnpm --filter @karaoke/public-web dev
```

## Quality commands

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm format:check
```

## Migration, seed, and database tests

Use the reviewed migration in CI/production-like environments:

```text
pnpm --filter @karaoke/api exec prisma migrate deploy
pnpm --filter @karaoke/api exec prisma migrate status
pnpm --filter @karaoke/api exec prisma validate
pnpm db:generate
pnpm db:seed
```

Use `pnpm db:migrate:dev` only when intentionally creating a new migration and reviewing the result. The seed requires `DATABASE_URL`, `BOOTSTRAP_OWNER_USERNAME`, `BOOTSTRAP_OWNER_DISPLAY_NAME`, and `BOOTSTRAP_OWNER_PASSWORD`. It is idempotent and creates only the bootstrap Owner and five disabled feature flags; it does not create rooms, products, prices, or opening inventory. Rerunning seed does not rotate the password hash of an existing Owner.

Database integration tests are explicitly opt-in:

```text
RUN_DB_INTEGRATION_TESTS=true corepack pnpm --filter @karaoke/api test
```

The exact-value HTTP test route is mounted only when both `NODE_ENV=test` and `ENABLE_TEST_ONLY_ROUTES=true`; a production process always returns `404`. It is a test-only serialization probe, not a business API.

## Contract validation

Before implementing a Phase 3 slice, read `docs/openapi-v1.yaml` and `docs/api-contract.md`. Validate that OpenAPI parses, local `$ref` values resolve, operation IDs are unique, login is the only public operation, every protected operation has explicit `x-roles`, and no schema uses `format: int64`. Run the repository Markdown-link audit and `pnpm format:check` after documentation changes.

Use only the frozen evidence vocabulary: `DOCUMENTED`, `CONTRACTED`, `DESIGNED`, `IMPLEMENTED`, `TESTED`, `DEFERRED`, `OUT_OF_SCOPE`, and `BLOCKED`. OpenAPI presence means `CONTRACTED`; controller/service/test evidence is required for stronger statuses.

Figma, Galileo, generated UI, HTML/CSS exports, and design-reference folders are Phase 4 visual inputs. Do not read them while implementing Phase 3 backend slices, and never derive API, database, role, or business rules from them.

## Docker

Database only:

```text
docker compose up -d postgres
docker compose ps
docker compose logs -f postgres
```

Full stack:

```text
docker compose --profile full up --build -d
docker compose --profile full ps
```

Caddy listens on `8080`: Public Web uses host `localhost`, Counter Web uses `counter.localhost`, and API/Swagger use `api.localhost`. Counter same-origin `/api/*` is proxied to API. The services also expose their direct local ports. If those ports are occupied, use a separate Compose project or stop the conflicting stack; do not silently claim an HTTP smoke test against the wrong service.

## Common issues

- `Unsupported engine`: verify `node --version` is `24.19.0`; do not lower the engine constraint.
- `pnpm is not recognized`: run the Corepack commands above in a new terminal.
- Port `5432` is busy: stop the other PostgreSQL or set `POSTGRES_PORT` and update `DATABASE_URL`.
- API health is `503`: inspect `docker compose ps postgres`, database logs, and `DATABASE_URL`.
- Prisma Client is missing: run `pnpm db:generate`.
- Docker reports a changed lockfile: run the root install with pnpm 11.21.0 and keep the single root lockfile.
