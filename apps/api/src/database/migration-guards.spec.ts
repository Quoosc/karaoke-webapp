import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('init_internal migration guard inventory', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../prisma/migrations/20260813120000_init_internal/migration.sql'),
    'utf8',
  );

  it('contains all 27 tables and 17 enums from the canonical design', () => {
    expect((migration.match(/CREATE TABLE/g) ?? []).length).toBe(27);
    expect((migration.match(/CREATE TYPE/g) ?? []).length).toBe(17);
  });

  it('contains the partial, exclusion, check and immutability guards', () => {
    expect(migration).toContain('ux_shifts_single_open');
    expect(migration).toContain('ux_room_usage_one_open_segment');
    expect(migration).toContain('ux_sessions_one_active_per_billing_root');
    expect(migration).toContain('ux_session_quotes_current');
    expect(migration).toContain('ex_surcharge_active_same_priority_dates');
    expect(migration).toContain('ck_inventory_movement_route');
    expect(migration).toContain('prevent_append_only_mutation');
    expect(migration).toContain('protect_checkout_time_original');
    expect(migration).toContain('prevent_closed_shift_mutation');
  });
});
