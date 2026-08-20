# @karaoke/api-client

Typed internal API transport generated from `docs/openapi-v1.yaml`. Run `pnpm api:generate` after an approved contract change. `openapi-fetch` consumes the generated path/operation types while the package adds only cookie-session defaults and validated `Idempotency-Key`/`If-Match` helpers.
