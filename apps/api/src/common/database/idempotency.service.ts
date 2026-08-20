import { createHash, randomUUID } from 'node:crypto';

import { ConflictException, Injectable } from '@nestjs/common';
import { IdempotencyStatus, Prisma } from '../../generated/prisma/client';

import type { TransactionClient } from './transaction.service';
import { serializeExactValues } from '../serialization/exact-values';

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  return `{${Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
    .join(',')}}`;
}

export type IdempotencyClaim =
  | { kind: 'new'; recordId: string }
  | { kind: 'replay'; status: number; body: unknown }
  | { kind: 'in_progress'; recordId: string };

@Injectable()
export class IdempotencyService {
  hashRequest(body: unknown): Uint8Array<ArrayBuffer> {
    return createHash('sha256')
      .update(canonicalJson(body))
      .digest() as unknown as Uint8Array<ArrayBuffer>;
  }

  async claim(
    tx: TransactionClient,
    scope: string,
    key: string,
    requestHash: Uint8Array<ArrayBuffer>,
    now = new Date(),
  ): Promise<IdempotencyClaim> {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope}:${key}`}, 0))`,
    );
    const existing = await tx.idempotencyRecord.findFirst({
      where: { scope, idempotencyKey: key },
    });
    if (!existing) {
      const record = await tx.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          scope,
          idempotencyKey: key,
          requestHash,
          status: IdempotencyStatus.IN_PROGRESS,
          lockedUntil: new Date(now.getTime() + 30_000),
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1_000),
        },
      });
      return { kind: 'new', recordId: record.id };
    }

    if (!Buffer.from(existing.requestHash).equals(requestHash)) {
      throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED' });
    }
    if (existing.status === IdempotencyStatus.COMPLETED) {
      return {
        kind: 'replay',
        status: existing.responseStatus ?? 200,
        body: existing.responseBody,
      };
    }
    return { kind: 'in_progress', recordId: existing.id };
  }

  complete(tx: TransactionClient, recordId: string, responseStatus: number, responseBody: unknown) {
    return tx.idempotencyRecord.update({
      where: { id: recordId },
      data: {
        status: IdempotencyStatus.COMPLETED,
        responseStatus,
        responseBody: serializeExactValues(responseBody) as Prisma.InputJsonValue,
        lockedUntil: new Date(),
      },
    });
  }
}
