import { randomUUID } from 'node:crypto';
import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { LockService } from '../../common/database/lock.service';
import { OutboxService } from '../../common/database/outbox.service';
import type { TransactionClient } from '../../common/database/transaction.service';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import {
  PaymentMethod,
  Prisma,
  QuoteType,
  SessionStatus,
  ShiftStatus,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import { quoteView, sessionSummary } from '../sessions/session.mapper';
import type { AdjustTimeDto } from './billing.dto';

type QuoteResult = ReturnType<typeof quoteView>;
@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly locks: LockService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}
  estimate(principal: AuthenticatedPrincipal, sessionId: string, key: string) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const root = await this.activeRoot(tx, sessionId);
        const quote = await this.calculate(tx, root.id, QuoteType.ESTIMATE, new Date());
        await this.changed(tx, principal.id, requestId, root.id);
        return quote;
      },
    });
  }
  checkout(principal: AuthenticatedPrincipal, sessionId: string, version: number, key: string) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, version },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const root = await this.activeRoot(tx, sessionId, version);
        if (root.checkoutTimeOriginal) {
          let quote = await tx.sessionQuote.findFirst({
            where: {
              billingRootSessionId: root.id,
              quoteType: QuoteType.CHECKOUT,
              isCurrent: true,
            },
            orderBy: { calculatedAt: 'desc' },
          });
          if (!quote) {
            if (!root.checkoutTime) throw new ConflictException({ code: 'CHECKOUT_NOT_STARTED' });
            await this.calculate(tx, root.id, QuoteType.CHECKOUT, root.checkoutTime);
            quote = await tx.sessionQuote.findFirstOrThrow({
              where: {
                billingRootSessionId: root.id,
                quoteType: QuoteType.CHECKOUT,
                isCurrent: true,
              },
              orderBy: { calculatedAt: 'desc' },
            });
          }
          return {
            session: sessionSummary(root),
            paymentMethod: root.selectedPaymentMethod,
            quote: quoteView(quote, root.surchargeRateBpsSnapshot),
          };
        }
        const now = new Date();
        const updated = await tx.roomSession.update({
          where: { id: root.id },
          data: { checkoutTimeOriginal: now, checkoutTime: now, version: { increment: 1 } },
        });
        const quote = await this.calculate(tx, root.id, QuoteType.CHECKOUT, now);
        await this.changed(tx, principal.id, requestId, root.id);
        return {
          session: sessionSummary(updated),
          paymentMethod: updated.selectedPaymentMethod,
          quote,
        };
      },
    });
  }
  adjust(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    version: number,
    key: string,
    body: AdjustTimeDto,
  ) {
    if (!body.checkInAt && !body.checkoutTime)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'At least one timestamp is required',
      );
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const root = await this.activeRoot(tx, sessionId, version);
        if (!root.checkoutTimeOriginal)
          throw new ConflictException({ code: 'CHECKOUT_NOT_STARTED' });
        const currentCheckout = root.checkoutTime;
        if (!currentCheckout) throw new ConflictException({ code: 'CHECKOUT_NOT_STARTED' });
        const now = new Date(),
          checkIn = body.checkInAt ? new Date(body.checkInAt) : root.checkInAt,
          checkout = body.checkoutTime ? new Date(body.checkoutTime) : currentCheckout;
        if (checkIn > now || checkout > now)
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'CHECKOUT_TIME_IN_FUTURE',
            'Time cannot be in the future',
          );
        if (
          Math.abs(checkIn.getTime() - root.openedAt.getTime()) > 30 * 60_000 ||
          Math.abs(checkout.getTime() - root.checkoutTimeOriginal.getTime()) > 30 * 60_000
        )
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'CHECKOUT_TIME_OUT_OF_RANGE',
            'Adjustment exceeds the 30-minute boundary',
          );
        if (checkout <= checkIn)
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'NEGATIVE_SESSION_DURATION',
            'Checkout must follow check-in',
          );
        const first = await tx.roomUsageSegment.findFirst({
          where: { sessionId: root.id },
          orderBy: { sequenceNo: 'asc' },
        });
        if (body.checkInAt && first)
          await tx.roomUsageSegment.update({
            where: { id: first.id },
            data: { startedAt: checkIn },
          });
        const updated = await tx.roomSession.update({
          where: { id: root.id },
          data: { checkInAt: checkIn, checkoutTime: checkout, version: { increment: 1 } },
        });
        const quote = await this.calculate(tx, root.id, QuoteType.CHECKOUT, checkout);
        await this.changed(tx, principal.id, requestId, root.id);
        return {
          session: sessionSummary(updated),
          paymentMethod: updated.selectedPaymentMethod,
          quote,
        };
      },
    });
  }
  method(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    version: number,
    key: string,
    paymentMethod: PaymentMethod,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, version, paymentMethod },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const root = await this.activeRoot(tx, sessionId, version);
        if (!root.checkoutTimeOriginal)
          throw new ConflictException({ code: 'CHECKOUT_NOT_STARTED' });
        const updated = await tx.roomSession.update({
          where: { id: root.id },
          data: { selectedPaymentMethod: paymentMethod, version: { increment: 1 } },
        });
        let quote = await tx.sessionQuote.findFirst({
          where: { billingRootSessionId: root.id, quoteType: QuoteType.CHECKOUT, isCurrent: true },
          orderBy: { calculatedAt: 'desc' },
        });
        if (!quote) {
          const checkoutTime = root.checkoutTime;
          if (!checkoutTime) throw new ConflictException({ code: 'CHECKOUT_NOT_STARTED' });
          await this.calculate(tx, root.id, QuoteType.CHECKOUT, checkoutTime);
          quote = await tx.sessionQuote.findFirstOrThrow({
            where: {
              billingRootSessionId: root.id,
              quoteType: QuoteType.CHECKOUT,
              isCurrent: true,
            },
          });
        }
        await this.changed(tx, principal.id, requestId, root.id);
        return {
          session: sessionSummary(updated),
          paymentMethod,
          quote: quoteView(quote, root.surchargeRateBpsSnapshot),
        };
      },
    });
  }

  async calculate(
    tx: TransactionClient,
    rootId: string,
    type: QuoteType,
    cutoff: Date,
  ): Promise<QuoteResult> {
    const root = await tx.roomSession.findUnique({ where: { id: rootId } });
    if (!root) throw new NotFoundException('Session not found');
    const group = await tx.roomSession.findMany({ where: { billingRootSessionId: rootId } });
    const ids = group.map((v) => v.id);
    const [segments, items] = await Promise.all([
      tx.roomUsageSegment.findMany({ where: { sessionId: { in: ids } } }),
      tx.sessionItem.findMany({ where: { sessionId: { in: ids } } }),
    ]);
    let room = new Prisma.Decimal(0);
    for (const segment of segments) {
      const end = segment.endedAt ?? cutoff;
      if (end <= segment.startedAt)
        throw new DomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'NEGATIVE_SESSION_DURATION',
          'Segment duration is invalid',
        );
      const minutes = Math.max(
        1,
        Math.ceil((end.getTime() - segment.startedAt.getTime()) / 60_000),
      );
      room = room.plus(
        new Prisma.Decimal(segment.hourlyRateVndSnapshot.toString()).mul(minutes).div(60),
      );
    }
    let item = new Prisma.Decimal(0);
    for (const line of items)
      item = item.plus(
        new Prisma.Decimal(line.unitPriceVndSnapshot.toString()).mul(
          line.quantityBaseUnits.toString(),
        ),
      );
    const base = room.plus(item),
      surcharge = base.mul(root.surchargeRateBpsSnapshot).div(10_000),
      discount = new Prisma.Decimal(0),
      pre = base.plus(surcharge).minus(discount),
      final = BigInt(pre.div(1000).ceil().mul(1000).toFixed(0)),
      rounding = new Prisma.Decimal(final.toString()).minus(pre);
    await tx.sessionQuote.updateMany({
      where: { billingRootSessionId: rootId, quoteType: type, isCurrent: true },
      data: { isCurrent: false },
    });
    const value = await tx.sessionQuote.create({
      data: {
        id: randomUUID(),
        billingRootSessionId: rootId,
        quoteType: type,
        cutoffAt: cutoff,
        roomSubtotalRawVnd: room,
        itemSubtotalRawVnd: item,
        surchargeRawVnd: surcharge,
        discountRawVnd: discount,
        preRoundTotalRawVnd: pre,
        roundingAdjustmentRawVnd: rounding,
        finalTotalVnd: final,
        calculationSnapshot: { groupSessionIds: ids, roundedOnceToVnd: 1000 },
        calculatedAt: new Date(),
      },
    });
    return quoteView(value, root.surchargeRateBpsSnapshot);
  }
  private async activeRoot(tx: TransactionClient, id: string, version?: number) {
    const discovered = await tx.roomSession.findUnique({ where: { id } });
    if (!discovered) throw new NotFoundException('Session not found');
    const rootId = discovered.billingRootSessionId;
    const group = await tx.roomSession.findMany({
      where: { billingRootSessionId: rootId },
      select: { id: true },
    });
    const groupIds = group.map((entry) => entry.id);
    const segments = await tx.roomUsageSegment.findMany({
      where: { sessionId: { in: groupIds }, endedAt: null },
      select: { roomId: true },
    });
    await this.locks.lockOpenShift(tx);
    const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
    if (!shift || shift.id !== discovered.shiftId)
      throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
    await this.locks.lockUuidRows(
      tx,
      'rooms',
      segments.map((entry) => entry.roomId),
    );
    await this.locks.lockUuidRows(tx, 'sessions', groupIds);
    const requested = await tx.roomSession.findUnique({ where: { id } });
    if (!requested) throw new NotFoundException('Session not found');
    const root =
      requested.id === requested.billingRootSessionId
        ? requested
        : await tx.roomSession.findUniqueOrThrow({ where: { id: requested.billingRootSessionId } });
    if (root.status !== SessionStatus.ACTIVE)
      throw new ConflictException({ code: 'SESSION_NOT_ACTIVE' });
    if (version !== undefined && root.version !== version)
      throw new DomainException(
        HttpStatus.PRECONDITION_FAILED,
        'VERSION_MISMATCH',
        'Session version is stale',
      );
    return root;
  }
  private async changed(
    tx: TransactionClient,
    actorUserId: string,
    requestId: string,
    rootId: string,
  ) {
    const root = await tx.roomSession.findUniqueOrThrow({ where: { id: rootId } });
    await this.audit.append(tx, {
      action: 'BILLING_UPDATED',
      actorUserId,
      entityType: 'RoomSession',
      entityId: rootId,
      requestId,
      after: { version: root.version },
    });
    await this.outbox.append(tx, {
      eventId: randomUUID(),
      eventType: 'SESSION_UPDATED',
      aggregateType: 'RoomSession',
      aggregateId: rootId,
      payload: { sessionId: rootId, roomId: null, version: root.version },
    });
  }
}
