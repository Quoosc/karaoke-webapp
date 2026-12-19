import { randomUUID } from 'node:crypto';
import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { LockService } from '../../common/database/lock.service';
import { OutboxService } from '../../common/database/outbox.service';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import {
  Prisma,
  RoomState,
  SegmentEndedReason,
  SessionCompletionReason,
  SessionStatus,
  ShiftStatus,
  StockPolicy,
} from '../../generated/prisma/client';
import { InventoryService } from '../inventory/inventory.service';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import { loadSessionDetail } from './session.mapper';
import type {
  AddSessionItemDto,
  MergeSessionsDto,
  OpenSessionDto,
  SetItemQuantityDto,
  TransferSessionDto,
} from './sessions.dto';

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly locks: LockService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}
  async get(id: string) {
    const value = await loadSessionDetail(this.prisma, id);
    if (!value) throw new NotFoundException('Session not found');
    return value;
  }
  open(principal: AuthenticatedPrincipal, key: string, body: OpenSessionDto) {
    const now = new Date(),
      checkInAt = body.checkInAt ? new Date(body.checkInAt) : now,
      expectedEndAt = body.expectedEndAt ? new Date(body.expectedEndAt) : null;
    if (checkInAt > now)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CHECK_IN_IN_FUTURE',
        'Check-in cannot be in the future',
      );
    if (now.getTime() - checkInAt.getTime() > 30 * 60_000)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CHECK_IN_TOO_EARLY',
        'Check-in may be backdated by at most 30 minutes',
      );
    if (expectedEndAt && expectedEndAt <= checkInAt)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'Expected end must follow check-in',
      );
    return this.commands.execute({
      userId: principal.id,
      key,
      request: body,
      responseStatus: 201,
      operation: async (tx, requestId) => {
        await this.locks.lockOpenShift(tx);
        const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (!shift) throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        await this.locks.lockUuidRows(tx, 'rooms', [body.roomId]);
        const defaults = await tx.roomDefaultProduct.findMany({
          where: { roomId: body.roomId },
          select: { productId: true },
        });
        await this.locks.lockUuidRows(
          tx,
          'products',
          defaults.map((row) => row.productId),
        );
        const room = await tx.room.findUnique({
          where: { id: body.roomId },
          include: {
            defaultProducts: {
              include: { displayProductUnit: true, product: { include: { baseUnit: true } } },
            },
          },
        });
        if (!room || !room.isActive || room.state !== RoomState.AVAILABLE)
          throw new ConflictException({ code: 'ROOM_UNAVAILABLE' });
        const previous = await tx.roomUsageSegment.findFirst({
          where: { roomId: room.id, endedAt: { not: null } },
          orderBy: { endedAt: 'desc' },
        });
        if (previous?.endedAt && checkInAt <= previous.endedAt)
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'CHECK_IN_BEFORE_PREVIOUS_SESSION_END',
            'Check-in overlaps the previous room segment',
          );
        const surcharge = await tx.specialDaySurchargeRule.findFirst({
          where: {
            isActive: true,
            startDate: { lte: shift.businessDate },
            endDate: { gte: shift.businessDate },
          },
          orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        });
        const id = randomUUID();
        await tx.roomSession.create({
          data: {
            id,
            shiftId: shift.id,
            businessDate: shift.businessDate,
            billingRootSessionId: id,
            openedAt: now,
            checkInAt,
            expectedEndAt,
            surchargeRuleId: surcharge?.id ?? null,
            surchargeNameSnapshot: surcharge?.name ?? null,
            surchargeRateBpsSnapshot: surcharge?.rateBps ?? 0,
          },
        });
        await tx.roomUsageSegment.create({
          data: {
            id: randomUUID(),
            sessionId: id,
            sequenceNo: 1,
            roomId: room.id,
            roomNameSnapshot: room.name,
            roomTypeSnapshot: room.roomType,
            hourlyRateVndSnapshot: room.hourlyRateVnd,
            startedAt: checkInAt,
          },
        });
        await tx.room.update({
          where: { id: room.id },
          data: { state: RoomState.IN_USE, version: { increment: 1 } },
        });
        for (const d of [...room.defaultProducts].sort((a, b) =>
          a.productId.localeCompare(b.productId),
        )) {
          if (
            !d.product.isActive ||
            !d.displayProductUnit.isActive ||
            !d.displayProductUnit.canAllocateToRoom
          )
            throw new DomainException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              'INVALID_PRODUCT_UNIT',
              'Room default is unavailable for allocation',
            );
          await this.inventory.allocate(tx, {
            sessionId: id,
            productId: d.productId,
            quantity: d.quantityBaseUnits,
            actorUserId: principal.id,
            requestId,
            stockPolicy: d.product.stockPolicy,
          });
          await tx.sessionItem.create({
            data: {
              id: randomUUID(),
              sessionId: id,
              productId: d.productId,
              productNameSnapshot: d.product.name,
              baseUnitNameSnapshot: d.product.baseUnit.name,
              unitPriceVndSnapshot: d.product.salePricePerBaseUnitVnd,
              stockPolicySnapshot: d.product.stockPolicy,
              quantityBaseUnits: d.quantityBaseUnits,
              isDefault: true,
            },
          });
        }
        await this.audit.append(tx, {
          action: 'SESSION_OPENED',
          actorUserId: principal.id,
          entityType: 'RoomSession',
          entityId: id,
          requestId,
          after: { roomId: room.id, checkInAt },
        });
        await this.outbox.append(tx, {
          eventId: randomUUID(),
          eventType: 'SESSION_UPDATED',
          aggregateType: 'RoomSession',
          aggregateId: id,
          payload: { sessionId: id, roomId: room.id, version: 1 },
        });
        await this.outbox.append(tx, {
          eventId: randomUUID(),
          eventType: 'ROOM_STATE_CHANGED',
          aggregateType: 'Room',
          aggregateId: room.id,
          payload: { roomId: room.id, state: RoomState.IN_USE, version: room.version + 1 },
        });
        return this.loadRequired(tx, id);
      },
    });
  }

  item(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    version: number,
    key: string,
    body: AddSessionItemDto,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const session = await this.lockedActive(tx, sessionId, version);
        await this.locks.lockUuidRows(tx, 'products', [body.productId]);
        const unit = await tx.productUnit.findUnique({
          where: { id: body.productUnitId },
          include: { product: { include: { baseUnit: true } } },
        });
        if (
          !unit ||
          unit.productId !== body.productId ||
          !unit.isActive ||
          !unit.canAllocateToRoom ||
          !unit.product.isActive
        )
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'INVALID_PRODUCT_UNIT',
            'Invalid product unit',
          );
        const quantity = BigInt(body.quantity) * unit.factorToBase;
        await this.inventory.allocate(tx, {
          sessionId: session.id,
          productId: body.productId,
          quantity,
          actorUserId: principal.id,
          requestId,
          stockPolicy: unit.product.stockPolicy,
        });
        const existing = await tx.sessionItem.findFirst({
          where: { sessionId: session.id, productId: body.productId },
        });
        if (existing)
          await tx.sessionItem.update({
            where: { id: existing.id },
            data: { quantityBaseUnits: { increment: quantity }, version: { increment: 1 } },
          });
        else
          await tx.sessionItem.create({
            data: {
              id: randomUUID(),
              sessionId: session.id,
              productId: body.productId,
              productNameSnapshot: unit.product.name,
              baseUnitNameSnapshot: unit.product.baseUnit.name,
              unitPriceVndSnapshot: unit.product.salePricePerBaseUnitVnd,
              stockPolicySnapshot: unit.product.stockPolicy,
              quantityBaseUnits: quantity,
            },
          });
        await this.touch(tx, session.billingRootSessionId);
        await this.changed(tx, principal.id, requestId, session.billingRootSessionId);
        return this.loadRequired(tx, session.billingRootSessionId);
      },
    });
  }

  setQuantity(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    itemId: string,
    version: number,
    key: string,
    body: SetItemQuantityDto,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, itemId, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const session = await this.lockedActive(tx, sessionId, version);
        const item = await tx.sessionItem.findFirst({
          where: { id: itemId, session: { billingRootSessionId: session.id } },
          include: { product: { include: { units: true } } },
        });
        if (!item) throw new NotFoundException('Session item not found');
        await this.locks.lockUuidRows(tx, 'products', [item.productId]);
        const next = BigInt(body.quantityBaseUnits),
          delta = next - item.quantityBaseUnits;
        if (delta > 0n)
          await this.inventory.allocate(tx, {
            sessionId: item.sessionId,
            productId: item.productId,
            quantity: delta,
            actorUserId: principal.id,
            requestId,
            stockPolicy: item.stockPolicySnapshot,
          });
        else if (delta < 0n) {
          const returned = -delta;
          if (item.stockPolicySnapshot === StockPolicy.NON_RETURNABLE)
            throw new DomainException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              'INVALID_RETURN_DISPOSITION',
              'Product is non-returnable',
            );
          if (item.stockPolicySnapshot !== StockPolicy.NOT_TRACKED) {
            if (!body.returnDisposition)
              throw new DomainException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                'INVALID_RETURN_DISPOSITION',
                'Return disposition is required',
              );
            if (
              item.stockPolicySnapshot === StockPolicy.RETURN_UNOPENED_TO_MAIN &&
              body.returnDisposition !== 'RETURN_TO_MAIN'
            )
              throw new DomainException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                'INVALID_RETURN_DISPOSITION',
                'Product must return to main stock',
              );
            if (
              item.stockPolicySnapshot === StockPolicy.BEER_SEALED_CASE &&
              body.returnDisposition === 'RETURN_TO_MAIN'
            ) {
              const sealed = item.product.units.find((u) => u.isSealedPackage && u.isActive);
              if (!sealed || returned % sealed.factorToBase !== 0n)
                throw new DomainException(
                  HttpStatus.UNPROCESSABLE_ENTITY,
                  'INVALID_RETURN_DISPOSITION',
                  'Only sealed packages return to main stock',
                );
            }
            await this.inventory.returnFromSession(tx, {
              sessionId: item.sessionId,
              productId: item.productId,
              quantity: returned,
              destination: body.returnDisposition,
              actorUserId: principal.id,
              requestId,
            });
          }
        }
        if (next === 0n) await tx.sessionItem.delete({ where: { id: item.id } });
        else
          await tx.sessionItem.update({
            where: { id: item.id },
            data: { quantityBaseUnits: next, version: { increment: 1 } },
          });
        await this.touch(tx, session.billingRootSessionId);
        await this.changed(tx, principal.id, requestId, session.billingRootSessionId);
        return this.loadRequired(tx, session.billingRootSessionId);
      },
    });
  }

  transfer(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    version: number,
    key: string,
    body: TransferSessionDto,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { sessionId, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const discovered = await tx.roomSession.findUnique({ where: { id: sessionId } });
        if (!discovered) throw new NotFoundException('Session not found');
        const group = await tx.roomSession.findMany({
          where: { billingRootSessionId: discovered.billingRootSessionId },
          select: { id: true },
        });
        const groupIds = group.map((entry) => entry.id);
        const discoveredSegment = await tx.roomUsageSegment.findFirst({
          where: { sessionId, endedAt: null },
          select: { roomId: true },
        });
        if (!discoveredSegment) throw new ConflictException({ code: 'ROOM_UNAVAILABLE' });
        await this.locks.lockOpenShift(tx);
        const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (!shift || shift.id !== discovered.shiftId)
          throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        await this.locks.lockUuidRows(tx, 'rooms', [discoveredSegment.roomId, body.targetRoomId]);
        await this.locks.lockUuidRows(tx, 'sessions', groupIds);
        const session = await this.active(tx, sessionId, version);
        await this.ensureCheckoutNotStarted(tx, session.billingRootSessionId);
        const segment = await tx.roomUsageSegment.findFirst({
          where: { sessionId: session.id, endedAt: null },
        });
        if (!segment || segment.roomId !== discoveredSegment.roomId)
          throw new ConflictException({ code: 'CONCURRENT_MODIFICATION' });
        const target = await tx.room.findUnique({ where: { id: body.targetRoomId } });
        if (!target || !target.isActive || target.state !== RoomState.AVAILABLE)
          throw new ConflictException({ code: 'ROOM_UNAVAILABLE' });
        const now = new Date();
        await tx.roomUsageSegment.update({
          where: { id: segment.id },
          data: { endedAt: now, endedReason: SegmentEndedReason.TRANSFER },
        });
        const seq = await tx.roomUsageSegment.count({ where: { sessionId: session.id } });
        await tx.roomUsageSegment.create({
          data: {
            id: randomUUID(),
            sessionId: session.id,
            sequenceNo: seq + 1,
            roomId: target.id,
            roomNameSnapshot: target.name,
            roomTypeSnapshot: target.roomType,
            hourlyRateVndSnapshot: target.hourlyRateVnd,
            startedAt: now,
          },
        });
        await tx.room.update({
          where: { id: segment.roomId },
          data: {
            state: RoomState.CLEANING,
            cleaningStartedAt: now,
            cleaningDueAt: new Date(now.getTime() + 3 * 60_000),
            version: { increment: 1 },
          },
        });
        await tx.room.update({
          where: { id: target.id },
          data: { state: RoomState.IN_USE, version: { increment: 1 } },
        });
        await tx.roomSession.update({
          where: { id: session.id },
          data: {
            expectedEndAt: body.expectedEndAt
              ? new Date(body.expectedEndAt)
              : session.expectedEndAt,
            version: { increment: 1 },
          },
        });
        await this.changed(tx, principal.id, requestId, session.billingRootSessionId);
        return this.loadRequired(tx, session.billingRootSessionId);
      },
    });
  }

  merge(
    principal: AuthenticatedPrincipal,
    targetId: string,
    version: number,
    key: string,
    body: MergeSessionsDto,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { targetId, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const [targetDiscovered, sourceDiscovered] = await Promise.all([
          tx.roomSession.findUnique({ where: { id: targetId } }),
          tx.roomSession.findUnique({ where: { id: body.sourceSessionId } }),
        ]);
        if (!targetDiscovered || !sourceDiscovered)
          throw new NotFoundException('Session not found');
        const [targetGroup, sourceGroup] = await Promise.all([
          tx.roomSession.findMany({
            where: { billingRootSessionId: targetDiscovered.billingRootSessionId },
            select: { id: true },
          }),
          tx.roomSession.findMany({
            where: { billingRootSessionId: sourceDiscovered.billingRootSessionId },
            select: { id: true },
          }),
        ]);
        const allSessionIds = [...targetGroup, ...sourceGroup].map((entry) => entry.id);
        const openSegments = await tx.roomUsageSegment.findMany({
          where: { sessionId: { in: allSessionIds }, endedAt: null },
          select: { roomId: true },
        });
        await this.locks.lockOpenShift(tx);
        const shift = await tx.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
        if (
          !shift ||
          shift.id !== targetDiscovered.shiftId ||
          shift.id !== sourceDiscovered.shiftId
        )
          throw new ConflictException({ code: 'SHIFT_NOT_OPEN' });
        await this.locks.lockUuidRows(
          tx,
          'rooms',
          openSegments.map((entry) => entry.roomId),
        );
        await this.locks.lockUuidRows(tx, 'sessions', allSessionIds);
        const target = await this.active(tx, targetId, version);
        const source = await this.active(tx, body.sourceSessionId, body.sourceVersion);
        if (
          target.id === source.id ||
          target.billingRootSessionId !== target.id ||
          source.billingRootSessionId !== source.id
        ) {
          throw new ConflictException({ code: 'INVALID_MERGE_TARGET' });
        }
        if (target.checkoutTimeOriginal || source.checkoutTimeOriginal) {
          throw new ConflictException({ code: 'CHECKOUT_ALREADY_STARTED' });
        }
        if (
          target.surchargeRuleId !== source.surchargeRuleId ||
          target.surchargeRateBpsSnapshot !== source.surchargeRateBpsSnapshot
        ) {
          throw new ConflictException({ code: 'SURCHARGE_SNAPSHOT_MISMATCH' });
        }
        await this.locks.lockUuidRows(tx, 'sessions', [target.id, source.id]);
        const sourceSegment = await tx.roomUsageSegment.findFirst({
          where: { sessionId: source.id, endedAt: null },
        });
        const now = new Date();
        if (sourceSegment) {
          await tx.roomUsageSegment.update({
            where: { id: sourceSegment.id },
            data: { endedAt: now, endedReason: SegmentEndedReason.MERGE },
          });
          await tx.room.update({
            where: { id: sourceSegment.roomId },
            data: {
              state: RoomState.CLEANING,
              cleaningStartedAt: now,
              cleaningDueAt: new Date(now.getTime() + 3 * 60_000),
              version: { increment: 1 },
            },
          });
        }
        await tx.roomSession.updateMany({
          where: { billingRootSessionId: source.id, id: { not: source.id } },
          data: { billingRootSessionId: target.id },
        });
        await tx.roomSession.update({
          where: { id: source.id },
          data: {
            billingRootSessionId: target.id,
            mergedIntoSessionId: target.id,
            status: SessionStatus.COMPLETED,
            completionReason: SessionCompletionReason.MERGED,
            completedAt: now,
            version: { increment: 1 },
          },
        });
        await tx.roomSession.update({
          where: { id: target.id },
          data: {
            expectedEndAt: body.expectedEndAt ? new Date(body.expectedEndAt) : target.expectedEndAt,
            version: { increment: 1 },
          },
        });
        await tx.sessionQuote.updateMany({
          where: {
            billingRootSessionId: { in: [target.id, source.id] },
            isCurrent: true,
          },
          data: { isCurrent: false },
        });
        await this.changed(tx, principal.id, requestId, target.id);
        return this.loadRequired(tx, target.id);
      },
    });
  }

  private async loadRequired(client: Prisma.TransactionClient, id: string) {
    const detail = await loadSessionDetail(client, id);
    if (!detail) throw new NotFoundException('Session not found');
    return detail;
  }

  private async active(tx: Prisma.TransactionClient, id: string, version: number) {
    const session = await tx.roomSession.findUnique({ where: { id } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== SessionStatus.ACTIVE)
      throw new ConflictException({ code: 'SESSION_NOT_ACTIVE' });
    if (session.version !== version)
      throw new DomainException(
        HttpStatus.PRECONDITION_FAILED,
        'VERSION_MISMATCH',
        'Session version is stale',
      );
    return session;
  }

  private async lockedActive(tx: Prisma.TransactionClient, id: string, version: number) {
    const discovered = await tx.roomSession.findUnique({ where: { id } });
    if (!discovered) throw new NotFoundException('Session not found');
    const group = await tx.roomSession.findMany({
      where: { billingRootSessionId: discovered.billingRootSessionId },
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
    return this.active(tx, id, version);
  }

  private async ensureCheckoutNotStarted(tx: Prisma.TransactionClient, rootId: string) {
    const root = await tx.roomSession.findUniqueOrThrow({ where: { id: rootId } });
    if (root.checkoutTimeOriginal)
      throw new ConflictException({ code: 'CHECKOUT_ALREADY_STARTED' });
  }
  private async touch(tx: Prisma.TransactionClient, rootId: string) {
    await tx.sessionQuote.updateMany({
      where: { billingRootSessionId: rootId, isCurrent: true },
      data: { isCurrent: false },
    });
    await tx.roomSession.update({ where: { id: rootId }, data: { version: { increment: 1 } } });
  }
  private async changed(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    requestId: string,
    rootId: string,
  ) {
    const root = await tx.roomSession.findUniqueOrThrow({ where: { id: rootId } });
    await this.audit.append(tx, {
      action: 'SESSION_UPDATED',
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
