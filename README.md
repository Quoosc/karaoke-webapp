# Karaoke Webapp V3.3

Nền tảng monorepo cho hệ thống quản lý và đặt phòng karaoke. Phase 0 cung cấp ba ứng dụng chạy được, PostgreSQL/Prisma, Docker, CI và các guardrail kiến trúc; chưa có tính năng nghiệp vụ.

## Yêu cầu môi trường

- Node.js 24 LTS
- Corepack + pnpm 11.21.0
- Docker và Docker Compose v2
- Git

## Bắt đầu nhanh

```text
corepack enable
corepack prepare pnpm@11.21.0 --activate
pnpm install
```

Sao chép `.env.example` thành `.env`, sau đó:

```text
pnpm compose:up
pnpm db:generate
pnpm dev
```

| Thành phần  | URL local                             |
| ----------- | ------------------------------------- |
| Public Web  | `http://localhost:3000`               |
| Counter Web | `http://localhost:5173`               |
| API         | `http://localhost:3001/api/v1`        |
| API health  | `http://localhost:3001/api/v1/health` |
| Swagger     | `http://localhost:3001/docs`          |
| PostgreSQL  | `localhost:5432`                      |

## Lệnh chính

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

pnpm compose:up
pnpm compose:logs
pnpm compose:down
```

`pnpm db:migrate:dev` chỉ dùng sau khi thêm model thật và phải review migration. Phase 0 cố ý không tạo business schema/migration rỗng.

## Cấu trúc

```text
apps/
  api/          NestJS + Fastify + Prisma
  counter-web/  Vite + React internal SPA
  public-web/   Next.js public site
packages/
  api-client/   API transport boundary; OpenAPI generation deferred
  contracts/    Selected shared contracts
  ui/           Shared neutral React primitives
  config/       TypeScript and ESLint configs
docker/         App images and Caddy configuration
docs/           Architecture and development notes
```

Xem [hướng dẫn phát triển](docs/development.md) để chạy từng app, dùng full Compose và xử lý lỗi. Các quyết định dữ liệu, bảo mật và module tương lai nằm trong [tài liệu kiến trúc](docs/architecture.md).

## Ghi chú setup

- Chỉ dùng root `pnpm-lock.yaml`; không chạy `npm install` hoặc `yarn` trong app.
- API validate môi trường khi khởi động và cần PostgreSQL thật để health check trả `200`.
- Compose mặc định chỉ chạy PostgreSQL. Dùng `docker compose --profile full up --build -d` để chạy toàn stack và Caddy ở port `8080`.
- Nếu Node local không phải 24, cài đúng Node 24 LTS bằng trình quản lý phiên bản của hệ điều hành rồi kích hoạt lại Corepack.
