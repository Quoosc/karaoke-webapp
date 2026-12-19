import { createHash, randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { postgresErrorCode } from '../../common/database/database-errors';
import { LockService } from '../../common/database/lock.service';
import { OutboxService } from '../../common/database/outbox.service';
import { DomainException } from '../../common/http/domain.exception';
import { optionalBusinessDateRange, pageResult, requireCursor } from '../../common/http/query.dto';
import { PrismaService } from '../../database/prisma.service';
import {
  PaymentMethod,
  type Prisma,
  RoomState,
  SessionStatus,
  ShiftStatus,
  type Shift,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import type { ListShiftsQueryDto } from './shifts.dto';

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
    private readonly locks: LockService,
  ) {}
  async current() {
    const value = await this.prisma.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
    return { data: value ? shiftView(value) : null };
  }
  async list(query: ListShiftsQueryDto) {
    const cursor = requireCursor(
      query.cursor,
      query.cursor ? await this.prisma.shift.findUnique({ where: { id: query.cursor } }) : null,
    );
    const values = await this.prisma.shift.findMany({
      where: {
        ...(query.fromBusinessDate || query.toBusinessDate
          ? {
              businessDate: optionalBusinessDateRange(query.fromBusinessDate, query.toBusinessDate),
            }
          : {}),
        ...(cursor
          ? {
              OR: [
                { openedAt: { lt: cursor.openedAt } },
                { openedAt: cursor.openedAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = pageResult(values, query.limit, (value) => value.id);
    return { ...page, data: page.data.map(shiftView) };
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
          await this.locks.lockOpenShift(tx);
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
        await this.locks.lockOpenShift(tx);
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
    return this.prisma.$transaction((tx) => this.readPreview(tx), {
      isolationLevel: 'RepeatableRead',
    });
  }

  private async readPreview(tx: Prisma.TransactionClient) {
    const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
    if (!shift) throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
    const activeSessions = await tx.roomSession.findMany({
      where: { shiftId: shift.id, status: SessionStatus.ACTIVE },
      select: {
        id: true,
        checkoutTimeOriginal: true,
        segments: { where: { endedAt: null }, select: { roomId: true }, take: 1 },
      },
      orderBy: { id: 'asc' },
    });
    const blockers: Array<{
      code: 'ACTIVE_SESSION' | 'ROOM_IN_USE' | 'CHECKOUT_AWAITING_PAYMENT';
      roomId: string | null;
      sessionId: string | null;
    }> = activeSessions.map((session) => ({
      code: session.checkoutTimeOriginal ? 'CHECKOUT_AWAITING_PAYMENT' : 'ACTIVE_SESSION',
      roomId: session.segments[0]?.roomId ?? null,
      sessionId: session.id,
    }));
    const representedRoomIds = new Set(
      blockers.flatMap((blocker) => (blocker.roomId ? [blocker.roomId] : [])),
    );
    const inUseRooms = await tx.room.findMany({
      where: { state: RoomState.IN_USE },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    blockers.push(
      ...inUseRooms
        .filter((room) => !representedRoomIds.has(room.id))
        .map((room) => ({
          code: 'ROOM_IN_USE' as const,
          roomId: room.id,
          sessionId: null,
        })),
    );
    const totals = await this.totals(tx, shift.id);
    return {
      shiftId: shift.id,
      openingCashVnd: shift.openingCashVnd.toString(),
      previewToken: this.previewToken(shift, totals, blockers.length > 0),
      ...totals,
      theoreticalCashVnd: (shift.openingCashVnd + BigInt(totals.cashRevenueVnd)).toString(),
      blockers,
    };
  }

  close(
    principal: AuthenticatedPrincipal,
    key: string,
    actualCashVnd: string,
    previewToken?: string,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { actualCashVnd, ...(previewToken === undefined ? {} : { previewToken }) },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        await this.locks.lockOpenShift(tx);
        const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (!shift) throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        if (
          (await tx.roomSession.findFirst({
            where: { shiftId: shift.id, status: SessionStatus.ACTIVE },
            select: { id: true },
          })) ||
          (await tx.room.findFirst({ where: { state: RoomState.IN_USE }, select: { id: true } }))
        )
          throw new ConflictException({ code: 'ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE' });
        const totals = await this.totals(tx, shift.id);
        if (previewToken !== undefined && previewToken !== this.previewToken(shift, totals, false))
          this.stale();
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

  private previewToken(
    shift: Shift,
    totals: Awaited<ReturnType<ShiftsService['totals']>>,
    blocked: boolean,
  ) {
    return createHash('sha256')
      .update(
        JSON.stringify([
          shift.id,
          shift.version,
          shift.openingCashVnd.toString(),
          totals.cashInvoiceCount,
          totals.cashRevenueVnd,
          totals.transferInvoiceCount,
          totals.transferRevenueVnd,
          blocked,
        ]),
      )
      .digest('hex');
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
