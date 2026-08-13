import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { withPostgresRetry, type RetryOptions } from './retry';

export type TransactionClient = Prisma.TransactionClient;

@Injectable()
export class TransactionService {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(operation: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(operation, {
      maxWait: 5_000,
      timeout: 15_000,
    });
  }

  runWithRetry<T>(
    operation: (tx: TransactionClient) => Promise<T>,
    options?: RetryOptions,
  ): Promise<T> {
    return withPostgresRetry(() => this.run(operation), options);
  }
}
