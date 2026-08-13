-- The extension is intentionally first: the surcharge overlap guard uses GiST
-- equality on integer priorities and range overlap for active date windows.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "role_enum" AS ENUM ('OWNER', 'CASHIER');

-- CreateEnum
CREATE TYPE "feature_flag_key_enum" AS ENUM ('DYNAMIC_BANK_QR_ENABLED', 'DISCOUNT_ENABLED', 'MEMBERSHIP_ENABLED', 'DEPOSIT_PAYMENT_ENABLED', 'SPLIT_PAYMENT_ENABLED');

-- CreateEnum
CREATE TYPE "room_type_enum" AS ENUM ('STANDARD', 'VIP');

-- CreateEnum
CREATE TYPE "room_state_enum" AS ENUM ('AVAILABLE', 'IN_USE', 'CLEANING', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "shift_status_enum" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "session_status_enum" AS ENUM ('ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "session_completion_reason_enum" AS ENUM ('PAID', 'MERGED');

-- CreateEnum
CREATE TYPE "segment_ended_reason_enum" AS ENUM ('TRANSFER', 'MERGE', 'PAID');

-- CreateEnum
CREATE TYPE "stock_policy_enum" AS ENUM ('BEER_SEALED_CASE', 'RETURN_UNOPENED_TO_MAIN', 'NON_RETURNABLE', 'NOT_TRACKED');

-- CreateEnum
CREATE TYPE "payment_method_enum" AS ENUM ('CASH', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "invoice_status_enum" AS ENUM ('PAID');

-- CreateEnum
CREATE TYPE "global_stock_location_enum" AS ENUM ('MAIN_STOCK', 'LOOSE_STOCK');

-- CreateEnum
CREATE TYPE "inventory_location_enum" AS ENUM ('MAIN_STOCK', 'ROOM_ALLOCATED', 'LOOSE_STOCK');

-- CreateEnum
CREATE TYPE "inventory_movement_type_enum" AS ENUM ('PURCHASE_IN', 'ALLOCATE_TO_ROOM', 'RETURN_TO_MAIN', 'RETURN_TO_LOOSE', 'SALE', 'INTERNAL_USE', 'DAMAGE', 'LOSS', 'STOCKTAKE_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "quote_type_enum" AS ENUM ('ESTIMATE', 'CHECKOUT');

-- CreateEnum
CREATE TYPE "idempotency_status_enum" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "actor_type_enum" AS ENUM ('USER', 'SYSTEM');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(80) NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "role_enum" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "locked_at" TIMESTAMPTZ(3),
    "password_changed_at" TIMESTAMPTZ(3) NOT NULL,
    "last_login_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "ip_hash" BYTEA,
    "user_agent_summary" VARCHAR(255),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flags" (
    "key" "feature_flag_key_enum" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "special_day_surcharge_rules" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "rate_bps" INTEGER NOT NULL,
    "priority" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" UUID NOT NULL,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "special_day_surcharge_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "room_type" "room_type_enum" NOT NULL,
    "hourly_rate_vnd" BIGINT NOT NULL,
    "state" "room_state_enum" NOT NULL DEFAULT 'AVAILABLE',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "cleaning_started_at" TIMESTAMPTZ(3),
    "cleaning_due_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_default_products" (
    "room_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "display_product_unit_id" UUID NOT NULL,
    "quantity_base_units" BIGINT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "room_default_products_pkey" PRIMARY KEY ("room_id","product_id")
);

-- CreateTable
CREATE TABLE "shifts" (
    "id" UUID NOT NULL,
    "shift_no" BIGSERIAL NOT NULL,
    "status" "shift_status_enum" NOT NULL DEFAULT 'OPEN',
    "business_date" DATE NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "opened_by_user_id" UUID NOT NULL,
    "opening_cash_vnd" BIGINT NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "closed_by_user_id" UUID,
    "cash_invoice_count" INTEGER,
    "cash_revenue_vnd" BIGINT,
    "transfer_invoice_count" INTEGER,
    "transfer_revenue_vnd" BIGINT,
    "total_revenue_vnd" BIGINT,
    "theoretical_cash_vnd" BIGINT,
    "actual_cash_vnd" BIGINT,
    "cash_variance_vnd" BIGINT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "sku" VARCHAR(60) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category_id" UUID NOT NULL,
    "base_unit_id" UUID NOT NULL,
    "sale_price_per_base_unit_vnd" BIGINT NOT NULL,
    "stock_policy" "stock_policy_enum" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_units" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "factor_to_base" BIGINT NOT NULL,
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "can_allocate_to_room" BOOLEAN NOT NULL DEFAULT true,
    "is_sealed_package" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_sessions" (
    "id" UUID NOT NULL,
    "session_no" BIGSERIAL NOT NULL,
    "shift_id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "status" "session_status_enum" NOT NULL DEFAULT 'ACTIVE',
    "completion_reason" "session_completion_reason_enum",
    "billing_root_session_id" UUID NOT NULL,
    "merged_into_session_id" UUID,
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "check_in_at" TIMESTAMPTZ(3) NOT NULL,
    "expected_end_at" TIMESTAMPTZ(3),
    "checkout_time_original" TIMESTAMPTZ(3),
    "checkout_time" TIMESTAMPTZ(3),
    "selected_payment_method" "payment_method_enum",
    "surcharge_rule_id" UUID,
    "surcharge_name_snapshot" VARCHAR(120),
    "surcharge_rate_bps_snapshot" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "room_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_usage_segments" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "sequence_no" INTEGER NOT NULL,
    "room_id" UUID NOT NULL,
    "room_name_snapshot" VARCHAR(80) NOT NULL,
    "room_type_snapshot" "room_type_enum" NOT NULL,
    "hourly_rate_vnd_snapshot" BIGINT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "ended_reason" "segment_ended_reason_enum",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "room_usage_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_items" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name_snapshot" VARCHAR(160) NOT NULL,
    "base_unit_name_snapshot" VARCHAR(60) NOT NULL,
    "unit_price_vnd_snapshot" BIGINT NOT NULL,
    "stock_policy_snapshot" "stock_policy_enum" NOT NULL,
    "quantity_base_units" BIGINT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_quotes" (
    "id" UUID NOT NULL,
    "billing_root_session_id" UUID NOT NULL,
    "quote_type" "quote_type_enum" NOT NULL,
    "cutoff_at" TIMESTAMPTZ(3) NOT NULL,
    "room_subtotal_raw_vnd" DECIMAL(20,6) NOT NULL,
    "item_subtotal_raw_vnd" DECIMAL(20,6) NOT NULL,
    "surcharge_raw_vnd" DECIMAL(20,6) NOT NULL,
    "discount_raw_vnd" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "pre_round_total_raw_vnd" DECIMAL(20,6) NOT NULL,
    "rounding_adjustment_raw_vnd" DECIMAL(20,6) NOT NULL,
    "final_total_vnd" BIGINT NOT NULL,
    "calculation_snapshot" JSONB NOT NULL,
    "calculated_at" TIMESTAMPTZ(3) NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_balances" (
    "product_id" UUID NOT NULL,
    "location" "global_stock_location_enum" NOT NULL,
    "quantity_base_units" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_balances_pkey" PRIMARY KEY ("product_id","location")
);

-- CreateTable
CREATE TABLE "session_stock_balances" (
    "session_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity_base_units" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_stock_balances_pkey" PRIMARY KEY ("session_id","product_id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "movement_no" BIGSERIAL NOT NULL,
    "movement_type" "inventory_movement_type_enum" NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity_base_units" BIGINT NOT NULL,
    "from_location" "inventory_location_enum",
    "to_location" "inventory_location_enum",
    "from_session_id" UUID,
    "to_session_id" UUID,
    "invoice_id" UUID,
    "request_id" UUID NOT NULL,
    "reason" TEXT,
    "source_balance_before" BIGINT,
    "source_balance_after" BIGINT,
    "destination_balance_before" BIGINT,
    "destination_balance_after" BIGINT,
    "actor_user_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "invoice_no" BIGSERIAL NOT NULL,
    "invoice_code" VARCHAR(40) NOT NULL,
    "billing_root_session_id" UUID NOT NULL,
    "shift_id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "status" "invoice_status_enum" NOT NULL DEFAULT 'PAID',
    "payment_method" "payment_method_enum" NOT NULL,
    "room_subtotal_raw_vnd" DECIMAL(20,6) NOT NULL,
    "item_subtotal_raw_vnd" DECIMAL(20,6) NOT NULL,
    "surcharge_rate_bps_snapshot" INTEGER NOT NULL DEFAULT 0,
    "surcharge_raw_vnd" DECIMAL(20,6) NOT NULL,
    "discount_raw_vnd" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "pre_round_total_raw_vnd" DECIMAL(20,6) NOT NULL,
    "rounding_adjustment_raw_vnd" DECIMAL(20,6) NOT NULL,
    "total_vnd" BIGINT NOT NULL,
    "paid_at" TIMESTAMPTZ(3) NOT NULL,
    "paid_by_user_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_session_links" (
    "invoice_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,

    CONSTRAINT "invoice_session_links_pkey" PRIMARY KEY ("invoice_id","session_id")
);

-- CreateTable
CREATE TABLE "invoice_room_lines" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "source_session_id" UUID NOT NULL,
    "source_segment_id" UUID NOT NULL,
    "sequence_no" INTEGER NOT NULL,
    "room_name_snapshot" VARCHAR(80) NOT NULL,
    "room_type_snapshot" "room_type_enum" NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3) NOT NULL,
    "billed_minutes" INTEGER NOT NULL,
    "hourly_rate_vnd_snapshot" BIGINT NOT NULL,
    "line_amount_raw_vnd" DECIMAL(20,6) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_room_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_item_lines" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "source_session_id" UUID NOT NULL,
    "source_session_item_id" UUID NOT NULL,
    "product_name_snapshot" VARCHAR(160) NOT NULL,
    "base_unit_name_snapshot" VARCHAR(60) NOT NULL,
    "quantity_base_units" BIGINT NOT NULL,
    "unit_price_vnd_snapshot" BIGINT NOT NULL,
    "line_amount_raw_vnd" DECIMAL(20,6) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_item_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_prints" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "print_number" INTEGER NOT NULL,
    "printed_at" TIMESTAMPTZ(3) NOT NULL,
    "printed_by_user_id" UUID NOT NULL,
    "is_copy" BOOLEAN NOT NULL,
    "request_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_prints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "scope" VARCHAR(160) NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "request_hash" BYTEA NOT NULL,
    "status" "idempotency_status_enum" NOT NULL DEFAULT 'IN_PROGRESS',
    "response_status" INTEGER,
    "response_body" JSONB,
    "resource_type" VARCHAR(80),
    "resource_id" UUID,
    "locked_until" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "sequence_no" BIGSERIAL NOT NULL,
    "event_id" UUID NOT NULL,
    "event_type" VARCHAR(100) NOT NULL,
    "aggregate_type" VARCHAR(80) NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3),
    "last_error_summary" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("sequence_no")
);

-- CreateTable
CREATE TABLE "user_event_cursors" (
    "user_id" UUID NOT NULL,
    "last_seen_outbox_sequence" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_event_cursors_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "audit_no" BIGSERIAL NOT NULL,
    "action" VARCHAR(100) NOT NULL,
    "actor_type" "actor_type_enum" NOT NULL,
    "actor_user_id" UUID,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID,
    "request_id" UUID,
    "before_data" JSONB,
    "after_data" JSONB,
    "metadata" JSONB NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "users_username_idx" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_expires_at_idx" ON "auth_sessions"("user_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "shifts_shift_no_key" ON "shifts"("shift_no");

-- CreateIndex
CREATE INDEX "shifts_status_idx" ON "shifts"("status");

-- CreateIndex
CREATE INDEX "shifts_business_date_opened_at_idx" ON "shifts"("business_date", "opened_at");

-- CreateIndex
CREATE UNIQUE INDEX "units_code_key" ON "units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "product_units_product_id_unit_id_key" ON "product_units"("product_id", "unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "room_sessions_session_no_key" ON "room_sessions"("session_no");

-- CreateIndex
CREATE INDEX "room_sessions_shift_id_status_idx" ON "room_sessions"("shift_id", "status");

-- CreateIndex
CREATE INDEX "room_sessions_billing_root_session_id_idx" ON "room_sessions"("billing_root_session_id");

-- CreateIndex
CREATE INDEX "room_sessions_business_date_idx" ON "room_sessions"("business_date");

-- CreateIndex
CREATE INDEX "room_usage_segments_room_id_idx" ON "room_usage_segments"("room_id");

-- CreateIndex
CREATE UNIQUE INDEX "room_usage_segments_session_id_sequence_no_key" ON "room_usage_segments"("session_id", "sequence_no");

-- CreateIndex
CREATE INDEX "session_items_session_id_product_id_idx" ON "session_items"("session_id", "product_id");

-- CreateIndex
CREATE INDEX "session_quotes_billing_root_session_id_quote_type_idx" ON "session_quotes"("billing_root_session_id", "quote_type");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_movements_movement_no_key" ON "inventory_movements"("movement_no");

-- CreateIndex
CREATE INDEX "inventory_movements_product_id_occurred_at_idx" ON "inventory_movements"("product_id", "occurred_at");

-- CreateIndex
CREATE INDEX "inventory_movements_invoice_id_idx" ON "inventory_movements"("invoice_id");

-- CreateIndex
CREATE INDEX "inventory_movements_request_id_idx" ON "inventory_movements"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_no_key" ON "invoices"("invoice_no");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_code_key" ON "invoices"("invoice_code");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_billing_root_session_id_key" ON "invoices"("billing_root_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_request_id_key" ON "invoices"("request_id");

-- CreateIndex
CREATE INDEX "invoices_shift_id_payment_method_paid_at_idx" ON "invoices"("shift_id", "payment_method", "paid_at");

-- CreateIndex
CREATE INDEX "invoices_business_date_paid_at_idx" ON "invoices"("business_date", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_prints_request_id_key" ON "invoice_prints"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_prints_invoice_id_print_number_key" ON "invoice_prints"("invoice_id", "print_number");

-- CreateIndex
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_scope_idempotency_key_key" ON "idempotency_records"("scope", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_events_event_id_key" ON "outbox_events"("event_id");

-- CreateIndex
CREATE INDEX "outbox_events_published_at_next_attempt_at_sequence_no_idx" ON "outbox_events"("published_at", "next_attempt_at", "sequence_no");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_audit_no_key" ON "audit_logs"("audit_no");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_occurred_at_idx" ON "audit_logs"("entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_occurred_at_idx" ON "audit_logs"("actor_user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_request_id_idx" ON "audit_logs"("request_id");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_day_surcharge_rules" ADD CONSTRAINT "special_day_surcharge_rules_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_day_surcharge_rules" ADD CONSTRAINT "special_day_surcharge_rules_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_default_products" ADD CONSTRAINT "room_default_products_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_default_products" ADD CONSTRAINT "room_default_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_default_products" ADD CONSTRAINT "room_default_products_display_product_unit_id_fkey" FOREIGN KEY ("display_product_unit_id") REFERENCES "product_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_opened_by_user_id_fkey" FOREIGN KEY ("opened_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_closed_by_user_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_base_unit_id_fkey" FOREIGN KEY ("base_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_sessions" ADD CONSTRAINT "room_sessions_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_sessions" ADD CONSTRAINT "room_sessions_billing_root_session_id_fkey" FOREIGN KEY ("billing_root_session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_sessions" ADD CONSTRAINT "room_sessions_merged_into_session_id_fkey" FOREIGN KEY ("merged_into_session_id") REFERENCES "room_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_sessions" ADD CONSTRAINT "room_sessions_surcharge_rule_id_fkey" FOREIGN KEY ("surcharge_rule_id") REFERENCES "special_day_surcharge_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_usage_segments" ADD CONSTRAINT "room_usage_segments_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_usage_segments" ADD CONSTRAINT "room_usage_segments_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_items" ADD CONSTRAINT "session_items_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_items" ADD CONSTRAINT "session_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_quotes" ADD CONSTRAINT "session_quotes_billing_root_session_id_fkey" FOREIGN KEY ("billing_root_session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_stock_balances" ADD CONSTRAINT "session_stock_balances_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_stock_balances" ADD CONSTRAINT "session_stock_balances_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_from_session_id_fkey" FOREIGN KEY ("from_session_id") REFERENCES "room_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_to_session_id_fkey" FOREIGN KEY ("to_session_id") REFERENCES "room_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_billing_root_session_id_fkey" FOREIGN KEY ("billing_root_session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_paid_by_user_id_fkey" FOREIGN KEY ("paid_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_session_links" ADD CONSTRAINT "invoice_session_links_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_session_links" ADD CONSTRAINT "invoice_session_links_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_room_lines" ADD CONSTRAINT "invoice_room_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_room_lines" ADD CONSTRAINT "invoice_room_lines_source_session_id_fkey" FOREIGN KEY ("source_session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_room_lines" ADD CONSTRAINT "invoice_room_lines_source_segment_id_fkey" FOREIGN KEY ("source_segment_id") REFERENCES "room_usage_segments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_item_lines" ADD CONSTRAINT "invoice_item_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_item_lines" ADD CONSTRAINT "invoice_item_lines_source_session_id_fkey" FOREIGN KEY ("source_session_id") REFERENCES "room_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_item_lines" ADD CONSTRAINT "invoice_item_lines_source_session_item_id_fkey" FOREIGN KEY ("source_session_item_id") REFERENCES "session_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_prints" ADD CONSTRAINT "invoice_prints_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_prints" ADD CONSTRAINT "invoice_prints_printed_by_user_id_fkey" FOREIGN KEY ("printed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_event_cursors" ADD CONSTRAINT "user_event_cursors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A new billing root points to itself. Deferring this self-FK lets the first
-- root row be inserted atomically while retaining a non-null relationship.
ALTER TABLE "room_sessions" DROP CONSTRAINT "room_sessions_billing_root_session_id_fkey";
ALTER TABLE "room_sessions" ADD CONSTRAINT "room_sessions_billing_root_session_id_fkey"
  FOREIGN KEY ("billing_root_session_id") REFERENCES "room_sessions"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED;

-- Phase 2 invariant layer. Prisma owns the table/column/FK definitions above;
-- these guards are deliberately kept in the reviewed migration because they
-- cannot be expressed safely in the Prisma schema alone.
CREATE UNIQUE INDEX "ux_users_username_lower" ON "users" (lower("username"));
CREATE UNIQUE INDEX "ux_rooms_name_lower" ON "rooms" (lower("name"));
CREATE UNIQUE INDEX "ux_product_categories_name_lower" ON "product_categories" (lower("name"));
CREATE UNIQUE INDEX "ux_products_sku_lower" ON "products" (lower("sku"));

CREATE INDEX "ix_auth_sessions_user_expiry" ON "auth_sessions" ("user_id", "expires_at");
CREATE INDEX "ix_shifts_status" ON "shifts" ("status");
CREATE INDEX "ix_shifts_business_date_opened_at" ON "shifts" ("business_date", "opened_at");
CREATE INDEX "ix_room_sessions_shift_status" ON "room_sessions" ("shift_id", "status");
CREATE INDEX "ix_room_sessions_billing_root" ON "room_sessions" ("billing_root_session_id");
CREATE INDEX "ix_room_sessions_business_date" ON "room_sessions" ("business_date");
CREATE INDEX "ix_room_usage_segments_room" ON "room_usage_segments" ("room_id");
CREATE INDEX "ix_session_items_session_product" ON "session_items" ("session_id", "product_id");
CREATE INDEX "ix_inventory_movements_product_time" ON "inventory_movements" ("product_id", "occurred_at");
CREATE INDEX "ix_inventory_movements_invoice" ON "inventory_movements" ("invoice_id");
CREATE INDEX "ix_inventory_movements_request" ON "inventory_movements" ("request_id");
CREATE INDEX "ix_invoices_shift_method_paid" ON "invoices" ("shift_id", "payment_method", "paid_at");
CREATE INDEX "ix_invoices_business_date_paid" ON "invoices" ("business_date", "paid_at");
CREATE INDEX "ix_idempotency_expires_at" ON "idempotency_records" ("expires_at");
CREATE INDEX "ix_outbox_publish_queue" ON "outbox_events" ("published_at", "next_attempt_at", "sequence_no");
CREATE INDEX "ix_audit_entity_time" ON "audit_logs" ("entity_type", "entity_id", "occurred_at");
CREATE INDEX "ix_audit_actor_time" ON "audit_logs" ("actor_user_id", "occurred_at");
CREATE INDEX "ix_audit_request" ON "audit_logs" ("request_id");

CREATE INDEX "ix_auth_sessions_active_user_expiry" ON "auth_sessions" ("user_id", "expires_at") WHERE "revoked_at" IS NULL;
CREATE UNIQUE INDEX "ux_shifts_single_open" ON "shifts" ((1)) WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "ux_product_units_one_base" ON "product_units" ("product_id") WHERE "is_base";
CREATE UNIQUE INDEX "ux_room_usage_one_open_segment" ON "room_usage_segments" ("room_id") WHERE "ended_at" IS NULL;
CREATE UNIQUE INDEX "ux_sessions_one_active_per_billing_root" ON "room_sessions" ("billing_root_session_id") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "ux_session_quotes_current" ON "session_quotes" ("billing_root_session_id", "quote_type") WHERE "is_current";

ALTER TABLE "special_day_surcharge_rules"
  ADD CONSTRAINT "ex_surcharge_active_same_priority_dates"
  EXCLUDE USING gist (
    "priority" WITH =,
    daterange("start_date", "end_date", '[]') WITH &&
  ) WHERE ("is_active");

ALTER TABLE "users"
  ADD CONSTRAINT "ck_users_version_positive" CHECK ("version" > 0),
  ADD CONSTRAINT "ck_users_username_trimmed" CHECK (length(trim("username")) > 0);
ALTER TABLE "special_day_surcharge_rules"
  ADD CONSTRAINT "ck_surcharge_dates" CHECK ("end_date" >= "start_date"),
  ADD CONSTRAINT "ck_surcharge_rate_bps" CHECK ("rate_bps" BETWEEN 0 AND 100000),
  ADD CONSTRAINT "ck_surcharge_version_positive" CHECK ("version" > 0);
ALTER TABLE "rooms"
  ADD CONSTRAINT "ck_rooms_hourly_rate" CHECK ("hourly_rate_vnd" >= 0),
  ADD CONSTRAINT "ck_rooms_cleaning_timestamps" CHECK (
    ("state" = 'CLEANING' AND "cleaning_started_at" IS NOT NULL AND "cleaning_due_at" IS NOT NULL AND "cleaning_due_at" > "cleaning_started_at")
    OR ("state" <> 'CLEANING' AND "cleaning_started_at" IS NULL AND "cleaning_due_at" IS NULL)
  ),
  ADD CONSTRAINT "ck_rooms_version_positive" CHECK ("version" > 0);
ALTER TABLE "room_default_products"
  ADD CONSTRAINT "ck_room_default_product_quantity" CHECK ("quantity_base_units" > 0);
ALTER TABLE "shifts"
  ADD CONSTRAINT "ck_shifts_open_closed_snapshot" CHECK (
    ("status" = 'OPEN' AND "closed_at" IS NULL AND "closed_by_user_id" IS NULL AND "cash_invoice_count" IS NULL AND "cash_revenue_vnd" IS NULL AND "transfer_invoice_count" IS NULL AND "transfer_revenue_vnd" IS NULL AND "total_revenue_vnd" IS NULL AND "theoretical_cash_vnd" IS NULL AND "actual_cash_vnd" IS NULL AND "cash_variance_vnd" IS NULL)
    OR ("status" = 'CLOSED' AND "closed_at" IS NOT NULL AND "closed_by_user_id" IS NOT NULL AND "cash_invoice_count" IS NOT NULL AND "cash_revenue_vnd" IS NOT NULL AND "transfer_invoice_count" IS NOT NULL AND "transfer_revenue_vnd" IS NOT NULL AND "total_revenue_vnd" IS NOT NULL AND "theoretical_cash_vnd" IS NOT NULL AND "actual_cash_vnd" IS NOT NULL AND "cash_variance_vnd" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_shifts_money_nonnegative" CHECK ("opening_cash_vnd" >= 0 AND COALESCE("cash_revenue_vnd", 0) >= 0 AND COALESCE("transfer_revenue_vnd", 0) >= 0 AND COALESCE("total_revenue_vnd", 0) >= 0 AND COALESCE("theoretical_cash_vnd", 0) >= 0 AND COALESCE("actual_cash_vnd", 0) >= 0),
  ADD CONSTRAINT "ck_shifts_counts_nonnegative" CHECK (COALESCE("cash_invoice_count", 0) >= 0 AND COALESCE("transfer_invoice_count", 0) >= 0),
  ADD CONSTRAINT "ck_shifts_version_positive" CHECK ("version" > 0);
ALTER TABLE "product_categories"
  ADD CONSTRAINT "ck_product_categories_version_positive" CHECK ("version" > 0);
ALTER TABLE "units"
  ADD CONSTRAINT "ck_units_version_positive" CHECK ("version" > 0);
ALTER TABLE "products"
  ADD CONSTRAINT "ck_products_sale_price" CHECK ("sale_price_per_base_unit_vnd" >= 0),
  ADD CONSTRAINT "ck_products_version_positive" CHECK ("version" > 0);
ALTER TABLE "product_units"
  ADD CONSTRAINT "ck_product_units_factor" CHECK ("factor_to_base" > 0),
  ADD CONSTRAINT "ck_product_units_base_factor" CHECK (NOT "is_base" OR "factor_to_base" = 1);
ALTER TABLE "room_sessions"
  ADD CONSTRAINT "ck_room_sessions_completion" CHECK (
    ("status" = 'ACTIVE' AND "completion_reason" IS NULL AND "completed_at" IS NULL)
    OR ("status" = 'COMPLETED' AND "completion_reason" IS NOT NULL AND "completed_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_room_sessions_checkout_pair" CHECK (("checkout_time_original" IS NULL AND "checkout_time" IS NULL) OR ("checkout_time_original" IS NOT NULL AND "checkout_time" IS NOT NULL)),
  ADD CONSTRAINT "ck_room_sessions_surcharge_rate" CHECK ("surcharge_rate_bps_snapshot" BETWEEN 0 AND 100000),
  ADD CONSTRAINT "ck_room_sessions_version_positive" CHECK ("version" > 0);
ALTER TABLE "room_usage_segments"
  ADD CONSTRAINT "ck_room_usage_segment_rate" CHECK ("hourly_rate_vnd_snapshot" >= 0),
  ADD CONSTRAINT "ck_room_usage_segment_end" CHECK (("ended_at" IS NULL AND "ended_reason" IS NULL) OR ("ended_at" IS NOT NULL AND "ended_reason" IS NOT NULL AND "ended_at" > "started_at"));
ALTER TABLE "session_items"
  ADD CONSTRAINT "ck_session_items_quantity" CHECK ("quantity_base_units" > 0),
  ADD CONSTRAINT "ck_session_items_price" CHECK ("unit_price_vnd_snapshot" >= 0),
  ADD CONSTRAINT "ck_session_items_version_positive" CHECK ("version" > 0);
ALTER TABLE "session_quotes"
  ADD CONSTRAINT "ck_session_quotes_raw_values" CHECK ("room_subtotal_raw_vnd" >= 0 AND "item_subtotal_raw_vnd" >= 0 AND "surcharge_raw_vnd" >= 0 AND "discount_raw_vnd" >= 0 AND "pre_round_total_raw_vnd" >= 0 AND "rounding_adjustment_raw_vnd" >= 0),
  ADD CONSTRAINT "ck_session_quotes_final_total" CHECK ("final_total_vnd" >= 0 AND mod("final_total_vnd", 1000) = 0);
ALTER TABLE "stock_balances"
  ADD CONSTRAINT "ck_stock_balances_quantity" CHECK ("quantity_base_units" >= 0),
  ADD CONSTRAINT "ck_stock_balances_version_positive" CHECK ("version" > 0);
ALTER TABLE "session_stock_balances"
  ADD CONSTRAINT "ck_session_stock_balances_quantity" CHECK ("quantity_base_units" >= 0),
  ADD CONSTRAINT "ck_session_stock_balances_version_positive" CHECK ("version" > 0);
ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "ck_inventory_movement_quantity" CHECK ("quantity_base_units" > 0),
  ADD CONSTRAINT "ck_inventory_movement_balances" CHECK (("source_balance_before" IS NULL OR "source_balance_before" >= 0) AND ("source_balance_after" IS NULL OR "source_balance_after" >= 0) AND ("destination_balance_before" IS NULL OR "destination_balance_before" >= 0) AND ("destination_balance_after" IS NULL OR "destination_balance_after" >= 0)),
  ADD CONSTRAINT "ck_inventory_movement_route" CHECK (
    ("movement_type" = 'PURCHASE_IN' AND "from_location" IS NULL AND "to_location" = 'MAIN_STOCK' AND "from_session_id" IS NULL AND "to_session_id" IS NULL AND "invoice_id" IS NULL)
    OR ("movement_type" = 'ALLOCATE_TO_ROOM' AND "from_location" = 'MAIN_STOCK' AND "to_location" = 'ROOM_ALLOCATED' AND "from_session_id" IS NULL AND "to_session_id" IS NOT NULL AND "invoice_id" IS NULL)
    OR ("movement_type" = 'RETURN_TO_MAIN' AND "from_location" = 'ROOM_ALLOCATED' AND "to_location" = 'MAIN_STOCK' AND "from_session_id" IS NOT NULL AND "to_session_id" IS NULL AND "invoice_id" IS NULL)
    OR ("movement_type" = 'RETURN_TO_LOOSE' AND "from_location" = 'ROOM_ALLOCATED' AND "to_location" = 'LOOSE_STOCK' AND "from_session_id" IS NOT NULL AND "to_session_id" IS NULL AND "invoice_id" IS NULL)
    OR ("movement_type" = 'SALE' AND "from_location" = 'ROOM_ALLOCATED' AND "to_location" IS NULL AND "from_session_id" IS NOT NULL AND "to_session_id" IS NULL AND "invoice_id" IS NOT NULL)
    OR ("movement_type" IN ('INTERNAL_USE', 'DAMAGE', 'LOSS', 'STOCKTAKE_ADJUSTMENT') AND "from_location" IN ('MAIN_STOCK', 'LOOSE_STOCK', 'ROOM_ALLOCATED') AND "to_location" IS NULL AND "invoice_id" IS NULL AND length(trim(COALESCE("reason", ''))) > 0)
  );
ALTER TABLE "invoices"
  ADD CONSTRAINT "ck_invoices_raw_values" CHECK ("room_subtotal_raw_vnd" >= 0 AND "item_subtotal_raw_vnd" >= 0 AND "surcharge_raw_vnd" >= 0 AND "discount_raw_vnd" >= 0 AND "pre_round_total_raw_vnd" >= 0 AND "rounding_adjustment_raw_vnd" >= 0),
  ADD CONSTRAINT "ck_invoices_total" CHECK ("total_vnd" >= 0 AND mod("total_vnd", 1000) = 0),
  ADD CONSTRAINT "ck_invoices_surcharge_rate" CHECK ("surcharge_rate_bps_snapshot" BETWEEN 0 AND 100000);
ALTER TABLE "invoice_room_lines"
  ADD CONSTRAINT "ck_invoice_room_line_values" CHECK ("billed_minutes" > 0 AND "hourly_rate_vnd_snapshot" >= 0 AND "line_amount_raw_vnd" >= 0 AND "ended_at" > "started_at");
ALTER TABLE "invoice_item_lines"
  ADD CONSTRAINT "ck_invoice_item_line_values" CHECK ("quantity_base_units" > 0 AND "unit_price_vnd_snapshot" >= 0 AND "line_amount_raw_vnd" >= 0);
ALTER TABLE "invoice_prints"
  ADD CONSTRAINT "ck_invoice_print_number" CHECK ("print_number" > 0);
ALTER TABLE "idempotency_records"
  ADD CONSTRAINT "ck_idempotency_window" CHECK ("expires_at" >= "locked_until");
ALTER TABLE "outbox_events"
  ADD CONSTRAINT "ck_outbox_event_type" CHECK ("event_type" IN ('ROOM_STATE_CHANGED', 'SESSION_UPDATED', 'SHIFT_UPDATED', 'INVENTORY_UPDATED')),
  ADD CONSTRAINT "ck_outbox_attempt_count" CHECK ("attempt_count" >= 0);
ALTER TABLE "user_event_cursors"
  ADD CONSTRAINT "ck_user_event_cursor_nonnegative" CHECK ("last_seen_outbox_sequence" >= 0);

CREATE OR REPLACE FUNCTION prevent_append_only_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append-only table % cannot be mutated', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION prevent_closed_shift_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status = 'CLOSED' THEN
    RAISE EXCEPTION 'closed shifts are immutable' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION protect_checkout_time_original() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.checkout_time_original IS NOT NULL AND NEW.checkout_time_original IS DISTINCT FROM OLD.checkout_time_original THEN
    RAISE EXCEPTION 'checkout_time_original is immutable once set' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_shifts_closed_immutable BEFORE UPDATE OR DELETE ON "shifts" FOR EACH ROW EXECUTE FUNCTION prevent_closed_shift_mutation();
CREATE TRIGGER trg_room_sessions_checkout_original BEFORE UPDATE ON "room_sessions" FOR EACH ROW EXECUTE FUNCTION protect_checkout_time_original();

CREATE TRIGGER trg_invoices_append_only BEFORE UPDATE OR DELETE ON "invoices" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
CREATE TRIGGER trg_invoice_session_links_append_only BEFORE UPDATE OR DELETE ON "invoice_session_links" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
CREATE TRIGGER trg_invoice_room_lines_append_only BEFORE UPDATE OR DELETE ON "invoice_room_lines" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
CREATE TRIGGER trg_invoice_item_lines_append_only BEFORE UPDATE OR DELETE ON "invoice_item_lines" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
CREATE TRIGGER trg_invoice_prints_append_only BEFORE UPDATE OR DELETE ON "invoice_prints" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
CREATE TRIGGER trg_inventory_movements_append_only BEFORE UPDATE OR DELETE ON "inventory_movements" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
CREATE TRIGGER trg_audit_logs_append_only BEFORE UPDATE OR DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
