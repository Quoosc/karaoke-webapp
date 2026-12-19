<h1 align="center">Karaoke Nam Phong</h1>

<p align="center"><strong>Full-stack Karaoke Venue Management & Point of Sale</strong></p>

<p align="center">
  A real-time operations platform for managing karaoke rooms, cashier shifts, orders, inventory,
  billing, payments, and business reporting from a single system.
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" />
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" />
  <img alt="NestJS 11" src="https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white" />
  <img alt="PostgreSQL 18" src="https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql&logoColor=white" />
  <img alt="Prisma 7" src="https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" />
</p>

<p align="center">
  <a href="docs/counter-web-roadmap.md">Release Roadmap</a> ·
  <a href="docs/ui-ux/README.md">UI/UX Design</a> ·
  <a href="docs/openapi-v1.yaml">API Specification</a> ·
  <a href="https://github.com/Quoosc/karaoke-webapp/actions">GitHub Actions</a>
</p>

---

## Project Overview

Karaoke Nam Phong is an internal management web application designed around the daily operations of a
karaoke venue. Cashiers manage rooms, track singing sessions, add food and beverages, transfer or
merge rooms, reconcile orders, collect payments, and close shifts. Owners supervise live operations,
configure master data, manage inventory, review invoices, and monitor business reports.

The system combines a Vietnamese-language React counter application with a NestJS modular-monolith
API and PostgreSQL. Its engineering focus is transactional consistency across room usage, stock
allocations, billing, and payments, including situations where several cashiers operate at the same
time.

## Product Workflow

```mermaid
flowchart LR
    A["Open shift"] --> B["Open room"]
    B --> C["Manage orders and rooms"]
    C --> D["Review checkout"]
    D --> E["Confirm payment"]
    E --> F["Issue invoice"]
    F --> G["Reconcile and close shift"]
```

| Cashier workspace                                                             | Owner workspace                                                                               |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Shift and room status, point of sale, checkout, invoice history, stock lookup | Live room supervision, staff, room configuration, products, inventory, reports, audit history |

The active product is **Backend + Counter Web V1**. Interface specifications and screen flows are
available in the [UI/UX documentation](docs/ui-ux/README.md).

## Key Features

### Room & Session Management

- View live room states, start singing sessions, and apply configured room defaults.
- Transfer or merge active sessions while retaining room usage, order history, and stock allocation.
- Estimate charges, review checkout, and track room cleaning and availability.

### Point of Sale & Inventory

- Browse products by category, add beverages and other items, and adjust order quantities.
- Track main stock, loose stock, and room allocations using exact base-unit quantities.
- Support sealed beer cases, unused-item returns, stock purchases, adjustments, stocktakes, and
  inventory movement history.

### Billing, Payments & Invoices

- Calculate room charges, items, surcharges, and final totals on the backend.
- Reconcile orders before payment, with cash and bank-transfer confirmation.
- Issue paid invoices, browse invoice history, and request printing or reprinting.
- Preserve financial snapshots and paid invoice history.

### Shift Management

- Open a cashier shift, record opening cash, and review cash and bank-transfer revenue.
- Reconcile counted cash against theoretical cash and record any variance at shift close.
- Prevent closing while sessions or pending checkouts still require attention.

### Owner Administration & Reporting

- Manage cashier accounts, room types and rates, room defaults, product categories, units, and
  catalog entries.
- Manage inventory, surcharge configuration, and feature settings.
- Review room operations, revenue, invoices, shifts, stock reports, and audit history.

## Technical Highlights

### Transactional Room & Inventory Operations

The backend uses PostgreSQL transactions, deterministic lock ordering, and database constraints to
coordinate concurrent room commands, session transfers, merges, stock movements, and payments.
Allocated stock retains its original session reference throughout the billing lifecycle.

### Exact Financial Calculations

Monetary values use integer VND or exact PostgreSQL numeric types. The API serializes exact amounts
and quantities as decimal strings, while the browser formats values for display. Billing totals,
rounding, and payment validation remain authoritative on the server. Paid invoices and their line
items are immutable.

### Authentication & Authorization

The API provides cookie-based sessions, CSRF protection, Argon2 password hashing, and explicit
role-based authorization. The counter application has separate Cashier and Owner navigation and
route guards. Owner permissions cover administration and supervision, with operational cashier
commands restricted by the backend role contract.

### Contract-first REST API

The internal API is documented through OpenAPI v1, with 61 operations in the reviewed contract.
TypeScript API types are generated from the specification and consumed by the React application.
Idempotency keys protect retried commands, optimistic versions detect conflicting updates, and
Problem Details responses provide structured error handling.

### Real-time Operations

An authenticated Server-Sent Events (SSE) stream publishes changes through a transactional database
outbox. The frontend reconnects, resumes from its event cursor, deduplicates event IDs, and
refetches affected server state to keep room, shift, and inventory views synchronized.

## Architecture

```mermaid
flowchart LR
    OWNER["Owner"] --> WEB["Counter Web<br/>React · Vite"]
    CASHIER["Cashier"] --> WEB
    WEB -->|Same-origin HTTP and SSE| CADDY["Caddy"]
    CADDY -->|REST · OpenAPI| API["NestJS / Fastify API"]
    API -->|Prisma · SQL transactions| DB[("PostgreSQL 18")]
    DB -->|Transactional outbox| API
    API -.->|Live events| CADDY
    CADDY -.->|SSE| WEB
```

The repository uses a strict TypeScript monorepo with a modular backend, a dedicated operations SPA,
and small shared packages. A Next.js public-site scaffold is reserved for the future Public Web V2.

## Tech Stack

| Area                   | Technologies                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Counter frontend       | React 19, TypeScript 6, Vite 8                                                      |
| UI & styling           | Tailwind CSS 4, shared React UI components                                          |
| Routing & server state | React Router 7, TanStack Query 5                                                    |
| Forms & validation     | React Hook Form, Zod, class-validator                                               |
| Backend                | Node.js 24, NestJS 11, Fastify 5                                                    |
| Database               | PostgreSQL 18, Prisma 7                                                             |
| API & realtime         | REST, OpenAPI, generated TypeScript client, SSE                                     |
| Authentication         | Backend cookie sessions, CSRF, Argon2                                               |
| Testing & quality      | Jest, Vitest, React Testing Library, PostgreSQL integration tests, ESLint, Prettier |
| Infrastructure         | pnpm workspaces, Docker Compose, Caddy, GitHub Actions                              |

## Project Structure

```text
karaoke-webapp/
├── apps/
│   ├── api/                  # NestJS modules, Prisma schema and migrations
│   ├── counter-web/          # Cashier and Owner operations SPA
│   └── public-web/           # Next.js scaffold for future public features
├── packages/
│   ├── api-client/           # Generated OpenAPI types and API transport
│   ├── contracts/            # Shared application contracts
│   ├── ui/                   # Shared React UI primitives
│   └── config/               # TypeScript and ESLint configuration
├── docker/                   # App images and Caddy configuration
├── docs/                     # Business rules, architecture, API and UI/UX
├── scripts/                  # Contract generation and validation
├── .github/workflows/        # Continuous integration
├── compose.yml               # Database and full-stack development profiles
└── pnpm-workspace.yaml       # Monorepo workspace definition
```

## Getting Started

### Prerequisites

- Node.js 24.19.0
- Corepack and pnpm 11.21.0
- Git, Docker Engine or Docker Desktop, and Docker Compose v2

### 1. Clone & install

```bash
git clone https://github.com/Quoosc/karaoke-webapp.git
cd karaoke-webapp

corepack enable
corepack prepare pnpm@11.21.0 --activate
pnpm install --frozen-lockfile
```

### 2. Configure the environment

Copy [`.env.example`](.env.example) to `.env` in the repository root and configure the PostgreSQL
connection, local application origins, and bootstrap Owner credentials. Set an Owner password of at
least 12 characters before seeding.

| Variable                                                                               | Purpose                      |
| -------------------------------------------------------------------------------------- | ---------------------------- |
| `DATABASE_URL`                                                                         | PostgreSQL connection string |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`                   | Local database configuration |
| `BOOTSTRAP_OWNER_USERNAME`, `BOOTSTRAP_OWNER_DISPLAY_NAME`, `BOOTSTRAP_OWNER_PASSWORD` | Initial Owner account        |
| `VITE_API_URL`                                                                         | Counter API base URL         |
| `COUNTER_WEB_ORIGIN`, `PUBLIC_WEB_ORIGIN`                                              | Allowed application origins  |
| `VENUE_TIMEZONE`                                                                       | Venue business timezone      |

### 3. Initialize the database & run

Start Docker before running the following commands. Wait for PostgreSQL to become healthy before
applying the migration.

```bash
pnpm compose:up
pnpm db:generate
pnpm --filter @karaoke/api exec prisma migrate deploy
pnpm db:seed
pnpm dev
```

The seed creates the bootstrap Owner and initializes five disabled feature flags. Sign in as the
Owner to configure rooms, products, inventory, and cashier accounts before opening the first shift.

| Service             | Local URL                                                           |
| ------------------- | ------------------------------------------------------------------- |
| Counter Web         | [localhost:5173](http://localhost:5173)                             |
| API                 | [localhost:3001/api/v1](http://localhost:3001/api/v1)               |
| API health          | [localhost:3001/api/v1/health](http://localhost:3001/api/v1/health) |
| Swagger UI          | [localhost:3001/docs](http://localhost:3001/docs)                   |
| Public Web scaffold | [localhost:3000](http://localhost:3000)                             |
| PostgreSQL          | `localhost:5432`                                                    |

### 4. Run the full stack with Docker

After initializing the database, the complete containerized stack can be started on the local
machine using the full Compose profile. Stop the host development processes first to free the
published ports.

```bash
docker compose --profile full up --build -d
docker compose --profile full ps
```

Open [counter.localhost:8080](http://counter.localhost:8080/) to access the Counter Web through Caddy.
The reverse proxy serves the counter and routes `/api/v1` and SSE requests to the same origin.

Stop the stack when finished.

```bash
docker compose --profile full stop
```

## Quality & Verification

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm format:check
pnpm api:conformance
pnpm api:generate:check
```

The PostgreSQL integration suite also supports opt-in execution against a dedicated clean test
database. See the [development guide](docs/development.md) for migration, test environment, and
runtime instructions.

The latest local release-candidate verification recorded **282 passing tests**, comprising 251 API
tests, 29 counter frontend tests, and 2 API client tests. Lint, type checking, builds, and
61-operation OpenAPI conformance passed. Selected Chromium journeys covered multi-cashier shift
reconciliation, sealed beer allocation, item returns after room merging, and protected invoice
pricing. See the [release checklist](docs/counter-web-release-checklist.md) for acceptance evidence
and remaining release work.

## Release Status

| Scope                                                          | Status                              |
| -------------------------------------------------------------- | ----------------------------------- |
| Internal REST API                                              | IMPLEMENTED, TESTED                 |
| Cashier and Owner operations                                   | IMPLEMENTED, TESTED (core journeys) |
| Full UI/UX design and device acceptance                        | Pending broader validation          |
| Physical printing, production deployment and operational pilot | Pending acceptance                  |
| Public Web V2 and customer booking                             | DEFERRED                            |

The current delivery is an internal release candidate. Production readiness includes a live
operational pilot, physical receipt printing, visual acceptance, HTTPS, secrets, monitoring,
backup and recovery verification.

## Documentation & Project Links

- **Repository:** [Quoosc/karaoke-webapp](https://github.com/Quoosc/karaoke-webapp)
- **Documentation hub:** [docs/README.md](docs/README.md)
- **Business specification:** [Karaoke Webapp v3.3.1](docs/Dac-ta-nghiep-vu-Karaoke-Webapp-v3.3.1.pdf)
- **Architecture:** [System architecture](docs/architecture.md)
- **Database:** [Database Design v1](docs/database-design-v1.md) · [ERD (DBML)](docs/karaoke-internal-v3.3.1-corrected.dbml)
- **API:** [OpenAPI v1](docs/openapi-v1.yaml) · [API contract](docs/api-contract.md)
- **Design:** [UI/UX documentation](docs/ui-ux/README.md)
- **Roadmaps:** [Counter Web V1](docs/counter-web-roadmap.md) · [Public Web V2](docs/public-web-roadmap.md)
- **Release:** [Release checklist](docs/counter-web-release-checklist.md) · [Pilot runbook](docs/counter-web-pilot-runbook.md)
- **Development:** [Local setup and testing](docs/development.md)
