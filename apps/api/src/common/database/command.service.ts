import { ConflictException, HttpStatus, Injectable } from '@nestjs/common';

import { DomainException } from '../http/domain.exception';
import { IdempotencyService } from './idempotency.service';
import { TransactionService, type TransactionClient } from './transaction.service';

export type CommandExecution<T> = {
  body: T;
  replayed: boolean;
};

@Injectable()
export class CommandService {
  constructor(
    private readonly transactions: TransactionService,
    private readonly idempotency: IdempotencyService,
  ) {}

  execute<T>(options: {
    userId: string;
    key: string;
    request: unknown;
    responseStatus: number;
    operation: (tx: TransactionClient, requestId: string) => Promise<T>;
  }): Promise<CommandExecution<T>> {
    if (
      !options.key ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        options.key,
      )
    ) {
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'Idempotency-Key must be a UUID',
      );
    }
    return this.transactions.runWithRetry(async (tx) => {
      const claim = await this.idempotency.claim(
        tx,
        options.userId,
        options.key,
        this.idempotency.hashRequest(options.request),
      );
      if (claim.kind === 'replay') {
        return { body: claim.body as T, replayed: true };
      }
      if (claim.kind === 'in_progress') {
        throw new ConflictException({ code: 'REQUEST_IN_PROGRESS' });
      }
      const body = await options.operation(tx, options.key);
      await this.idempotency.complete(tx, claim.recordId, options.responseStatus, body);
      return { body, replayed: false };
    });
  }
}

export function parseIfMatch(value: string | undefined): number {
  const match = value ? /^(?:W\/)?"?([1-9][0-9]*)"?$/.exec(value.trim()) : null;
  if (!match) {
    throw new DomainException(
      HttpStatus.PRECONDITION_FAILED,
      'VERSION_MISMATCH',
      'A valid If-Match version is required',
    );
  }
  return Number(match[1]);
}
