import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

import type { TransactionClient } from './transaction.service';

const lockableTables = {
  rooms: 'rooms',
  billingRoots: 'room_sessions',
  sessions: 'room_sessions',
  shifts: 'shifts',
  products: 'products',
} as const;

/** Every command must acquire locks in this order (never by request order). */
export const LOCK_ORDER = [
  'idempotency',
  'open_shift',
  'rooms_uuid_asc',
  'billing_roots_uuid_asc',
  'segments_items_session_stock',
  'global_stock_product_location',
] as const;

export type LockableTable = keyof typeof lockableTables;

export function sortUniqueUuidIds(ids: readonly string[]) {
  return [...new Set(ids)].sort();
}

@Injectable()
export class LockService {
  async lockOpenShift(tx: TransactionClient) {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(7520250813)`);
  }

  async lockUuidRows(tx: TransactionClient, table: LockableTable, ids: readonly string[]) {
    if (ids.length === 0) return [] as Array<{ id: string }>;
    const uniqueSortedIds = sortUniqueUuidIds(ids);
    const tableName = lockableTables[table];
    return tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT id FROM ${Prisma.raw(`"${tableName}"`)} WHERE id = ANY(${uniqueSortedIds}::uuid[]) ORDER BY id ASC FOR UPDATE`,
    );
  }
}
