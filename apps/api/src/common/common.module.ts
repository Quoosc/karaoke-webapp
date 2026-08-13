import { Global, Module } from '@nestjs/common';

import { IdempotencyService } from './database/idempotency.service';
import { LockService } from './database/lock.service';
import { OutboxService } from './database/outbox.service';
import { TransactionService } from './database/transaction.service';

@Global()
@Module({
  providers: [IdempotencyService, LockService, OutboxService, TransactionService],
  exports: [IdempotencyService, LockService, OutboxService, TransactionService],
})
export class CommonModule {}
