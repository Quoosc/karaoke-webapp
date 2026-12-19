import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

import { PrismaService } from '../../database/prisma.service';
import type { TransactionClient } from './transaction.service';

export type OutboxAppend = {
  eventId: string;
  eventType: 'ROOM_STATE_CHANGED' | 'SESSION_UPDATED' | 'SHIFT_UPDATED' | 'INVENTORY_UPDATED';
  aggregateType: string;
  aggregateId: string;
  payload: Prisma.InputJsonObject;
  occurredAt?: Date;
};

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async append(tx: TransactionClient, event: OutboxAppend) {
    // Use the two-int advisory namespace, separate from the one-bigint business locks.
    // Acquire only after business row locks and before INSERT allocates its identity.
    // PostgreSQL holds this lock through commit/rollback. Readers never wait on a gap.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(75202508, 1)`;
    return tx.outboxEvent.create({
      data: {
        eventId: event.eventId,
        eventType: event.eventType,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        payload: event.payload,
        occurredAt: event.occurredAt ?? new Date(),
      },
    });
  }

  findAfter(sequence: bigint, limit = 100) {
    return this.prisma.outboxEvent.findMany({
      where: { sequenceNo: { gt: sequence } },
      orderBy: { sequenceNo: 'asc' },
      take: limit,
    });
  }
}
