import { LOCK_ORDER, sortUniqueUuidIds } from './lock.service';

describe('LockService lock ordering', () => {
  it('sorts and deduplicates UUIDs independently of request order', () => {
    expect(
      sortUniqueUuidIds([
        '00000000-0000-7000-8000-000000000003',
        '00000000-0000-7000-8000-000000000001',
        '00000000-0000-7000-8000-000000000003',
        '00000000-0000-7000-8000-000000000002',
      ]),
    ).toEqual([
      '00000000-0000-7000-8000-000000000001',
      '00000000-0000-7000-8000-000000000002',
      '00000000-0000-7000-8000-000000000003',
    ]);
  });

  it('publishes the required global hierarchy', () => {
    expect(LOCK_ORDER).toEqual([
      'idempotency',
      'open_shift',
      'rooms_uuid_asc',
      'billing_roots_uuid_asc',
      'segments_items_session_stock',
      'global_stock_product_location',
    ]);
  });
});
