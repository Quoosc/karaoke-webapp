import { Global, Module } from '@nestjs/common';

import { IdempotencyService } from './database/idempotency.service';
import { LockService } from './database/lock.service';
import { OutboxService } from './database/outbox.service';
import { TransactionService } from './database/transaction.service';
import { CommandService } from './database/command.service';
import { AuditService } from './database/audit.service';

@Global()
@Module({
  providers: [
    AuditService,
    CommandService,
    IdempotencyService,
    LockService,
    OutboxService,
    TransactionService,
  ],
  exports: [
    AuditService,
    CommandService,
    IdempotencyService,
    LockService,
    OutboxService,
    TransactionService,
  ],
})
export class CommonModule {}
