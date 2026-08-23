# Counter Web

Production Vite/React SPA for the venue's internal `CASHIER` and `OWNER` workflows. The app consumes the generated OpenAPI client and keeps all authorization, money, stock, shift, invoice, and session decisions on the API.

## Runtime boundary

- Counter Web is served at `http://counter.localhost:8080` by Caddy in Full Compose.
- HTTP and SSE use the same-origin `/api/v1` base path. No bearer token is stored in browser storage.
- Authentication uses the backend session cookie. Mutations send the CSRF cookie value as `X-CSRF-Token`.
- Commands generate `Idempotency-Key`; versioned updates send `If-Match`.
- VND, BigInt identity values, and Prisma Decimal values remain strings end to end.
- Problem Details are converted into stable, user-facing error and conflict states.
- SSE reconnects with `Last-Event-ID`, retains its decimal cursor in `sessionStorage`, and deduplicates stable UUID `eventId` values in memory.

## Route ownership

| Persona                  | Routes                                                                                            | Main responsibilities                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Public auth              | `/login`                                                                                          | Login and session recovery                                                                           |
| CASHIER gate             | `/open-shift`                                                                                     | Mandatory open-shift flow                                                                            |
| CASHIER                  | `/rooms`, `/sessions/:sessionId`, `/sessions/:sessionId/checkout`, `/shift`                       | Room lifecycle, POS, estimate, transfer/merge, checkout, payment, cleaning, and shift reconciliation |
| CASHIER                  | `/invoices`, `/invoices/:invoiceId`, `/inventory`                                                 | Paid invoice list/detail/reprint and read-only stock                                                 |
| OWNER                    | `/owner`, `/owner/operations`, `/owner/sessions/:sessionId`, `/owner/shifts`, `/owner/invoices/*` | Read-only operations, sessions, shifts, and invoices                                                 |
| OWNER                    | `/owner/staff`, `/owner/rooms`, `/owner/catalog`, `/owner/inventory`                              | Staff, room, catalogue, and stock administration                                                     |
| OWNER                    | `/owner/surcharges`, `/owner/features`, `/owner/reports`, `/owner/audit`                          | Rules, flags, reporting, and audit                                                                   |
| Both authenticated roles | `/account`                                                                                        | Change password and logout                                                                           |

`OWNER` does not inherit `CASHIER` commands. Hiding a control is only a UX boundary; the API remains authoritative.

## Local commands

From the repository root:

```bash
corepack pnpm --filter @karaoke/counter-web dev
corepack pnpm --filter @karaoke/counter-web lint
corepack pnpm --filter @karaoke/counter-web typecheck
corepack pnpm --filter @karaoke/counter-web test
corepack pnpm --filter @karaoke/counter-web build
docker compose --profile full up --build
```

The functional and visual mapping is recorded in the [Counter Web roadmap](../../docs/counter-web-roadmap.md). Figma/Galileo exports remain visual references only and are not runtime dependencies or contract authorities.
