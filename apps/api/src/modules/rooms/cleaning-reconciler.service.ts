import { randomUUID } from 'node:crypto';

import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { AuditService } from '../../common/database/audit.service';
import { LockService } from '../../common/database/lock.service';
import { OutboxService, type OutboxAppend } from '../../common/database/outbox.service';
import { TransactionService } from '../../common/database/transaction.service';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, RoomState } from '../../generated/prisma/client';

const RECONCILE_INTERVAL_MS = 30_000;

@Injectable()
export class CleaningReconcilerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CleaningReconcilerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionService,
    private readonly locks: LockService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  onApplicationBootstrap() {
    void this.runSafely();
    this.timer = setInterval(() => void this.runSafely(), RECONCILE_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async reconcileDueRooms(): Promise<number> {
    const due = await this.prisma.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT id FROM rooms WHERE state = 'CLEANING' AND cleaning_due_at <= CURRENT_TIMESTAMP ORDER BY id ASC`,
    );
    if (due.length === 0) return 0;
    return this.transactions.runWithRetry(async (tx) => {
      await this.locks.lockUuidRows(
        tx,
        'rooms',
        due.map((entry) => entry.id),
      );
      const stillDue = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT id FROM rooms WHERE id = ANY(${due.map((entry) => entry.id)}::uuid[]) AND state = 'CLEANING' AND cleaning_due_at <= CURRENT_TIMESTAMP ORDER BY id ASC`,
      );
      const current = await tx.room.findMany({
        where: { id: { in: stillDue.map((entry) => entry.id) }, state: RoomState.CLEANING },
        orderBy: { id: 'asc' },
      });
      const events: OutboxAppend[] = [];
      for (const room of current) {
        const updated = await tx.room.update({
          where: { id: room.id },
          data: {
            state: RoomState.AVAILABLE,
            cleaningStartedAt: null,
            cleaningDueAt: null,
            version: { increment: 1 },
          },
        });
        const requestId = randomUUID();
        await this.audit.append(tx, {
          action: 'ROOM_CLEANING_AUTO_COMPLETED',
          entityType: 'Room',
          entityId: room.id,
          requestId,
          before: { state: room.state, version: room.version },
          after: { state: updated.state, version: updated.version },
        });
        events.push({
          eventId: randomUUID(),
          eventType: 'ROOM_STATE_CHANGED',
          aggregateType: 'Room',
          aggregateId: room.id,
          payload: { roomId: room.id, state: updated.state, version: updated.version },
        });
      }
      for (const event of events) await this.outbox.append(tx, event);
      return current.length;
    });
  }

  private async runSafely() {
    if (this.running) return;
    this.running = true;
    try {
      await this.reconcileDueRooms();
    } catch (error) {
      this.logger.error(
        'Cleaning reconciliation failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
  }
}
