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
    await this.prisma.$executeRaw`
      INSERT INTO user_event_cursors (user_id, last_seen_outbox_sequence, updated_at)
      VALUES (${userId}::uuid, ${sequence}::bigint, now())
      ON CONFLICT (user_id) DO UPDATE
      SET last_seen_outbox_sequence = EXCLUDED.last_seen_outbox_sequence, updated_at = now()
      WHERE user_event_cursors.last_seen_outbox_sequence < EXCLUDED.last_seen_outbox_sequence
    `;
  }
}
