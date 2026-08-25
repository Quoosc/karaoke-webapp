import { randomUUID } from 'node:crypto';
import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { LockService } from '../../common/database/lock.service';
import { OutboxService } from '../../common/database/outbox.service';
import { DomainException } from '../../common/http/domain.exception';
import { optionalBusinessDateRange, pageResult, requireCursor } from '../../common/http/query.dto';
import { PrismaService } from '../../database/prisma.service';
import {
  InvoiceStatus,
  Prisma,
  QuoteType,
  RoomState,
  SegmentEndedReason,
  SessionCompletionReason,
  SessionStatus,
  ShiftStatus,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import { BillingService } from '../billing/billing.service';
import { InventoryService } from '../inventory/inventory.service';
import { invoiceView } from './invoice.mapper';
import type { ConfirmPaymentDto, ListInvoicesQueryDto } from './invoices.dto';

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly locks: LockService,
    private readonly billing: BillingService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}
  private include() {
    return {
      paidBy: true,
      roomLines: { orderBy: { sequenceNo: 'asc' } },
      itemLines: { orderBy: { createdAt: 'asc' } },
    } as const;
  }
  async list(query: ListInvoicesQueryDto) {
    const search = query.query?.trim();
    const parsedSearch =
      search && /^[0-9]+$/.test(search) && search.length <= 19 ? BigInt(search) : undefined;
    const invoiceNo =
      parsedSearch !== undefined && parsedSearch <= 9_223_372_036_854_775_807n
        ? parsedSearch
        : undefined;
    const filters: Prisma.InvoiceWhereInput[] = [];
    if (search) {
      filters.push({
        OR: [
          { invoiceCode: { contains: search, mode: 'insensitive' } },
          ...(invoiceNo === undefined ? [] : [{ invoiceNo }]),
        ],
      });
    }
    const cursor = requireCursor(
      query.cursor,
      query.cursor ? await this.prisma.invoice.findUnique({ where: { id: query.cursor } }) : null,
    );
    if (cursor) {
      filters.push({
        OR: [{ paidAt: { lt: cursor.paidAt } }, { paidAt: cursor.paidAt, id: { lt: cursor.id } }],
      });
    }
    const values = await this.prisma.invoice.findMany({
      where: {
        ...(query.fromBusinessDate || query.toBusinessDate
          ? {
              businessDate: optionalBusinessDateRange(query.fromBusinessDate, query.toBusinessDate),
            }
          : {}),
        ...(query.paymentMethod ? { paymentMethod: query.paymentMethod } : {}),
        ...(filters.length ? { AND: filters } : {}),
      },
      include: this.include(),
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = pageResult(values, query.limit, (value) => value.id);
    return { ...page, data: page.data.map(invoiceView) };
  }
  async get(id: string) {
    const value = await this.prisma.invoice.findUnique({ where: { id }, include: this.include() });
    if (!value) throw new NotFoundException('Invoice not found');
    return invoiceView(value);
  }

  pay(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    version: number,
    key: string,
    body: ConfirmPaymentDto,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, version, body },
      responseStatus: 201,
      operation: async (tx, requestId) => {
        const discovered = await tx.roomSession.findUnique({ where: { id: sessionId } });
        if (!discovered) throw new NotFoundException('Session not found');
        const discoveredGroup = await tx.roomSession.findMany({
          where: { billingRootSessionId: discovered.billingRootSessionId },
          select: { id: true },
        });
        const discoveredIds = discoveredGroup.map((entry) => entry.id);
        const discoveredSegments = await tx.roomUsageSegment.findMany({
          where: { sessionId: { in: discoveredIds } },
          select: { roomId: true },
        });
        await this.locks.lockOpenShift(tx);
        const openShift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (!openShift || openShift.id !== discovered.shiftId)
          throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        await this.locks.lockUuidRows(
          tx,
          'rooms',
          discoveredSegments.map((entry) => entry.roomId),
        );
        await this.locks.lockUuidRows(tx, 'sessions', discoveredIds);
        const requested = await tx.roomSession.findUnique({ where: { id: sessionId } });
        if (!requested) throw new NotFoundException('Session not found');
        const root = await tx.roomSession.findUniqueOrThrow({
          where: { id: requested.billingRootSessionId },
        });
        if (root.status !== SessionStatus.ACTIVE)
          throw new ConflictException({ code: 'ALREADY_PAID' });
        if (root.version !== version)
          throw new DomainException(
            HttpStatus.PRECONDITION_FAILED,
            'VERSION_MISMATCH',
            'Session version is stale',
          );
        if (!root.checkoutTimeOriginal || !root.checkoutTime)
          throw new ConflictException({ code: 'CHECKOUT_NOT_STARTED' });
        if (!root.selectedPaymentMethod || root.selectedPaymentMethod !== body.paymentMethod)
          throw new ConflictException({ code: 'TOTAL_CHANGED', message: 'Payment method changed' });
        const group = await tx.roomSession.findMany({
          where: { billingRootSessionId: root.id },
          orderBy: { id: 'asc' },
        });
        const ids = group.map((v) => v.id);
        if (ids.length !== discoveredIds.length || ids.some((id) => !discoveredIds.includes(id)))
          throw new ConflictException({ code: 'CONCURRENT_MODIFICATION' });
        const segments = await tx.roomUsageSegment.findMany({
          where: { sessionId: { in: ids } },
          orderBy: [{ sessionId: 'asc' }, { sequenceNo: 'asc' }],
        });
        const quote = await this.billing.calculate(
          tx,
          root.id,
          QuoteType.CHECKOUT,
          root.checkoutTime,
        );
        if (quote.finalTotalVnd !== body.expectedTotalVnd)
          throw new ConflictException({ code: 'TOTAL_CHANGED' });
        const paidAt = new Date(),
          invoiceId = randomUUID();
        const invoiceCode = `INV-${root.businessDate.toISOString().slice(0, 10).replaceAll('-', '')}-${invoiceId.slice(0, 8).toUpperCase()}`;
        await tx.invoice.create({
          data: {
            id: invoiceId,
            invoiceCode,
            billingRootSessionId: root.id,
            shiftId: root.shiftId,
            businessDate: root.businessDate,
            status: InvoiceStatus.PAID,
            paymentMethod: body.paymentMethod,
            roomSubtotalRawVnd: new Prisma.Decimal(quote.roomSubtotalRawVnd),
            itemSubtotalRawVnd: new Prisma.Decimal(quote.itemSubtotalRawVnd),
            surchargeRateBpsSnapshot: quote.surchargeRateBps,
            surchargeRawVnd: new Prisma.Decimal(quote.surchargeRawVnd),
            discountRawVnd: new Prisma.Decimal(quote.discountRawVnd),
            preRoundTotalRawVnd: new Prisma.Decimal(quote.preRoundTotalRawVnd),
            roundingAdjustmentRawVnd: new Prisma.Decimal(quote.roundingAdjustmentRawVnd),
            totalVnd: BigInt(quote.finalTotalVnd),
            paidAt,
            paidByUserId: principal.id,
            requestId,
          },
        });
        await tx.invoiceSessionLink.createMany({
          data: ids.map((id) => ({ invoiceId, sessionId: id })),
        });
        let sequenceNo = 1;
        for (const segment of segments) {
          const endedAt = segment.endedAt ?? root.checkoutTime;
          const minutes = Math.max(
            1,
            Math.ceil((endedAt.getTime() - segment.startedAt.getTime()) / 60_000),
          );
          const amount = new Prisma.Decimal(segment.hourlyRateVndSnapshot.toString())
            .mul(minutes)
            .div(60);
          await tx.invoiceRoomLine.create({
            data: {
              id: randomUUID(),
              invoiceId,
              sourceSessionId: segment.sessionId,
              sourceSegmentId: segment.id,
              sequenceNo: sequenceNo++,
              roomNameSnapshot: segment.roomNameSnapshot,
              roomTypeSnapshot: segment.roomTypeSnapshot,
              startedAt: segment.startedAt,
              endedAt,
              billedMinutes: minutes,
              hourlyRateVndSnapshot: segment.hourlyRateVndSnapshot,
              lineAmountRawVnd: amount,
            },
          });
          if (!segment.endedAt) {
            await tx.roomUsageSegment.update({
              where: { id: segment.id },
              data: { endedAt, endedReason: SegmentEndedReason.PAID },
            });
            await tx.room.update({
              where: { id: segment.roomId },
              data: {
                state: RoomState.CLEANING,
                cleaningStartedAt: paidAt,
                cleaningDueAt: new Date(paidAt.getTime() + 3 * 60_000),
                version: { increment: 1 },
              },
            });
          }
        }
        const items = await tx.sessionItem.findMany({
          where: { sessionId: { in: ids } },
          orderBy: [{ productId: 'asc' }, { sessionId: 'asc' }, { id: 'asc' }],
        });
        for (const item of items) {
          await tx.invoiceItemLine.create({
            data: {
              id: randomUUID(),
              invoiceId,
              sourceSessionId: item.sessionId,
              sourceSessionItemId: item.id,
              productNameSnapshot: item.productNameSnapshot,
              baseUnitNameSnapshot: item.baseUnitNameSnapshot,
              quantityBaseUnits: item.quantityBaseUnits,
              unitPriceVndSnapshot: item.unitPriceVndSnapshot,
              lineAmountRawVnd: new Prisma.Decimal(item.unitPriceVndSnapshot.toString()).mul(
                item.quantityBaseUnits.toString(),
              ),
            },
          });
          await this.inventory.sellSessionStock(tx, {
            sessionId: item.sessionId,
            productId: item.productId,
            quantity: item.quantityBaseUnits,
            invoiceId,
            actorUserId: principal.id,
            requestId,
            stockPolicy: item.stockPolicySnapshot,
          });
        }
        await tx.roomSession.update({
          where: { id: root.id },
          data: {
            status: SessionStatus.COMPLETED,
            completionReason: SessionCompletionReason.PAID,
            completedAt: paidAt,
            version: { increment: 1 },
          },
        });
        await this.audit.append(tx, {
          action: 'PAYMENT_CONFIRMED',
          actorUserId: principal.id,
          entityType: 'Invoice',
          entityId: invoiceId,
          requestId,
          after: { totalVnd: quote.finalTotalVnd, paymentMethod: body.paymentMethod },
        });
        await this.outbox.append(tx, {
          eventId: randomUUID(),
          eventType: 'SESSION_UPDATED',
          aggregateType: 'RoomSession',
          aggregateId: root.id,
          payload: { sessionId: root.id, roomId: null, version: root.version + 1 },
        });
        const invoice = await tx.invoice.findUniqueOrThrow({
          where: { id: invoiceId },
          include: this.include(),
        });
        return invoiceView(invoice);
      },
    });
  }

  print(principal: AuthenticatedPrincipal, invoiceId: string, key: string) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { invoiceId },
      responseStatus: 201,
      operation: async (tx, requestId) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`,
        );
        if (!(await tx.invoice.findUnique({ where: { id: invoiceId } })))
          throw new NotFoundException('Invoice not found');
        const printNumber = (await tx.invoicePrint.count({ where: { invoiceId } })) + 1;
        await tx.invoicePrint.create({
          data: {
            id: randomUUID(),
            invoiceId,
            printNumber,
            printedAt: new Date(),
            printedByUserId: principal.id,
            isCopy: printNumber > 1,
            requestId,
          },
        });
        await this.audit.append(tx, {
          action: 'INVOICE_PRINTED',
          actorUserId: principal.id,
          entityType: 'Invoice',
          entityId: invoiceId,
          requestId,
          metadata: { printNumber },
        });
        return { printNumber, isCopy: printNumber > 1 };
      },
    });
  }
}
