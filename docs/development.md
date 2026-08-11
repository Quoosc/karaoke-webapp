# Hướng dẫn phát triển

## Yêu cầu

- Node.js 24 LTS (bản patch mới nhất)
- Corepack và pnpm 11.21.0
- Git
- Docker Engine/Desktop với Docker Compose v2

Kích hoạt package manager đã khóa:

```text
corepack enable
corepack prepare pnpm@11.21.0 --activate
pnpm install
```

Sao chép `.env.example` thành `.env`; không commit file `.env`.

## Luồng local thông thường

```text
pnpm compose:up
pnpm db:generate
pnpm dev
```

`pnpm dev` build các shared package trước, sau đó chạy song song API (`3001`), Counter Web (`5173`) và Public Web (`3000`). API chỉ healthy khi PostgreSQL sẵn sàng.

Chạy riêng một app:

```text
pnpm --filter @karaoke/api dev
pnpm --filter @karaoke/counter-web dev
pnpm --filter @karaoke/public-web dev
```

## Chất lượng và database

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm format:check

pnpm db:generate
pnpm db:migrate:dev
pnpm db:studio
```

Chỉ chạy `db:migrate:dev` khi có model nghiệp vụ thật. Phase 0 không có migration rỗng.

## Docker

Database-only:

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

Caddy nghe tại `8080`: public web dùng host `localhost`, counter web dùng `counter.localhost`, API/Swagger dùng `api.localhost`. Ba app cũng map trực tiếp về các port local chuẩn.

## E2E được hoãn

Phase 0 chưa có luồng nghiệp vụ đủ giá trị để duy trì Playwright test. Khi có luồng đầu tiên, thêm `@playwright/test`, tạo `playwright.config.ts`, rồi chỉ cài browser cần dùng bằng `pnpm exec playwright install chromium`; không tải browser trong bootstrap này.

## Xử lý lỗi thường gặp

- `Unsupported engine`: xác nhận `node --version` là Node 24; không hạ `engines` để né lỗi.
- `pnpm is not recognized`: chạy hai lệnh Corepack ở trên rồi mở terminal mới nếu cần.
- Port `5432` bận: dừng PostgreSQL khác hoặc đặt `POSTGRES_PORT` trong `.env`, đồng thời cập nhật host port trong `DATABASE_URL`.
- API health trả `503`: chạy `docker compose ps postgres`, xem log database và kiểm tra `DATABASE_URL`.
- Prisma Client chưa tồn tại: chạy `pnpm db:generate` trước type-check/build API.
- Docker build báo lockfile thay đổi: chạy `pnpm install` ở root và dùng đúng pnpm 11.21.0.
