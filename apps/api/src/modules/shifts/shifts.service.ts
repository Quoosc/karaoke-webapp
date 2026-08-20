import { randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { postgresErrorCode } from '../../common/database/database-errors';
import { OutboxService } from '../../common/database/outbox.service';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import {
  PaymentMethod,
  Prisma,
  SessionStatus,
  ShiftStatus,
  type Shift,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';

export function shiftView(value: Shift) {
  return {
    id: value.id,
    shiftNo: value.shiftNo.toString(),
    status: value.status,
    businessDate: value.businessDate.toISOString().slice(0, 10),
    openedAt: value.openedAt,
    openedByUserId: value.openedByUserId,
    openingCashVnd: value.openingCashVnd.toString(),
    closedAt: value.closedAt,
    closedByUserId: value.closedByUserId,
    cashInvoiceCount: value.cashInvoiceCount,
    cashRevenueVnd: value.cashRevenueVnd?.toString() ?? null,
    transferInvoiceCount: value.transferInvoiceCount,
    transferRevenueVnd: value.transferRevenueVnd?.toString() ?? null,
    totalRevenueVnd: value.totalRevenueVnd?.toString() ?? null,
    theoreticalCashVnd: value.theoreticalCashVnd?.toString() ?? null,
    actualCashVnd: value.actualCashVnd?.toString() ?? null,
    cashVarianceVnd: value.cashVarianceVnd?.toString() ?? null,
    version: value.version,
  };
}

@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService,
  ) {}
  async current() {
    const value = await this.prisma.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
    return { data: value ? shiftView(value) : null };
  }
  async list() {
    const values = await this.prisma.shift.findMany({
      orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
    });
    return { data: values.map(shiftView), page: { nextCursor: null } };
  }
  async get(id: string) {
    const value = await this.prisma.shift.findUnique({ where: { id } });
    if (!value) throw new NotFoundException('Shift not found');
    return shiftView(value);
  }

  open(principal: AuthenticatedPrincipal, key: string, openingCashVnd: string) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { openingCashVnd },
      responseStatus: 201,
      operation: async (tx, requestId) => {
        try {
          await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(7520250813)`);
          if (await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } }))
            throw new ConflictException({ code: 'SHIFT_ALREADY_OPEN' });
          const now = new Date();
          const businessDate = this.businessDate(now);
          const value = await tx.shift.create({
            data: {
              id: randomUUID(),
              status: ShiftStatus.OPEN,
              businessDate,
              openedAt: now,
              openedByUserId: principal.id,
              openingCashVnd: BigInt(openingCashVnd),
            },
          });
          const result = shiftView(value);
          await this.audit.append(tx, {
            action: 'SHIFT_OPENED',
            actorUserId: principal.id,
            entityType: 'Shift',
            entityId: value.id,
            requestId,
            after: result,
          });
          await this.event(tx, value);
          return result;
        } catch (error) {
          if (postgresErrorCode(error) === '23505')
            throw new ConflictException({ code: 'SHIFT_ALREADY_OPEN' });
          throw error;
        }
      },
    });
  }

  updateOpeningCash(
    principal: AuthenticatedPrincipal,
    key: string,
    version: number,
    openingCashVnd: string,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { version, openingCashVnd },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const value = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (!value) throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        if (value.version !== version) this.stale();
        if (await tx.invoice.findFirst({ where: { shiftId: value.id } }))
          throw new ConflictException({ code: 'OPENING_CASH_LOCKED' });
        const updated = await tx.shift.update({
          where: { id: value.id },
          data: { openingCashVnd: BigInt(openingCashVnd), version: { increment: 1 } },
        });
        const result = shiftView(updated);
        await this.audit.append(tx, {
          action: 'SHIFT_OPENING_CASH_UPDATED',
          actorUserId: principal.id,
          entityType: 'Shift',
          entityId: updated.id,
          requestId,
          before: shiftView(value),
          after: result,
        });
        await this.event(tx, updated);
        return result;
      },
    });
  }

  async preview() {
    const shift = await this.prisma.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
    if (!shift) throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
    const blockers = (await this.prisma.roomSession.count({
      where: { shiftId: shift.id, status: SessionStatus.ACTIVE },
    }))
      ? ['ACTIVE_SESSIONS']
      : [];
    const totals = await this.totals(this.prisma, shift.id);
    return {
      shiftId: shift.id,
      ...totals,
      theoreticalCashVnd: (shift.openingCashVnd + BigInt(totals.cashRevenueVnd)).toString(),
      blockers,
    };
  }

  close(principal: AuthenticatedPrincipal, key: string, actualCashVnd: string) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { actualCashVnd },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(7520250813)`);
        const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (!shift) throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        if (
          await tx.roomSession.findFirst({
            where: { shiftId: shift.id, status: SessionStatus.ACTIVE },
          })
        )
          throw new ConflictException({ code: 'ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE' });
        const totals = await this.totals(tx, shift.id);
        const theoretical = shift.openingCashVnd + BigInt(totals.cashRevenueVnd);
        const actual = BigInt(actualCashVnd);
        const closed = await tx.shift.update({
          where: { id: shift.id },
          data: {
            status: ShiftStatus.CLOSED,
            closedAt: new Date(),
            closedByUserId: principal.id,
            cashInvoiceCount: totals.cashInvoiceCount,
            cashRevenueVnd: BigInt(totals.cashRevenueVnd),
            transferInvoiceCount: totals.transferInvoiceCount,
            transferRevenueVnd: BigInt(totals.transferRevenueVnd),
            totalRevenueVnd: BigInt(totals.totalRevenueVnd),
            theoreticalCashVnd: theoretical,
            actualCashVnd: actual,
            cashVarianceVnd: actual - theoretical,
            version: { increment: 1 },
          },
        });
        const result = shiftView(closed);
        await this.audit.append(tx, {
          action: 'SHIFT_CLOSED',
          actorUserId: principal.id,
          entityType: 'Shift',
          entityId: closed.id,
          requestId,
          before: shiftView(shift),
          after: result,
        });
        await this.event(tx, closed);
        return result;
      },
    });
  }

  private async totals(
    client: Pick<PrismaService, 'invoice'> | Prisma.TransactionClient,
    shiftId: string,
  ) {
    const grouped = await client.invoice.groupBy({
      by: ['paymentMethod'],
      where: { shiftId },
      _count: { _all: true },
      _sum: { totalVnd: true },
    });
    const cash = grouped.find((v) => v.paymentMethod === PaymentMethod.CASH),
      transfer = grouped.find((v) => v.paymentMethod === PaymentMethod.BANK_TRANSFER);
    const cashRevenue = cash?._sum.totalVnd ?? 0n,
      transferRevenue = transfer?._sum.totalVnd ?? 0n;
    return {
      cashInvoiceCount: cash?._count._all ?? 0,
      cashRevenueVnd: cashRevenue.toString(),
      transferInvoiceCount: transfer?._count._all ?? 0,
      transferRevenueVnd: transferRevenue.toString(),
      totalRevenueVnd: (cashRevenue + transferRevenue).toString(),
    };
  }
  private businessDate(now: Date) {
    const text = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.config.get<string>('VENUE_TIMEZONE', 'Asia/Ho_Chi_Minh'),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    return new Date(`${text}T00:00:00.000Z`);
  }
  private event(tx: Prisma.TransactionClient, shift: Shift) {
    return this.outbox.append(tx, {
      eventId: randomUUID(),
      eventType: 'SHIFT_UPDATED',
      aggregateType: 'Shift',
      aggregateId: shift.id,
      payload: { shiftId: shift.id, status: shift.status, version: shift.version },
    });
  }
  private stale(): never {
    throw new DomainException(
      HttpStatus.PRECONDITION_FAILED,
      'VERSION_MISMATCH',
      'Shift version is stale',
    );
  }
}
