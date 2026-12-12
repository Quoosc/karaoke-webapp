# Counter Web information architecture

These are the current production Counter Web routes. They are client routes, not additions to `docs/openapi-v1.yaml` and
must not be used as backend paths.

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

Owner Administration is a separate `IMPLEMENTED` production navigation stream: users, rooms/catalog/pricing, inventory administration, shift history/detail, reports, settings, and audit. Owner keeps read-only access to Cashier workflows. Browser evidence for navigation, room defaults, invoice access and shift detail is recorded in the roadmap.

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

The production shell shows a compact authenticated navigation with current user/role, mandatory shift status, Room Map,
Current Shift, Invoices, Inventory and Account. It uses the scanned export's blue/cyan sidebar, Inter typography,
semantic state palette and compact table/card density. Owner has a separate supervisory shell and never inherits Cashier
commands. `/invoices` supports server-side code/number query, date range, payment method and cursor/limit; owner inventory
movement detail uses the existing append-only ledger response.
