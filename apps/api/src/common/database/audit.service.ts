import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ActorType, Prisma } from '../../generated/prisma/client';

import type { TransactionClient } from './transaction.service';

@Injectable()
export class AuditService {
  append(
    tx: TransactionClient,
    input: {
      action: string;
      actorUserId?: string;
      actorType?: ActorType;
      entityType: string;
      entityId?: string;
      requestId?: string;
      before?: unknown;
      after?: unknown;
      metadata?: Prisma.InputJsonObject;
      occurredAt?: Date;
    },
  ) {
    return tx.auditLog.create({
      data: {
        id: randomUUID(),
        action: input.action,
        actorType: input.actorType ?? (input.actorUserId ? ActorType.USER : ActorType.SYSTEM),
        ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
        entityType: input.entityType,
        ...(input.entityId ? { entityId: input.entityId } : {}),
        ...(input.requestId ? { requestId: input.requestId } : {}),
        ...(input.before !== undefined
          ? { beforeData: input.before as Prisma.InputJsonValue }
          : {}),
        ...(input.after !== undefined ? { afterData: input.after as Prisma.InputJsonValue } : {}),
        metadata: input.metadata ?? {},
        occurredAt: input.occurredAt ?? new Date(),
      },
    });
  }
}
