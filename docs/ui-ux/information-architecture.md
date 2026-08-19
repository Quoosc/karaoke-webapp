# Counter Web information architecture

These route names are UX proposals for the Counter Web SPA. They are not additions to `docs/openapi-v1.yaml` and must not be used as backend paths.

## Proposed navigation

```text
Counter Web
├── Operations
│   ├── Room Map                 (GET /rooms/map)
│   └── Active Session           (GET /sessions/{sessionId})
├── Shift
│   ├── Current Shift            (GET /shifts/current)
│   ├── Close Preview            (POST /shifts/current/preview-close)
│   └── Shift History            (OWNER: GET /shifts)
├── Invoices
│   ├── Invoice List             (GET /invoices)
│   └── Invoice Detail/Print     (GET /invoices/{invoiceId}, POST .../print)
└── Account
    ├── Current Account          (GET /auth/me)
    ├── Change Password          (POST /auth/change-password)
    └── Logout                   (POST /auth/logout)
```

Owner Administration is a separate `DESIGNED` navigation stream: users, rooms/catalog/pricing, inventory administration, shift history, reports, settings, and audit. It never exposes CASHIER operational commands.

```text
Owner Administration
├── Supervision                 (bootstrap, current shift, room map, session/invoice reads)
├── Users                       (/users*)
├── Rooms and Catalog           (/rooms*, /categories*, /units*, /products*)
├── Inventory Administration    (/inventory/balances, /purchases, /adjustments, /movements)
├── Shift History and Reports   (/shifts, /reports/*)
└── Settings and Audit          (/settings/*, /audit-logs)
```

## Navigation behavior

- Operations is the default landing area after `GET /operations/bootstrap` succeeds.
- The current shift status is persistent context, not a separate client-owned truth.
- Room Map and Active Session are optimized for rapid back-and-forth operation.
- Invoices and Account are secondary destinations in the Cashier shell. Owner-only destinations use a separate supervisory shell and remain protected by backend authorization.
- A deep link that returns `401`, `403`, `404`, `409`, or `412` lands on a recoverable state rather than a blank page.
- SSE reconnect and bootstrap refresh restore server state after reload/outage. The UI must not infer missing events as completed commands.

## Current Cashier navigation frame

The current prototype should show a compact authenticated shell with current user/role, mandatory shift status, a primary Operations entry, Invoices, and Account. Brand, colors, density, and exact sidebar/topbar choice remain open decisions for Galileo AI/Figma.
