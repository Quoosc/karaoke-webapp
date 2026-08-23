# Public Web V2 roadmap

## Status

`PUBLIC WEB: DEFERRED`

Public Web is retained as future context only. It is not being implemented in this delivery and is not a blocker for Backend + Counter Web V1. The current `apps/public-web` surface remains a Next.js placeholder; no public API, booking, promotion, or public authentication contract may be inferred from the internal OpenAPI.

| Phase | Scope                                      | Status   | Entry gate                                                        | Exit gate                                                   |
| ----- | ------------------------------------------ | -------- | ----------------------------------------------------------------- | ----------------------------------------------------------- |
| P0    | Public platform shell and hosting boundary | DEFERRED | Counter Web V1 accepted                                           | Public runtime, domain and security baseline                |
| P1    | Public content and venue discovery         | DEFERRED | Approved public information architecture                          | Content, SEO, accessibility and analytics review            |
| P2    | Public catalog/menu presentation           | DEFERRED | Separate public read contract                                     | Catalog freshness, caching and responsive acceptance        |
| P3    | Public booking/availability                | DEFERRED | Explicit business/API contract, capacity rules and abuse controls | Booking, notification, conflict and cancellation acceptance |
| P4    | Promotion and campaign surfaces            | DEFERRED | Approved promotion/discount semantics                             | Pricing, expiry and audit acceptance                        |
| P5    | Public hardening and launch                | DEFERRED | All preceding public phases accepted                              | Backup, monitoring, abuse, privacy and deployment gates     |

## Context that must be preserved

- Public Web serves customers and is a separate product boundary from the internal Counter Web.
- Public booking, lookup, OTP/CAPTCHA, booking notifications, promotion, discount, and public authentication need their own approved business and API contract. They do not belong in the internal V1 OpenAPI.
- The internal Owner/Cashier roles, session cookie, shift gate, inventory rules, payment semantics, and internal SSE stream must not be exposed or reused as a public authorization model.
- Public Web may consume a future public read/booking API only after the canonical sources and security baseline are approved. It must not read database tables directly or invent business state in the frontend.
- No production `public-web` code, route, dependency, migration, or API is changed by the current Counter Web delivery.

## Future discovery checklist

Before moving this roadmap out of `DEFERRED`, define and approve:

- Public business specification and terminology.
- Read model versus internal operational model.
- Room availability and booking lifecycle, including cancellation/refund policy if required.
- Identity, abuse prevention, rate limits, privacy and notification boundaries.
- Pricing/promotion/discount semantics and audit requirements.
- Public OpenAPI, database/read-model changes and production readiness criteria.
- Domain/TLS, caching, observability, backup and rollout strategy.

Until those decisions are documented and Counter Web V1 has passed browser UAT, Public Web remains context only.
