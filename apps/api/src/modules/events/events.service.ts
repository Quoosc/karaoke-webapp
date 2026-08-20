import { Injectable } from '@nestjs/common';

import { OutboxService } from '../../common/database/outbox.service';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class EventsService {
  constructor(
    private readonly outbox: OutboxService,
    private readonly prisma: PrismaService,
  ) {}

  replayAfter(sequence: bigint) {
    return this.outbox.findAfter(sequence);
  }

  async updateCursor(userId: string, sequence: bigint) {
    const current = await this.prisma.userEventCursor.findUnique({ where: { userId } });
    if (current && sequence <= current.lastSeenOutboxSequence) return;
    await this.prisma.userEventCursor.upsert({
      where: { userId },
      create: { userId, lastSeenOutboxSequence: sequence },
      update: { lastSeenOutboxSequence: sequence },
    });
  }
}
