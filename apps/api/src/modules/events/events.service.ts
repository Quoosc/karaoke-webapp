import { Injectable } from '@nestjs/common';

import { OutboxService } from '../../common/database/outbox.service';

@Injectable()
export class EventsService {
  constructor(private readonly outbox: OutboxService) {}

  replayAfter(sequence: bigint) {
    return this.outbox.findAfter(sequence);
  }
}
