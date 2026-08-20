import { Pool, type QueryResult } from 'pg';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

const ownerId = '00000000-0000-7000-8000-000000000001';
const shiftId = '00000000-0000-7000-8000-000000000002';
const roomId = '00000000-0000-7000-8000-000000000003';
const rootId = '00000000-0000-7000-8000-000000000004';
const segmentId = '00000000-0000-7000-8000-000000000005';
const categoryId = '00000000-0000-7000-8000-000000000006';
const unitId = '00000000-0000-7000-8000-000000000007';
const productId = '00000000-0000-7000-8000-000000000008';
const productUnitId = '00000000-0000-7000-8000-000000000009';
const itemId = '00000000-0000-7000-8000-000000000010';

const uuid = (last: number) => `00000000-0000-7000-8000-${last.toString().padStart(12, '0')}`;

describeDatabase('init_internal PostgreSQL invariant matrix', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  async function query<T extends QueryResult = QueryResult>(text: string, values: unknown[] = []) {
    return pool.query<T>(text, values);
  }

  async function expectSqlState(name: string, text: string, values: unknown[], sqlState: string) {
    let caught: { code?: string } | undefined;
    try {
      await query(text, values);
    } catch (error) {
      caught = error as { code?: string };
    }
    if (!caught) {
      throw new Error(`${name}: operation unexpectedly succeeded`);
    }
    expect(caught.code).toBe(sqlState);
  }

  async function resetFixtures() {
    await query(
      'TRUNCATE TABLE audit_logs, inventory_movements, invoices, invoice_session_links, invoice_room_lines, invoice_item_lines, invoice_prints, session_quotes, room_usage_segments, room_sessions, session_stock_balances, stock_balances, product_units, products, product_categories, units, room_default_products, rooms, shifts, auth_sessions, users, special_day_surcharge_rules, idempotency_records, outbox_events, user_event_cursors CASCADE',
    );
  }

  async function insertInvoice(invoiceId = uuid(100), requestId = uuid(101), total = 0) {
    await query(
      `INSERT INTO invoices
       (id, invoice_code, billing_root_session_id, shift_id, business_date, payment_method,
        room_subtotal_raw_vnd, item_subtotal_raw_vnd, surcharge_raw_vnd, pre_round_total_raw_vnd,
        rounding_adjustment_raw_vnd, total_vnd, paid_at, paid_by_user_id, request_id)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, 'CASH', 0, 0, 0, 0, 0, $5, now(), $6, $7)`,
      [invoiceId, `INV-${invoiceId.slice(-6)}`, rootId, shiftId, total, ownerId, requestId],
    );
    return invoiceId;
  }

  beforeAll(async () => {
    await pool.query('SELECT 1');
  });

  beforeEach(async () => {
    await resetFixtures();
    await query(
      `INSERT INTO users (id, username, display_name, password_hash, role, password_changed_at, created_at, updated_at)
       VALUES ($1, 'owner', 'Owner', 'argon2id$test', 'OWNER', now(), now(), now())`,
      [ownerId],
    );
    await query(
      `INSERT INTO shifts (id, business_date, opened_at, opened_by_user_id, opening_cash_vnd, created_at, updated_at)
       VALUES ($1, CURRENT_DATE, now(), $2, 0, now(), now())`,
      [shiftId, ownerId],
    );
    await query(
      `INSERT INTO rooms (id, name, room_type, hourly_rate_vnd, created_at, updated_at)
       VALUES ($1, 'A01', 'STANDARD', 100000, now(), now())`,
      [roomId],
    );
    await query(
      `INSERT INTO product_categories (id, name, created_at, updated_at) VALUES ($1, 'Drinks', now(), now())`,
      [categoryId],
    );
    await query(
      `INSERT INTO units (id, code, name, created_at, updated_at) VALUES ($1, 'BOT', 'Bottle', now(), now())`,
      [unitId],
    );
    await query(
      `INSERT INTO products (id, sku, name, category_id, base_unit_id, sale_price_per_base_unit_vnd, stock_policy, created_at, updated_at)
       VALUES ($1, 'BEER', 'Beer', $2, $3, 10000, 'NON_RETURNABLE', now(), now())`,
      [productId, categoryId, unitId],
    );
    await query(
      `INSERT INTO product_units (id, product_id, unit_id, factor_to_base, is_base, created_at, updated_at)
       VALUES ($1, $2, $3, 1, true, now(), now())`,
      [productUnitId, productId, unitId],
    );
    await query(
      `INSERT INTO room_sessions (id, shift_id, business_date, billing_root_session_id, opened_at, check_in_at, created_at, updated_at)
       VALUES ($1, $2, CURRENT_DATE, $1, now(), now(), now(), now())`,
      [rootId, shiftId],
    );
    await query(
      `INSERT INTO room_usage_segments
       (id, session_id, sequence_no, room_id, room_name_snapshot, room_type_snapshot,
        hourly_rate_vnd_snapshot, started_at, created_at, updated_at)
       VALUES ($1, $2, 1, $3, 'A01', 'STANDARD', 100000, now() - interval '5 minutes', now(), now())`,
      [segmentId, rootId, roomId],
    );
    await query(
      `INSERT INTO session_items
       (id, session_id, product_id, product_name_snapshot, base_unit_name_snapshot,
        unit_price_vnd_snapshot, stock_policy_snapshot, quantity_base_units, created_at, updated_at)
       VALUES ($1, $2, $3, 'Beer', 'Bottle', 10000, 'NON_RETURNABLE', 1, now(), now())`,
      [itemId, rootId, productId],
    );
  });

  afterAll(async () => {
    await resetFixtures();
    await pool.end();
  });

  it('rejects a second OPEN shift', async () => {
    await expectSqlState(
      'second open shift',
      `INSERT INTO shifts (id, business_date, opened_at, opened_by_user_id, opening_cash_vnd, created_at, updated_at) VALUES ($1, CURRENT_DATE, now(), $2, 0, now(), now())`,
      [uuid(200), ownerId],
      '23505',
    );
  });

  it('rejects a second open segment for one room', async () => {
    await expectSqlState(
      'second open segment',
      `INSERT INTO room_usage_segments (id, session_id, sequence_no, room_id, room_name_snapshot, room_type_snapshot, hourly_rate_vnd_snapshot, started_at, created_at, updated_at) VALUES ($1, $2, 2, $3, 'A01', 'STANDARD', 100000, now(), now(), now())`,
      [uuid(201), rootId, roomId],
      '23505',
    );
  });

  it('rejects a second ACTIVE session for one billing root', async () => {
    await expectSqlState(
      'second active billing root',
      `INSERT INTO room_sessions (id, shift_id, business_date, billing_root_session_id, opened_at, check_in_at, created_at, updated_at) VALUES ($1, $2, CURRENT_DATE, $3, now(), now(), now(), now())`,
      [uuid(202), shiftId, rootId],
      '23505',
    );
  });

  it('rejects a second current quote for one root and type', async () => {
    const columns =
      '(id, billing_root_session_id, quote_type, cutoff_at, room_subtotal_raw_vnd, item_subtotal_raw_vnd, surcharge_raw_vnd, pre_round_total_raw_vnd, rounding_adjustment_raw_vnd, final_total_vnd, calculation_snapshot, calculated_at, created_at, updated_at)';
    const values = [uuid(203), rootId];
    await query(
      `INSERT INTO session_quotes ${columns} VALUES ($1, $2, 'ESTIMATE', now(), 0, 0, 0, 0, 0, 0, '{}', now(), now(), now())`,
      values,
    );
    await expectSqlState(
      'second current quote',
      `INSERT INTO session_quotes ${columns} VALUES ($1, $2, 'ESTIMATE', now(), 0, 0, 0, 0, 0, 0, '{}', now(), now(), now())`,
      [uuid(204), rootId],
      '23505',
    );
  });

  it('rejects overlapping equal-priority active surcharge rules', async () => {
    await query(
      `INSERT INTO special_day_surcharge_rules (id, name, start_date, end_date, rate_bps, priority, created_by_user_id, created_at, updated_at) VALUES ($1, 'Holiday 1', CURRENT_DATE, CURRENT_DATE + 2, 1000, 1, $2, now(), now())`,
      [uuid(205), ownerId],
    );
    await expectSqlState(
      'overlapping surcharge',
      `INSERT INTO special_day_surcharge_rules (id, name, start_date, end_date, rate_bps, priority, created_by_user_id, created_at, updated_at) VALUES ($1, 'Holiday 2', CURRENT_DATE + 1, CURRENT_DATE + 3, 1000, 1, $2, now(), now())`,
      [uuid(206), ownerId],
      '23P01',
    );
  });

  it('rejects invalid surcharge date range and rate', async () => {
    await expectSqlState(
      'invalid surcharge dates',
      `INSERT INTO special_day_surcharge_rules (id, name, start_date, end_date, rate_bps, priority, created_by_user_id, created_at, updated_at) VALUES ($1, 'Bad dates', CURRENT_DATE + 1, CURRENT_DATE, 1000, 2, $2, now(), now())`,
      [uuid(207), ownerId],
      '23514',
    );
    await expectSqlState(
      'invalid surcharge rate',
      `INSERT INTO special_day_surcharge_rules (id, name, start_date, end_date, rate_bps, priority, created_by_user_id, created_at, updated_at) VALUES ($1, 'Bad rate', CURRENT_DATE, CURRENT_DATE, 100001, 2, $2, now(), now())`,
      [uuid(208), ownerId],
      '23514',
    );
  });

  it('rejects negative stock, negative money and non-positive quantity', async () => {
    await expectSqlState(
      'negative stock',
      `INSERT INTO stock_balances (product_id, location, quantity_base_units, updated_at) VALUES ($1, 'MAIN_STOCK', -1, now())`,
      [productId],
      '23514',
    );
    await expectSqlState(
      'negative room rate',
      `UPDATE rooms SET hourly_rate_vnd = -1 WHERE id = $1`,
      [roomId],
      '23514',
    );
    await expectSqlState(
      'zero item quantity',
      `UPDATE session_items SET quantity_base_units = 0 WHERE id = $1`,
      [itemId],
      '23514',
    );
  });

  it('rejects CLEANING without valid timestamps', async () => {
    await expectSqlState(
      'cleaning timestamps missing',
      `UPDATE rooms SET state = 'CLEANING', cleaning_started_at = NULL, cleaning_due_at = NULL WHERE id = $1`,
      [roomId],
      '23514',
    );
    await expectSqlState(
      'cleaning due before start',
      `UPDATE rooms SET state = 'CLEANING', cleaning_started_at = now(), cleaning_due_at = now() - interval '1 minute' WHERE id = $1`,
      [roomId],
      '23514',
    );
  });

  it('rejects invalid session completion tuple', async () => {
    await expectSqlState(
      'completed without reason',
      `UPDATE room_sessions SET status = 'COMPLETED' WHERE id = $1`,
      [rootId],
      '23514',
    );
  });

  it('rejects one-sided checkout timestamps and checkout original rewrites', async () => {
    await expectSqlState(
      'one-sided checkout timestamp',
      `UPDATE room_sessions SET checkout_time = now() WHERE id = $1`,
      [rootId],
      '23514',
    );
    await query(
      `UPDATE room_sessions SET checkout_time_original = now(), checkout_time = now() WHERE id = $1`,
      [rootId],
    );
    await expectSqlState(
      'checkout original rewrite',
      `UPDATE room_sessions SET checkout_time_original = now() + interval '1 minute' WHERE id = $1`,
      [rootId],
      '55000',
    );
    await expectSqlState(
      'checkout original delete',
      `UPDATE room_sessions SET checkout_time_original = NULL, checkout_time = NULL WHERE id = $1`,
      [rootId],
      '55000',
    );
  });

  it('rejects segment end before start and reason mismatch', async () => {
    await expectSqlState(
      'segment end before start',
      `UPDATE room_usage_segments SET ended_at = started_at WHERE id = $1`,
      [segmentId],
      '23514',
    );
    await expectSqlState(
      'segment reason without end',
      `UPDATE room_usage_segments SET ended_reason = 'PAID' WHERE id = $1`,
      [segmentId],
      '23514',
    );
  });

  it('rejects invoice status values other than PAID', async () => {
    await expectSqlState(
      'non-paid invoice status',
      `INSERT INTO invoices (id, invoice_code, billing_root_session_id, shift_id, business_date, status, payment_method, room_subtotal_raw_vnd, item_subtotal_raw_vnd, surcharge_raw_vnd, pre_round_total_raw_vnd, rounding_adjustment_raw_vnd, total_vnd, paid_at, paid_by_user_id, request_id) VALUES ($1, 'INV-STATUS', $2, $3, CURRENT_DATE, $4, 'CASH', 0, 0, 0, 0, 0, 0, now(), $5, $6)`,
      [uuid(210), rootId, shiftId, 'VOID', ownerId, uuid(211)],
      '22P02',
    );
  });

  it('rejects invoice totals that are not multiples of 1,000', async () => {
    await expectSqlState(
      'invoice total rounding',
      `INSERT INTO invoices (id, invoice_code, billing_root_session_id, shift_id, business_date, payment_method, room_subtotal_raw_vnd, item_subtotal_raw_vnd, surcharge_raw_vnd, pre_round_total_raw_vnd, rounding_adjustment_raw_vnd, total_vnd, paid_at, paid_by_user_id, request_id) VALUES ($1, 'INV-ROUND', $2, $3, CURRENT_DATE, 'CASH', 0, 0, 0, 0, 0, 1001, now(), $4, $5)`,
      [uuid(212), rootId, shiftId, ownerId, uuid(213)],
      '23514',
    );
  });

  it('rejects update and delete of invoices', async () => {
    const invoiceId = await insertInvoice(uuid(214), uuid(215));
    await expectSqlState(
      'invoice update',
      `UPDATE invoices SET invoice_code = 'INV-CHANGED' WHERE id = $1`,
      [invoiceId],
      '55000',
    );
    await expectSqlState(
      'invoice delete',
      `DELETE FROM invoices WHERE id = $1`,
      [invoiceId],
      '55000',
    );
  });

  it('rejects update and delete of every invoice child snapshot table', async () => {
    const invoiceId = await insertInvoice(uuid(216), uuid(217));
    const linkId = uuid(218);
    await query(`INSERT INTO invoice_session_links (invoice_id, session_id) VALUES ($1, $2)`, [
      invoiceId,
      rootId,
    ]);
    await expectSqlState(
      'invoice session link update',
      `UPDATE invoice_session_links SET session_id = $1 WHERE invoice_id = $2`,
      [uuid(219), invoiceId],
      '55000',
    );
    await expectSqlState(
      'invoice session link delete',
      `DELETE FROM invoice_session_links WHERE invoice_id = $1`,
      [invoiceId],
      '55000',
    );
    await query(
      `INSERT INTO invoice_room_lines (id, invoice_id, source_session_id, source_segment_id, sequence_no, room_name_snapshot, room_type_snapshot, started_at, ended_at, billed_minutes, hourly_rate_vnd_snapshot, line_amount_raw_vnd) VALUES ($1, $2, $3, $4, 1, 'A01', 'STANDARD', now() - interval '2 minutes', now(), 2, 100000, 0)`,
      [linkId, invoiceId, rootId, segmentId],
    );
    await expectSqlState(
      'invoice room line update',
      `UPDATE invoice_room_lines SET billed_minutes = 3 WHERE id = $1`,
      [linkId],
      '55000',
    );
    await expectSqlState(
      'invoice room line delete',
      `DELETE FROM invoice_room_lines WHERE id = $1`,
      [linkId],
      '55000',
    );
    await query(
      `INSERT INTO invoice_item_lines (id, invoice_id, source_session_id, source_session_item_id, product_name_snapshot, base_unit_name_snapshot, quantity_base_units, unit_price_vnd_snapshot, line_amount_raw_vnd) VALUES ($1, $2, $3, $4, 'Beer', 'Bottle', 1, 10000, 10000)`,
      [uuid(220), invoiceId, rootId, itemId],
    );
    await expectSqlState(
      'invoice item line update',
      `UPDATE invoice_item_lines SET quantity_base_units = 2 WHERE id = $1`,
      [uuid(220)],
      '55000',
    );
    await expectSqlState(
      'invoice item line delete',
      `DELETE FROM invoice_item_lines WHERE id = $1`,
      [uuid(220)],
      '55000',
    );
    await query(
      `INSERT INTO invoice_prints (id, invoice_id, print_number, printed_at, printed_by_user_id, is_copy, request_id) VALUES ($1, $2, 1, now(), $3, false, $4)`,
      [uuid(221), invoiceId, ownerId, uuid(222)],
    );
    await expectSqlState(
      'invoice print update',
      `UPDATE invoice_prints SET is_copy = true WHERE id = $1`,
      [uuid(221)],
      '55000',
    );
    await expectSqlState(
      'invoice print delete',
      `DELETE FROM invoice_prints WHERE id = $1`,
      [uuid(221)],
      '55000',
    );
  });

  it('rejects update and delete of inventory movements', async () => {
    const movementId = uuid(223);
    await query(
      `INSERT INTO inventory_movements (id, movement_type, product_id, quantity_base_units, to_location, request_id, occurred_at, created_at) VALUES ($1, 'PURCHASE_IN', $2, 1, 'MAIN_STOCK', $3, now(), now())`,
      [movementId, productId, uuid(224)],
    );
    await expectSqlState(
      'inventory movement update',
      `UPDATE inventory_movements SET quantity_base_units = 2 WHERE id = $1`,
      [movementId],
      '55000',
    );
    await expectSqlState(
      'inventory movement delete',
      `DELETE FROM inventory_movements WHERE id = $1`,
      [movementId],
      '55000',
    );
  });

  it('rejects update and delete of audit logs', async () => {
    const auditId = uuid(225);
    await query(
      `INSERT INTO audit_logs (id, action, actor_type, entity_type, metadata, occurred_at, created_at) VALUES ($1, 'TEST', 'SYSTEM', 'test', '{}', now(), now())`,
      [auditId],
    );
    await expectSqlState(
      'audit update',
      `UPDATE audit_logs SET action = 'CHANGED' WHERE id = $1`,
      [auditId],
      '55000',
    );
    await expectSqlState(
      'audit delete',
      `DELETE FROM audit_logs WHERE id = $1`,
      [auditId],
      '55000',
    );
  });

  it('allows OPEN to CLOSED once, then rejects update and delete', async () => {
    await query(
      `UPDATE shifts SET status = 'CLOSED', closed_at = now(), closed_by_user_id = $1, cash_invoice_count = 0, cash_revenue_vnd = 0, transfer_invoice_count = 0, transfer_revenue_vnd = 0, total_revenue_vnd = 0, theoretical_cash_vnd = 0, actual_cash_vnd = 0, cash_variance_vnd = 0 WHERE id = $2`,
      [ownerId, shiftId],
    );
    await expectSqlState(
      'closed shift update',
      `UPDATE shifts SET opening_cash_vnd = 1 WHERE id = $1`,
      [shiftId],
      '55000',
    );
    await expectSqlState(
      'closed shift delete',
      `DELETE FROM shifts WHERE id = $1`,
      [shiftId],
      '55000',
    );
  });

  it('rejects invalid inventory route and missing exceptional reason', async () => {
    await expectSqlState(
      'invalid purchase route',
      `INSERT INTO inventory_movements (id, movement_type, product_id, quantity_base_units, from_location, to_location, request_id, occurred_at, created_at) VALUES ($1, 'PURCHASE_IN', $2, 1, 'LOOSE_STOCK', 'MAIN_STOCK', $3, now(), now())`,
      [uuid(226), productId, uuid(227)],
      '23514',
    );
    await expectSqlState(
      'missing exceptional reason',
      `INSERT INTO inventory_movements (id, movement_type, product_id, quantity_base_units, from_location, request_id, occurred_at, created_at) VALUES ($1, 'DAMAGE', $2, 1, 'MAIN_STOCK', $3, now(), now())`,
      [uuid(228), productId, uuid(229)],
      '23514',
    );
  });

  it('rejects negative quote raw money', async () => {
    await expectSqlState(
      'negative quote raw value',
      `INSERT INTO session_quotes (id, billing_root_session_id, quote_type, cutoff_at, room_subtotal_raw_vnd, item_subtotal_raw_vnd, surcharge_raw_vnd, pre_round_total_raw_vnd, rounding_adjustment_raw_vnd, final_total_vnd, calculation_snapshot, calculated_at, updated_at) VALUES ($1, $2, 'ESTIMATE', now(), -1, 0, 0, 0, 0, 0, '{}', now(), now())`,
      [uuid(230), rootId],
      '23514',
    );
  });
});
