# Karaoke Webapp — Internal Database Design v1

**Status:** `CONTRACTED` internal relational design for Phase 3 implementation
**Business baseline:** Specification v3.3 plus binding clarification v3.3.1 dated 12/08/2026
**Target stack:** PostgreSQL 18.4, Prisma ORM 7, NestJS modular monolith
**Scope:** Internal counter/Owner system for one karaoke venue, fewer than 10 rooms, roles `OWNER` and `CASHIER`

This document converts the locked business rules into the relational contract. The Phase 2 Prisma schema and committed migration are implementation evidence; they do not silently redefine this design.

Public website, public booking, OTP/CAPTCHA, public lookup, booking collision, and booking SSE are deferred until the internal system is complete. They are not part of this document, the first Prisma migration, or the internal API contract. The earlier combined design is retained separately as a non-binding future draft.

### Role authority boundary

`OWNER` is administrative/supervisory: users, room configuration, catalog/pricing, surcharge, inventory administration, stocktake/adjustment, settings, reports, audit, and appropriate operational reads. `CASHIER` opens/closes the shift, enters opening cash, operates rooms/sessions/items, estimates/checks out/transfers/merges, confirms payment, prints invoices, and completes cleaning. OWNER does not inherit CASHIER commands. OpenAPI `x-roles` is authoritative for the HTTP operation boundary.

## 1. Non-negotiable invariants

1. At most one shift is `OPEN`.
2. A room has at most one open usage segment and therefore at most one active occupying session.
3. A billable session group has at most one `ACTIVE` root session.
4. A room cannot be opened, transferred into, or merged into without an `OPEN` shift.
5. The first checkout command stores immutable `checkout_time_original`; normal edits never advance it.
6. After checkout has started, the session cannot be transferred, merged, or resumed; only allowed pre-`PAID` edits may occur.
7. There is no room-session cancellation. Even one or two minutes of use remain billable; room failures are handled by transfer within the same session.
8. A paid invoice is created only at successful payment confirmation. There is no draft invoice or `PaymentAttempt`.
9. A `PAID` invoice, its lines, and its payment method are immutable; there is no `VOID`, refund, or reversal for either role.
10. Payment, invoice creation, inventory sale, session completion, shift linkage, and room transition to `CLEANING` commit atomically.
11. Stock balances never become negative.
12. Beer returned from a room goes to `LOOSE_STOCK`; it never recreates sealed cases in `MAIN_STOCK`.
13. All important commands are idempotent, use server time, and recheck state inside a transaction.
14. `business_date` is copied from the open shift and never derived again from a later timestamp.
15. Monetary calculation is exact; rounding up to the nearest 1,000 VND happens once at the final total.
16. Two billing groups can merge only when their captured surcharge rule and rate are identical; otherwise the command fails with `SURCHARGE_SNAPSHOT_MISMATCH`.

## 2. Storage conventions

| Concern                | Decision                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Primary keys           | `uuid`, generated as UUIDv7 by the application before insert                                                                |
| Human-facing numbers   | Separate monotonic `bigint` identity where needed; never use it as an authorization secret                                  |
| Time                   | `timestamptz(3)` in UTC; display in venue timezone, default `Asia/Ho_Chi_Minh`                                              |
| Business date          | PostgreSQL `date` copied from `shifts.business_date`                                                                        |
| Integer money          | `bigint` VND for configured prices and rounded totals                                                                       |
| Raw calculated money   | `numeric(20,6)` to preserve fractions created by per-minute pricing and surcharge                                           |
| Percent                | Integer basis points (`rate_bps`); 10% = `1000`                                                                             |
| Quantities             | Positive `bigint` in the product's smallest base unit                                                                       |
| JSON integer boundary  | Every PostgreSQL `bigint`/Prisma `BigInt` is serialized as a base-10 decimal string; never coerce it to JavaScript `Number` |
| Optimistic concurrency | Integer `version`, incremented on every mutable aggregate update                                                            |
| Soft deletion          | Prefer `is_active`; never delete historical rows referenced by operations or invoices                                       |
| JSON                   | Only for audit metadata, immutable calculation snapshots, outbox payloads, and stored idempotent responses                  |
| Naming                 | `snake_case` in PostgreSQL; Prisma may map domain-friendly camelCase names                                                  |

The internal v1 design requires the PostgreSQL-supplied `btree_gist` extension solely for the active surcharge-rule exclusion constraint that combines integer priority equality with date-range overlap. The first migration installs it with `CREATE EXTENSION IF NOT EXISTS btree_gist` before creating that constraint. It does not require `citext`; case-insensitive uniqueness uses functional indexes on `lower(...)`.

## 3. Module and table map

| Module            | Tables                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| Identity          | `users`, `auth_sessions`                                                                          |
| Configuration     | `feature_flags`, `special_day_surcharge_rules`                                                    |
| Rooms             | `rooms`, `room_default_products`                                                                  |
| Shifts            | `shifts`                                                                                          |
| Catalog           | `product_categories`, `units`, `products`, `product_units`                                        |
| Operations        | `room_sessions`, `room_usage_segments`, `session_items`, `session_quotes`                         |
| Inventory         | `stock_balances`, `session_stock_balances`, `inventory_movements`                                 |
| Billing           | `invoices`, `invoice_session_links`, `invoice_room_lines`, `invoice_item_lines`, `invoice_prints` |
| Reliability/audit | `idempotency_records`, `outbox_events`, `user_event_cursors`, `audit_logs`                        |

## 4. Core relationship model

```mermaid
erDiagram
    USERS ||--o{ SHIFTS : opens_closes
    SHIFTS ||--o{ ROOM_SESSIONS : owns
    ROOMS ||--o{ ROOM_USAGE_SEGMENTS : used_in
    ROOM_SESSIONS ||--o{ ROOM_USAGE_SEGMENTS : contains
    ROOM_SESSIONS ||--o{ SESSION_ITEMS : consumes
    ROOM_SESSIONS ||--o{ ROOM_SESSIONS : merged_into
    ROOM_SESSIONS ||--o| INVOICES : finalizes_root
    INVOICES ||--o{ INVOICE_ROOM_LINES : snapshots
    INVOICES ||--o{ INVOICE_ITEM_LINES : snapshots
```

```mermaid
erDiagram
    PRODUCTS ||--o{ PRODUCT_UNITS : converts
    PRODUCTS ||--o{ STOCK_BALANCES : has
    ROOM_SESSIONS ||--o{ SESSION_STOCK_BALANCES : allocates
    PRODUCTS ||--o{ INVENTORY_MOVEMENTS : moves
    INVOICES ||--o{ INVENTORY_MOVEMENTS : records_sale
```

## 5. Table definitions

The column lists below define the logical schema. Every mutable table also has `created_at` and `updated_at` unless explicitly described as append-only.

### 5.1 Identity

#### `users`

| Column                | Type             | Rules                                 |
| --------------------- | ---------------- | ------------------------------------- |
| `id`                  | `uuid`           | PK                                    |
| `username`            | `varchar(80)`    | required; unique on `lower(username)` |
| `display_name`        | `varchar(120)`   | required                              |
| `password_hash`       | `text`           | Argon2id hash only                    |
| `role`                | enum             | `OWNER`, `CASHIER`                    |
| `is_active`           | `boolean`        | default `true`                        |
| `locked_at`           | `timestamptz(3)` | nullable                              |
| `password_changed_at` | `timestamptz(3)` | required                              |
| `last_login_at`       | `timestamptz(3)` | nullable                              |
| `version`             | `integer`        | default `1`                           |

At least one active Owner must exist; this is enforced by the application because a row-level constraint cannot safely express it across delete/update operations.

V1 management APIs create and manage Cashier accounts only. The seeded Owner cannot be demoted through the Cashier management flow, and the last active Owner cannot be locked. Locking a user revokes every active `auth_sessions` row for that user in the same transaction.

#### `auth_sessions`

| Column               | Type             | Rules                                   |
| -------------------- | ---------------- | --------------------------------------- |
| `id`                 | `uuid`           | PK                                      |
| `user_id`            | `uuid`           | FK `users`; required                    |
| `token_hash`         | `bytea`          | unique; never store a raw session token |
| `created_at`         | `timestamptz(3)` | server time                             |
| `last_seen_at`       | `timestamptz(3)` | required                                |
| `expires_at`         | `timestamptz(3)` | required                                |
| `revoked_at`         | `timestamptz(3)` | nullable                                |
| `ip_hash`            | `bytea`          | optional, retention-limited             |
| `user_agent_summary` | `varchar(255)`   | optional, normalized                    |

Index active sessions by `(user_id, expires_at)` where `revoked_at IS NULL`.

### 5.2 Configuration

#### `feature_flags`

| Column               | Type      | Rules                             |
| -------------------- | --------- | --------------------------------- |
| `key`                | enum/text | PK; only known keys               |
| `enabled`            | `boolean` | defaults defined below            |
| `config`             | `jsonb`   | validated server-side; no secrets |
| `version`            | `integer` | optimistic lock                   |
| `updated_by_user_id` | `uuid`    | FK `users`                        |

Seeded flags:

- `DYNAMIC_BANK_QR_ENABLED=false`
- `DISCOUNT_ENABLED=false`
- `MEMBERSHIP_ENABLED=false`
- `DEPOSIT_PAYMENT_ENABLED=false`
- `SPLIT_PAYMENT_ENABLED=false`

#### `special_day_surcharge_rules`

| Column               | Type           | Rules                               |
| -------------------- | -------------- | ----------------------------------- |
| `id`                 | `uuid`         | PK                                  |
| `name`               | `varchar(120)` | required                            |
| `start_date`         | `date`         | inclusive                           |
| `end_date`           | `date`         | inclusive; `end_date >= start_date` |
| `rate_bps`           | `integer`      | `0..100000`                         |
| `priority`           | `integer`      | higher value wins                   |
| `is_active`          | `boolean`      | default `true`                      |
| `version`            | `integer`      | optimistic lock                     |
| `created_by_user_id` | `uuid`         | FK `users`                          |
| `updated_by_user_id` | `uuid`         | FK `users`                          |

An exclusion constraint prevents two active rules of the same priority from overlapping, removing ambiguous ties:

```sql
EXCLUDE USING gist (
  priority WITH =,
  daterange(start_date, end_date, '[]') WITH &&
) WHERE (is_active);
```

### 5.3 Rooms and defaults

#### `rooms`

| Column                | Type             | Rules                                            |
| --------------------- | ---------------- | ------------------------------------------------ |
| `id`                  | `uuid`           | PK                                               |
| `name`                | `varchar(80)`    | unique on `lower(name)`                          |
| `room_type`           | enum             | `STANDARD`, `VIP`                                |
| `hourly_rate_vnd`     | `bigint`         | `>= 0`                                           |
| `state`               | enum             | `AVAILABLE`, `IN_USE`, `CLEANING`, `MAINTENANCE` |
| `is_active`           | `boolean`        | default `true`; inactive room cannot be opened   |
| `note`                | `text`           | nullable                                         |
| `cleaning_started_at` | `timestamptz(3)` | nullable                                         |
| `cleaning_due_at`     | `timestamptz(3)` | nullable                                         |
| `version`             | `integer`        | optimistic lock                                  |

State checks:

- `CLEANING` requires both cleaning timestamps and `cleaning_due_at > cleaning_started_at`.
- Other states require both cleaning timestamps to be null.
- Only `AVAILABLE` may transition to `MAINTENANCE`; only Owner can request it.
- State/segment consistency is maintained in the same transaction and verified by integrity tests.

#### `room_default_products`

| Column                    | Type      | Rules              |
| ------------------------- | --------- | ------------------ |
| `room_id`                 | `uuid`    | FK `rooms`         |
| `product_id`              | `uuid`    | FK `products`      |
| `display_product_unit_id` | `uuid`    | FK `product_units` |
| `quantity_base_units`     | `bigint`  | `> 0`              |
| `sort_order`              | `integer` | default `0`        |

PK `(room_id, product_id)`. The supplied product unit must belong to the same product and divide/convert exactly to `quantity_base_units`.

### 5.4 Shifts

#### `shifts`

| Column                   | Type              | Rules                               |
| ------------------------ | ----------------- | ----------------------------------- |
| `id`                     | `uuid`            | PK                                  |
| `shift_no`               | `bigint identity` | unique; display/reference only      |
| `status`                 | enum              | `OPEN`, `CLOSED`                    |
| `business_date`          | `date`            | fixed at open using venue timezone  |
| `opened_at`              | `timestamptz(3)`  | server time                         |
| `opened_by_user_id`      | `uuid`            | FK `users`                          |
| `opening_cash_vnd`       | `bigint`          | `>= 0`                              |
| `closed_at`              | `timestamptz(3)`  | nullable                            |
| `closed_by_user_id`      | `uuid`            | nullable FK `users`                 |
| `cash_invoice_count`     | `integer`         | close snapshot; nullable while open |
| `cash_revenue_vnd`       | `bigint`          | close snapshot                      |
| `transfer_invoice_count` | `integer`         | close snapshot                      |
| `transfer_revenue_vnd`   | `bigint`          | close snapshot                      |
| `total_revenue_vnd`      | `bigint`          | close snapshot                      |
| `theoretical_cash_vnd`   | `bigint`          | opening cash + cash revenue         |
| `actual_cash_vnd`        | `bigint`          | entered at close; `>= 0`            |
| `cash_variance_vnd`      | `bigint`          | actual - theoretical                |
| `version`                | `integer`         | optimistic lock                     |

There is no explanation field for cash variance. The explanation remains outside the system as required.

```sql
CREATE UNIQUE INDEX ux_shifts_single_open
ON shifts ((1)) WHERE status = 'OPEN';
```

After `CLOSED`, all financial snapshot fields are immutable. Opening cash may be changed only while `OPEN` and before the first paid invoice exists.

An opening-cash edit locks the open shift, verifies that no paid invoice references it, updates the value/version, and writes an audit row in one transaction.

### 5.5 Product catalog

#### `product_categories`

`id`, `name`, `sort_order`, `is_active`, `version`. Name is case-insensitively unique.

#### `units`

| Column      | Type          | Rules                                |
| ----------- | ------------- | ------------------------------------ |
| `id`        | `uuid`        | PK                                   |
| `code`      | `varchar(30)` | unique, e.g. `CAN`, `CASE`, `BOTTLE` |
| `name`      | `varchar(60)` | required                             |
| `is_active` | `boolean`     | default `true`                       |
| `version`   | `integer`     | optimistic lock                      |

#### `products`

| Column                         | Type           | Rules                   |
| ------------------------------ | -------------- | ----------------------- |
| `id`                           | `uuid`         | PK                      |
| `sku`                          | `varchar(60)`  | unique on `lower(sku)`  |
| `name`                         | `varchar(160)` | required                |
| `category_id`                  | `uuid`         | FK `product_categories` |
| `base_unit_id`                 | `uuid`         | FK `units`              |
| `sale_price_per_base_unit_vnd` | `bigint`       | `>= 0`                  |
| `stock_policy`                 | enum           | see below               |
| `is_active`                    | `boolean`      | default `true`          |
| `version`                      | `integer`      | optimistic lock         |

`stock_policy` values:

| Value                     | Meaning                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `BEER_SEALED_CASE`        | allocate only sealed packages from main; return excess to loose                                      |
| `RETURN_UNOPENED_TO_MAIN` | allocate base/package units; valid returns go to main                                                |
| `NON_RETURNABLE`          | tracked stock, but once allocated it remains billable unless Owner handles an exceptional adjustment |
| `NOT_TRACKED`             | service or item without inventory tracking                                                           |

#### `product_units`

| Column                 | Type      | Rules                           |
| ---------------------- | --------- | ------------------------------- |
| `id`                   | `uuid`    | PK                              |
| `product_id`           | `uuid`    | FK `products`                   |
| `unit_id`              | `uuid`    | FK `units`                      |
| `factor_to_base`       | `bigint`  | `> 0`; base unit has factor `1` |
| `is_base`              | `boolean` | exactly one per product         |
| `can_allocate_to_room` | `boolean` | display/input choice            |
| `is_sealed_package`    | `boolean` | true for a beer case            |
| `is_active`            | `boolean` | default `true`                  |

Unique `(product_id, unit_id)`. A `BEER_SEALED_CASE` product has exactly one active sealed package unit and allocations from main must be an integer multiple of that factor.

Keep the beer product code and package definition while main stock or any room allocation is positive. A different size sold concurrently uses a separate product code. Loose cans stay in base units and do not prevent changing the package once both main and room balances reach zero. Catalog updates and inventory movements synchronize on the product row.

### 5.6 Room sessions and operations

#### Why `billing_root_session_id` exists

A transfer remains one session with multiple room segments. A merge combines two independent sessions into one final bill without inventing a draft invoice. Each session therefore stores a `billing_root_session_id`:

- On open: `billing_root_session_id = id`.
- On transfer: unchanged.
- On merge: every session in the source billing group is repointed to the target root in one transaction; the source active session becomes `COMPLETED` with reason `MERGED`.
- On payment: the invoice snapshots all sessions whose `billing_root_session_id` equals the active root.

This preserves every source session and segment while allowing one final invoice.

#### `room_sessions`

| Column                        | Type              | Rules                                                            |
| ----------------------------- | ----------------- | ---------------------------------------------------------------- |
| `id`                          | `uuid`            | PK                                                               |
| `session_no`                  | `bigint identity` | unique display number                                            |
| `shift_id`                    | `uuid`            | FK `shifts`; set by server                                       |
| `business_date`               | `date`            | copied from shift                                                |
| `status`                      | enum              | `ACTIVE`, `COMPLETED`                                            |
| `completion_reason`           | enum              | nullable; `PAID`, `MERGED`                                       |
| `billing_root_session_id`     | `uuid`            | self FK; indexed                                                 |
| `merged_into_session_id`      | `uuid`            | nullable self FK                                                 |
| `opened_at`                   | `timestamptz(3)`  | server command timestamp; immutable reference for 30-minute rule |
| `check_in_at`                 | `timestamptz(3)`  | effective check-in                                               |
| `expected_end_at`             | `timestamptz(3)`  | nullable operational estimate                                    |
| `checkout_time_original`      | `timestamptz(3)`  | nullable; first checkout server time; immutable                  |
| `checkout_time`               | `timestamptz(3)`  | nullable; effective value, adjustable before payment             |
| `selected_payment_method`     | enum              | nullable `CASH`/`BANK_TRANSFER`; draft choice only               |
| `surcharge_rule_id`           | `uuid`            | nullable historical FK                                           |
| `surcharge_name_snapshot`     | `varchar(120)`    | nullable                                                         |
| `surcharge_rate_bps_snapshot` | `integer`         | default `0`                                                      |
| `completed_at`                | `timestamptz(3)`  | nullable                                                         |
| `version`                     | `integer`         | optimistic lock                                                  |

Checks:

- `check_in_at <= opened_at` and `check_in_at >= opened_at - interval '30 minutes'` for the initial open transaction.
- The same bounds are rechecked by the service for later check-in adjustment.
- Checkout columns are either both null or both non-null.
- `checkout_time_original` is protected by a trigger from update once non-null.
- `checkout_time` must not precede the latest segment start or be in the future at command time.
- Transfer and merge require `checkout_time_original IS NULL` on every affected active root.
- There is no cancellation status or cancellation completion reason. An active session completes only through `PAID` or when it becomes the source of a valid `MERGED` group.
- Merge requires identical `surcharge_rule_id` and `surcharge_rate_bps_snapshot` across both billing groups, including both being the no-surcharge snapshot.
- An active root is unique per billing group:

```sql
CREATE UNIQUE INDEX ux_sessions_one_active_per_billing_root
ON room_sessions (billing_root_session_id)
WHERE status = 'ACTIVE';
```

#### `room_usage_segments`

| Column                     | Type             | Rules                                 |
| -------------------------- | ---------------- | ------------------------------------- |
| `id`                       | `uuid`           | PK                                    |
| `session_id`               | `uuid`           | FK `room_sessions`                    |
| `sequence_no`              | `integer`        | unique within session                 |
| `room_id`                  | `uuid`           | FK `rooms`                            |
| `room_name_snapshot`       | `varchar(80)`    | required                              |
| `room_type_snapshot`       | enum             | `STANDARD`, `VIP`                     |
| `hourly_rate_vnd_snapshot` | `bigint`         | `>= 0`                                |
| `started_at`               | `timestamptz(3)` | required                              |
| `ended_at`                 | `timestamptz(3)` | nullable                              |
| `ended_reason`             | enum             | nullable; `TRANSFER`, `MERGE`, `PAID` |

`ended_at > started_at` when present. A partial unique index is the final database guard against two occupants:

```sql
CREATE UNIQUE INDEX ux_room_usage_one_open_segment
ON room_usage_segments (room_id)
WHERE ended_at IS NULL;
```

#### `session_items`

Each row represents one product/price snapshot currently attached to an original session. Merged bills read all rows in the billing group.

| Column                    | Type           | Rules                                      |
| ------------------------- | -------------- | ------------------------------------------ |
| `id`                      | `uuid`         | PK                                         |
| `session_id`              | `uuid`         | FK `room_sessions`                         |
| `product_id`              | `uuid`         | historical FK                              |
| `product_name_snapshot`   | `varchar(160)` | required                                   |
| `base_unit_name_snapshot` | `varchar(60)`  | required                                   |
| `unit_price_vnd_snapshot` | `bigint`       | price per base unit                        |
| `stock_policy_snapshot`   | enum           | immutable snapshot                         |
| `quantity_base_units`     | `bigint`       | current billable/allocated quantity; `> 0` |
| `is_default`              | `boolean`      | whether auto-added at open                 |
| `version`                 | `integer`      | optimistic lock                            |

Reducing a tracked item requires an explicit return disposition derived from its stock policy. The item update and inventory return movement commit together. A zero quantity deletes the mutable session line but never deletes its inventory ledger history.

#### `session_quotes`

Stores the latest persisted estimate/checkout calculation without creating an invoice.

| Column                        | Type             | Rules                                                    |
| ----------------------------- | ---------------- | -------------------------------------------------------- |
| `id`                          | `uuid`           | PK                                                       |
| `billing_root_session_id`     | `uuid`           | FK `room_sessions`                                       |
| `quote_type`                  | enum             | `ESTIMATE`, `CHECKOUT`                                   |
| `cutoff_at`                   | `timestamptz(3)` | server now for estimate; effective checkout for checkout |
| `room_subtotal_raw_vnd`       | `numeric(20,6)`  | required                                                 |
| `item_subtotal_raw_vnd`       | `numeric(20,6)`  | required                                                 |
| `surcharge_raw_vnd`           | `numeric(20,6)`  | required                                                 |
| `discount_raw_vnd`            | `numeric(20,6)`  | default `0`; no write API while flag disabled            |
| `pre_round_total_raw_vnd`     | `numeric(20,6)`  | required                                                 |
| `rounding_adjustment_raw_vnd` | `numeric(20,6)`  | required                                                 |
| `final_total_vnd`             | `bigint`         | multiple of 1,000                                        |
| `calculation_snapshot`        | `jsonb`          | immutable normalized breakdown                           |
| `calculated_at`               | `timestamptz(3)` | server time                                              |
| `is_current`                  | `boolean`        | one current row per root/type                            |

Old quotes may be retained for diagnostics or removed by retention policy; invoices never depend on a quote row.

### 5.7 Inventory

All inventory quantities are stored in base units. `MAIN_STOCK` and `LOOSE_STOCK` are global balances; room allocation is per original session.

#### `stock_balances`

| Column                | Type      | Rules                       |
| --------------------- | --------- | --------------------------- |
| `product_id`          | `uuid`    | FK `products`               |
| `location`            | enum      | `MAIN_STOCK`, `LOOSE_STOCK` |
| `quantity_base_units` | `bigint`  | `>= 0`                      |
| `version`             | `integer` | optimistic lock             |

PK `(product_id, location)`. For beer, `MAIN_STOCK.quantity_base_units` must remain a multiple of the active sealed-case factor; service tests and transaction checks enforce it. `LOOSE_STOCK` is only valid for beer products.

#### `session_stock_balances`

| Column                | Type      | Rules              |
| --------------------- | --------- | ------------------ |
| `session_id`          | `uuid`    | FK `room_sessions` |
| `product_id`          | `uuid`    | FK `products`      |
| `quantity_base_units` | `bigint`  | `>= 0`             |
| `version`             | `integer` | optimistic lock    |

PK `(session_id, product_id)`. Merge does not create a stock movement: source balances remain attached to source sessions and are included through `billing_root_session_id`. At payment, every balance in the group becomes zero through `SALE` movements.

#### `inventory_movements`

Append-only stock ledger.

| Column                       | Type              | Rules                                                  |
| ---------------------------- | ----------------- | ------------------------------------------------------ |
| `id`                         | `uuid`            | PK                                                     |
| `movement_no`                | `bigint identity` | ordered audit cursor                                   |
| `movement_type`              | enum              | listed below                                           |
| `product_id`                 | `uuid`            | FK `products`                                          |
| `quantity_base_units`        | `bigint`          | `> 0`                                                  |
| `from_location`              | enum              | nullable `MAIN_STOCK`, `ROOM_ALLOCATED`, `LOOSE_STOCK` |
| `to_location`                | enum              | nullable same enum                                     |
| `from_session_id`            | `uuid`            | required when source is room allocated                 |
| `to_session_id`              | `uuid`            | required when destination is room allocated            |
| `invoice_id`                 | `uuid`            | nullable FK `invoices`                                 |
| `request_id`                 | `uuid`            | required; indexed                                      |
| `reason`                     | `text`            | required for non-sale exceptional movements            |
| `source_balance_before`      | `bigint`          | nullable                                               |
| `source_balance_after`       | `bigint`          | nullable                                               |
| `destination_balance_before` | `bigint`          | nullable                                               |
| `destination_balance_after`  | `bigint`          | nullable                                               |
| `actor_user_id`              | `uuid`            | nullable for system action                             |
| `occurred_at`                | `timestamptz(3)`  | server time                                            |

Movement types:

`PURCHASE_IN`, `ALLOCATE_TO_ROOM`, `RETURN_TO_MAIN`, `RETURN_TO_LOOSE`, `SALE`, `INTERNAL_USE`, `DAMAGE`, `LOSS`, `STOCKTAKE_ADJUSTMENT`.

Source/destination rules are validated by a database check plus domain service. `SALE` must reference an invoice and move from `ROOM_ALLOCATED` to no destination. Exceptional Owner movements require a nonblank reason and never reference revenue.

### 5.8 Billing

#### `invoices`

| Column                        | Type              | Rules                            |
| ----------------------------- | ----------------- | -------------------------------- |
| `id`                          | `uuid`            | PK                               |
| `invoice_no`                  | `bigint identity` | unique display sequence          |
| `invoice_code`                | `varchar(40)`     | unique human-readable code       |
| `billing_root_session_id`     | `uuid`            | unique FK `room_sessions`        |
| `shift_id`                    | `uuid`            | FK current open shift at payment |
| `business_date`               | `date`            | copied from shift                |
| `status`                      | enum              | only `PAID`                      |
| `payment_method`              | enum              | `CASH`, `BANK_TRANSFER`          |
| `room_subtotal_raw_vnd`       | `numeric(20,6)`   | exact                            |
| `item_subtotal_raw_vnd`       | `numeric(20,6)`   | exact                            |
| `surcharge_rate_bps_snapshot` | `integer`         | exact snapshot                   |
| `surcharge_raw_vnd`           | `numeric(20,6)`   | exact                            |
| `discount_raw_vnd`            | `numeric(20,6)`   | default `0`                      |
| `pre_round_total_raw_vnd`     | `numeric(20,6)`   | exact                            |
| `rounding_adjustment_raw_vnd` | `numeric(20,6)`   | exact                            |
| `total_vnd`                   | `bigint`          | final; multiple of 1,000         |
| `paid_at`                     | `timestamptz(3)`  | server time                      |
| `paid_by_user_id`             | `uuid`            | FK `users`                       |
| `request_id`                  | `uuid`            | unique payment command id        |

The table and all invoice child rows are append-only and protected from update/delete by database triggers. There are no refund, reversal, void, deleted, or updated fields.

#### `invoice_session_links`

PK `(invoice_id, session_id)`. Contains every original session included in a merged final bill.

#### `invoice_room_lines`

Immutable copy of every room segment in the billing group:

`id`, `invoice_id`, `source_session_id`, `source_segment_id`, `sequence_no`, room name/type snapshot, `started_at`, `ended_at`, `billed_minutes`, hourly rate snapshot, and `line_amount_raw_vnd`.

#### `invoice_item_lines`

Immutable copy of the sold items:

`id`, `invoice_id`, `source_session_id`, `source_session_item_id`, product name, base unit name, quantity base units, unit price, and exact line amount. Compatible lines may be grouped for printing, but source links remain available for audit.

#### `invoice_prints`

Append-only: `id`, `invoice_id`, `print_number`, `printed_at`, `printed_by_user_id`, `is_copy`, `request_id`. A print failure never changes the invoice; only successfully accepted print commands are logged.

### 5.10 Reliability and audit

#### `idempotency_records`

| Column            | Type             | Rules                               |
| ----------------- | ---------------- | ----------------------------------- |
| `id`              | `uuid`           | PK                                  |
| `scope`           | `varchar(160)`   | authenticated user scope            |
| `idempotency_key` | `varchar(120)`   | client-supplied                     |
| `request_hash`    | `bytea`          | hash of normalized method/path/body |
| `status`          | enum             | `IN_PROGRESS`, `COMPLETED`          |
| `response_status` | `integer`        | nullable                            |
| `response_body`   | `jsonb`          | nullable, redacted                  |
| `resource_type`   | `varchar(80)`    | nullable                            |
| `resource_id`     | `uuid`           | nullable                            |
| `locked_until`    | `timestamptz(3)` | crash recovery lease                |
| `expires_at`      | `timestamptz(3)` | retention limit                     |

Unique `(scope, idempotency_key)`. Same key + same hash returns the stored result; same key + different hash returns `IDEMPOTENCY_KEY_REUSED`.

#### `outbox_events`

| Column               | Type              | Rules                                                         |
| -------------------- | ----------------- | ------------------------------------------------------------- |
| `sequence_no`        | `bigint identity` | PK and SSE resume cursor                                      |
| `event_id`           | `uuid`            | unique client dedupe identifier                               |
| `event_type`         | `varchar(100)`    | e.g. `ROOM_STATE_CHANGED`, `SESSION_UPDATED`, `SHIFT_UPDATED` |
| `aggregate_type`     | `varchar(80)`     | required                                                      |
| `aggregate_id`       | `uuid`            | required                                                      |
| `payload`            | `jsonb`           | minimal, redacted event payload                               |
| `occurred_at`        | `timestamptz(3)`  | business commit time                                          |
| `published_at`       | `timestamptz(3)`  | nullable                                                      |
| `attempt_count`      | `integer`         | default `0`                                                   |
| `next_attempt_at`    | `timestamptz(3)`  | nullable                                                      |
| `last_error_summary` | `text`            | nullable, no secrets                                          |

Rows are written in the same transaction as the aggregate. Delivery is at least once; clients deduplicate by `event_id` and resume with `sequence_no` through SSE `Last-Event-ID`.

#### `user_event_cursors`

PK `user_id`; stores `last_seen_outbox_sequence`, `updated_at`. It supports reconnect and internal event replay without treating SSE as source of truth.

#### `audit_logs`

Append-only:

`id`, `audit_no bigint identity`, `action`, `actor_type` (`USER`, `SYSTEM`), nullable actor user, entity type/id, request ID, redacted `before_data`, `after_data`, structured `metadata`, timestamp, and optional hashed client identifiers. Important time changes, room transfers/merges, shift open/close, payment, stock adjustment, feature changes, reprints, and rejected concurrency commands are recorded here.

## 6. Calculation contract

For every room segment:

```text
billed_seconds = effective_end - started_at
billed_minutes = ceil(billed_seconds / 60)
room_line_raw = hourly_rate_vnd_snapshot * billed_minutes / 60
```

For items:

```text
item_line_raw = quantity_base_units * unit_price_vnd_snapshot
```

For the entire billing root:

```text
room_subtotal_raw = sum(room_line_raw)
item_subtotal_raw = sum(item_line_raw)
surcharge_base_raw = room_subtotal_raw + item_subtotal_raw
surcharge_raw = surcharge_base_raw * surcharge_rate_bps_snapshot / 10000
pre_round_total_raw = surcharge_base_raw + surcharge_raw - discount_raw
total_vnd = ceil(pre_round_total_raw / 1000) * 1000
rounding_adjustment_raw = total_vnd - pre_round_total_raw
```

No intermediate component is rounded. The payment transaction recalculates from authoritative segments/items; it does not trust a client total or a previous quote.

## 7. Transaction and lock design

All multi-row commands use `READ COMMITTED` plus explicit row locks and unique/exclusion constraints. Every command follows one global lock hierarchy:

1. Idempotency record.
2. Open shift.
3. Rooms ordered by UUID ascending.
4. Billing roots and sessions ordered by UUID ascending.
5. Usage segments, session items, and session stock balances ordered by their stable keys.
6. Global stock balances ordered by `(product_id, location)`.

This order greatly reduces deadlocks but cannot mathematically eliminate them because foreign keys, triggers, and other transactions can introduce additional waits. Retry PostgreSQL `40P01` (deadlock detected) and `40001` (serialization failure) at most three attempts with bounded jitter. A retry is safe only through the existing idempotency contract.

Do not print, call another service, or publish SSE while locks are held. Write the outbox row inside the transaction, commit, and publish asynchronously after commit.

### 7.1 Open room

1. Claim idempotency record.
2. Lock the single open shift.
3. Lock the room.
4. Re-read room state, open segment, and stock defaults.
5. Lock affected stock balances in product ID order.
6. Insert session, first segment, items, allocations, inventory movements, audit, and outbox event.
7. Update room to `IN_USE` and increment version.
8. Commit; only then return success/publish.

### 7.2 Transfer room

1. Claim idempotency record.
2. Lock the open shift.
3. Lock source and target rooms in ID order.
4. Lock session/root and open source segment.
5. Reject if checkout has started (`checkout_time_original IS NOT NULL`) or the target is no longer `AVAILABLE`.
6. End the source segment at server time and add a target segment with the target rate snapshot under the same `session_id`.
7. Preserve `shift_id`, `business_date`, original check-in, items, and session stock balances; do not create an invoice or stock movement.
8. Update source to `CLEANING`, target to `IN_USE`.
9. Write audit/outbox and commit.

### 7.3 Merge sessions

1. Claim idempotency record.
2. Lock the open shift.
3. Lock both rooms in ID order, then both active sessions/root groups in ID order.
4. Recheck state, versions, no paid invoice, `checkout_time_original IS NULL` for both active roots, and identical surcharge snapshots.
5. End source open segment; mark source active session `COMPLETED/MERGED`.
6. Update every source-group session to the target `billing_root_session_id`.
7. Keep session items and stock balances attached to original sessions; do not emit stock movements.
8. Source room becomes `CLEANING`; target remains `IN_USE`.
9. Write audit/outbox and commit.

### 7.4 Adjust a session item

1. Claim idempotency record and lock session/item.
2. Lock affected global/session stock balances in product/location order.
3. Reject if the billing root is not active or invoice exists.
4. For increase: allocate from main, update session balance/item, write `ALLOCATE_TO_ROOM`.
5. For decrease: derive/validate destination from policy, update balances/item, write `RETURN_TO_MAIN` or `RETURN_TO_LOOSE`.
6. Invalidate the current quote, increment versions, commit.

### 7.5 Start checkout and adjust time

- First checkout locks the root session and sets both checkout timestamps once.
- Repeated checkout returns existing data without changing timestamps.
- Time adjustment locks the root plus affected first/current segment, validates the non-cumulative 30-minute rule against immutable references, writes audit, invalidates/rebuilds the checkout quote, and increments version.

### 7.6 Confirm payment

1. Claim idempotency record.
2. Lock the open shift, rooms, billing root and group sessions, open segments, session items/session stock balances, and affected global balances in the global hierarchy above.
3. Verify shift is still `OPEN` and equals the root's shift; verify no invoice exists.
4. Recalculate the complete bill using authoritative data and effective checkout time.
5. Create immutable invoice and all snapshot lines/session links.
6. For every allocated quantity, insert `SALE` and set session stock balance to zero.
7. Complete root session as `PAID`; close the open room segment using effective checkout time.
8. Transition occupied room to `CLEANING` with server start and +3-minute due time.
9. Write audit/outbox and complete the idempotency record.
10. Commit. A print command occurs after payment and cannot roll payment back.

### 7.7 Close shift

1. Claim idempotency record and lock the open shift.
2. Verify no `IN_USE` room, active session, or checkout awaiting payment.
3. Aggregate paid invoice counts/totals from the same shift inside the transaction.
4. Calculate theoretical cash and variance from entered actual cash.
5. Store the immutable close snapshot and change to `CLOSED`.
6. Write audit/outbox and commit.

### 7.8 Cleaning expiry and restart recovery

A single idempotent background reconciler periodically changes rooms from `CLEANING` to `AVAILABLE` when `cleaning_due_at <= database_now()`. It locks the room, rechecks its state/version, clears the cleaning timestamps, writes audit/outbox, and commits. The same reconciler runs on API startup, so a power loss does not restart or lose a cleaning timer. Manual **Dọn xong** follows the same command path but does not wait for the due time.

## 8. Required indexes

Beyond PK/FK indexes:

- `users(lower(username)) UNIQUE`
- `rooms(lower(name)) UNIQUE`
- `product_categories(lower(name)) UNIQUE`
- `products(lower(sku)) UNIQUE`
- `shifts(status)` and `shifts(business_date, opened_at)`
- Partial unique single open shift
- `room_sessions(shift_id, status)`, `(billing_root_session_id)`, `(business_date)`
- Partial unique active session per billing root
- `room_usage_segments(session_id, sequence_no) UNIQUE`
- Partial unique open segment per room
- Partial unique current quote per billing root/type
- Partial unique one base unit per product
- `session_items(session_id, product_id)`
- `inventory_movements(product_id, occurred_at DESC)`, `(invoice_id)`, `(request_id)`
- `invoices(shift_id, payment_method, paid_at)`, `(business_date, paid_at)`, unique root and request ID
- `idempotency_records(scope, idempotency_key) UNIQUE`, `(expires_at)`
- `outbox_events(published_at, next_attempt_at, sequence_no)` and unique event ID
- `audit_logs(entity_type, entity_id, occurred_at DESC)`, `(actor_user_id, occurred_at DESC)`, `(request_id)`

The committed migration contains four partial unique business concurrency/lifecycle guards:
`ux_shifts_single_open`, `ux_room_usage_one_open_segment`, `ux_sessions_one_active_per_billing_root`, and
`ux_session_quotes_current`. `ux_product_units_one_base` is a fifth partial unique index for product-unit integrity,
not a shift/session concurrency guard. `ix_auth_sessions_active_user_expiry` is partial but non-unique and supports
active-session lookup. This terminology prevents the phrase "four partial indexes" from hiding the additional
one-base-unit and lookup indexes.

## 9. Immutability and deletion policy

- `invoices`, invoice lines/links, inventory movements, audit logs, and invoice print logs: no update/delete through application roles.
- Closed shifts: no update/delete.
- Paid/completed sessions and ended room segments: no financial/time mutation.
- Referenced rooms, users, products, units, categories, and surcharge rules are deactivated, not deleted.
- Idempotency responses, auth sessions, and processed outbox rows have bounded retention jobs.

## 10. Prisma implementation notes

Prisma models can express most tables and ordinary indexes. Generate the migration without applying it, then edit the migration owned by Prisma:

```bash
pnpm --filter api prisma migrate dev --create-only --name init_internal
```

Add reviewed raw SQL directly to `prisma/migrations/<timestamp>_init_internal/migration.sql`; do not maintain a detached SQL file outside migration history. The first migration needs:

1. `CREATE EXTENSION IF NOT EXISTS btree_gist` before the surcharge-rule exclusion constraint.
2. Partial unique indexes for one open shift, one active root, one open room segment, one current quote per root/type,
   and one base unit per product; the active-auth-session lookup remains partial but non-unique.
3. Immutable-row triggers for paid invoices/children, movement ledger, audit log, and closed shifts.
4. Trigger protecting an already-set `checkout_time_original`.
5. Optional database privileges that deny update/delete on append-only tables to the runtime role.

Prisma schema generation alone is not considered sufficient verification. CI must create a clean PostgreSQL database, apply the complete migration chain, then deliberately attempt to violate each database invariant. Trigger functions and partial-index names are part of the reviewed schema contract.

## 11. Fastify serialization and SSE boundary

Prisma returns PostgreSQL `bigint` columns as JavaScript `bigint`; native `JSON.stringify` cannot serialize them. Response DTO mappers must convert every `bigint` to a base-10 string, while a global NestJS/Fastify serializer or interceptor acts as the final safety net. Prisma `Decimal`/PostgreSQL `numeric` values are also returned as exact decimal strings.

The OpenAPI contract declares these fields as strings with integer/decimal patterns. Integration tests must include values above `Number.MAX_SAFE_INTEGER` and prove that the exact digits survive database write, API serialization, parsing, and response validation.

The internal SSE route is `/api/v1/events/stream`. The API returns `Content-Type: text/event-stream` and `Cache-Control: no-cache, no-transform`, emits comment heartbeats every 15–30 seconds, and uses outbox `sequence_no` as the resumable decimal-string event ID. Caddy streams this route directly; when explicitly configured, use `flush_interval -1`. `X-Accel-Buffering` is Nginx-specific and is not part of the Caddy baseline.

## 12. Deliberately unsupported entities

Do not create tables for `ADMIN`, branches, work schedules, shift handover, stale-shift disputes, retail orders, payment attempts, refunds, voids, reversals, room-session cancellations, deposits, split payments, memberships, VAT invoices, tips, peak/weekend pricing, bookings, OTP/CAPTCHA, or other public website concerns in internal v1.

There is no exceptional room-session cancellation path. If a room fails after use begins, the valid recovery is a room transfer that preserves the same session, time, items, stock allocation, shift, and business date. Even very short use remains billable and reaches `PAID` through the normal checkout flow.
