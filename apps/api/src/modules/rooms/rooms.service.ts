import { randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { LockService } from '../../common/database/lock.service';
import { isUniqueViolation } from '../../common/database/database-errors';
import { OutboxService } from '../../common/database/outbox.service';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import {
  RoomState,
  type Room,
  type RoomDefaultProduct,
  type ProductUnit,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import { quoteView } from '../sessions/session.mapper';
import type { RoomMaintenanceDto, UpsertRoomDto } from './rooms.dto';

type RoomFull = Room & {
  defaultProducts: Array<RoomDefaultProduct & { displayProductUnit: ProductUnit }>;
};
const roomNameOrder = new Intl.Collator('vi', { numeric: true });
function compareRooms(a: Room, b: Room) {
  return roomNameOrder.compare(a.name, b.name) || a.id.localeCompare(b.id);
}
function roomView(room: RoomFull) {
  return {
    id: room.id,
    name: room.name,
    roomType: room.roomType,
    hourlyRateVnd: room.hourlyRateVnd.toString(),
    state: room.state,
    active: room.isActive,
    note: room.note,
    cleaningStartedAt: room.cleaningStartedAt,
    cleaningDueAt: room.cleaningDueAt,
    version: room.version,
    defaults: room.defaultProducts.map((entry) => ({
      productId: entry.productId,
      productUnitId: entry.displayProductUnitId,
      quantity: (entry.quantityBaseUnits / entry.displayProductUnit.factorToBase).toString(),
    })),
  };
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly locks: LockService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  private include() {
    return {
      defaultProducts: { include: { displayProductUnit: true }, orderBy: { sortOrder: 'asc' } },
    } as const;
  }
  async list() {
    return {
      data: (await this.prisma.room.findMany({ include: this.include() }))
        .sort(compareRooms)
        .map(roomView),
    };
  }
  async get(id: string) {
    const room = await this.prisma.room.findUnique({ where: { id }, include: this.include() });
    if (!room) throw new NotFoundException('Room not found');
    return roomView(room);
  }

  async map(includeInactive = false) {
    const rooms = await this.prisma.room.findMany({
      ...(!includeInactive ? { where: { isActive: true } } : {}),
      include: {
        ...this.include(),
        segments: {
          where: { endedAt: null },
          take: 1,
          include: {
            session: {
              include: {
                billingRoot: {
                  select: {
                    surchargeRateBpsSnapshot: true,
                    quotes: { where: { quoteType: 'ESTIMATE', isCurrent: true }, take: 1 },
                  },
                },
              },
            },
          },
        },
      },
    });
    return {
      serverTime: new Date(),
      rooms: rooms.sort(compareRooms).map((room) => {
        const active = room.segments[0]?.session;
        const estimate = active?.billingRoot.quotes[0];
        return {
          room: roomView(room),
          activeSession: active
            ? {
                id: active.id,
                sessionNo: active.sessionNo.toString(),
                billingRootSessionId: active.billingRootSessionId,
                status: active.status,
                checkInAt: active.checkInAt,
                expectedEndAt: active.expectedEndAt,
                checkoutTimeOriginal: active.checkoutTimeOriginal,
                checkoutTime: active.checkoutTime,
                version: active.version,
              }
            : null,
          currentEstimate:
            active && estimate
              ? quoteView(estimate, active.billingRoot.surchargeRateBpsSnapshot)
              : null,
          alerts: [],
        };
      }),
    };
  }

  upsert(
    principal: AuthenticatedPrincipal,
    key: string,
    body: UpsertRoomDto,
    id?: string,
    version?: number,
  ) {
    if (new Set(body.defaults.map((entry) => entry.productId)).size !== body.defaults.length)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'Default products must be unique',
      );
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { id, version, body },
      responseStatus: id ? 200 : 201,
      operation: async (tx, requestId) => {
        try {
          if (id) await this.locks.lockUuidRows(tx, 'rooms', [id]);
          const before = id ? await tx.room.findUnique({ where: { id } }) : null;
          if (id && !before) throw new NotFoundException('Room not found');
          if (before && before.version !== version) this.stale();
          if (before?.state === RoomState.IN_USE)
            throw new DomainException(HttpStatus.CONFLICT, 'ROOM_UNAVAILABLE', 'Room is in use');
          await this.locks.lockUuidRows(
            tx,
            'products',
            body.defaults.map((entry) => entry.productId),
          );
          const unitRows = await tx.productUnit.findMany({
            where: {
              id: { in: body.defaults.map((entry) => entry.productUnitId) },
              isActive: true,
              canAllocateToRoom: true,
              product: { isActive: true },
            },
          });
          const defaultRows = body.defaults.map((entry, index) => {
            const unit = unitRows.find(
              (value) => value.id === entry.productUnitId && value.productId === entry.productId,
            );
            if (!unit)
              throw new DomainException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                'INVALID_PRODUCT_UNIT',
                'Invalid room default product unit',
              );
            return {
              roomId: id ?? '',
              productId: entry.productId,
              displayProductUnitId: entry.productUnitId,
              quantityBaseUnits: BigInt(entry.quantity) * unit.factorToBase,
              sortOrder: index,
            };
          });
          const roomId = id ?? randomUUID();
          if (id) {
            await tx.room.update({
              where: { id },
              data: {
                name: body.name.trim(),
                roomType: body.roomType,
                hourlyRateVnd: BigInt(body.hourlyRateVnd),
                isActive: body.active,
                note: body.note ?? null,
                version: { increment: 1 },
              },
            });
            await tx.roomDefaultProduct.deleteMany({ where: { roomId } });
          } else
            await tx.room.create({
              data: {
                id: roomId,
                name: body.name.trim(),
                roomType: body.roomType,
                hourlyRateVnd: BigInt(body.hourlyRateVnd),
                isActive: body.active,
                note: body.note ?? null,
              },
            });
          if (defaultRows.length)
            await tx.roomDefaultProduct.createMany({
              data: defaultRows.map((entry) => ({ ...entry, roomId })),
            });
          const value = await tx.room.findUniqueOrThrow({
            where: { id: roomId },
            include: this.include(),
          });
          const result = roomView(value);
          await this.audit.append(tx, {
            action: id ? 'ROOM_UPDATED' : 'ROOM_CREATED',
            actorUserId: principal.id,
            entityType: 'Room',
            entityId: roomId,
            requestId,
            after: result,
          });
          await this.outbox.append(tx, {
            eventId: randomUUID(),
            eventType: 'ROOM_STATE_CHANGED',
            aggregateType: 'Room',
            aggregateId: roomId,
            payload: { roomId, state: value.state, version: value.version },
          });
          return result;
        } catch (error) {
          if (isUniqueViolation(error))
            throw new ConflictException({
              code: 'CONCURRENT_MODIFICATION',
              message: 'Room name already exists',
            });
          throw error;
        }
      },
    });
  }

  maintenance(
    principal: AuthenticatedPrincipal,
    roomId: string,
    version: number,
    key: string,
    body: RoomMaintenanceDto,
  ) {
    return this.stateCommand(
      principal,
      roomId,
      version,
      key,
      body,
      body.enabled ? RoomState.MAINTENANCE : RoomState.AVAILABLE,
      'ROOM_MAINTENANCE_UPDATED',
    );
  }
  completeCleaning(
    principal: AuthenticatedPrincipal,
    roomId: string,
    version: number,
    key: string,
  ) {
    return this.stateCommand(
      principal,
      roomId,
      version,
      key,
      {},
      RoomState.AVAILABLE,
      'ROOM_CLEANING_COMPLETED',
      RoomState.CLEANING,
    );
  }

  private stateCommand(
    principal: AuthenticatedPrincipal,
    roomId: string,
    version: number,
    key: string,
    request: object,
    target: RoomState,
    action: string,
    requiredState?: RoomState,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { roomId, version, ...request },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        await this.locks.lockUuidRows(tx, 'rooms', [roomId]);
        const room = await tx.room.findUnique({ where: { id: roomId } });
        if (!room) throw new NotFoundException('Room not found');
        if (room.version !== version) this.stale();
        if (requiredState && room.state !== requiredState)
          throw new DomainException(
            HttpStatus.CONFLICT,
            'ROOM_NOT_AVAILABLE',
            `Room must be ${requiredState}`,
          );
        if (target === RoomState.MAINTENANCE && room.state !== RoomState.AVAILABLE)
          throw new DomainException(
            HttpStatus.CONFLICT,
            'ROOM_UNAVAILABLE',
            'Only an available room may enter maintenance',
          );
        const updated = await tx.room.update({
          where: { id: roomId },
          data: {
            state: target,
            ...(target === RoomState.AVAILABLE
              ? { cleaningStartedAt: null, cleaningDueAt: null }
              : {}),
            ...('note' in request ? { note: (request as RoomMaintenanceDto).note ?? null } : {}),
            version: { increment: 1 },
          },
          include: this.include(),
        });
        const result = roomView(updated);
        await this.audit.append(tx, {
          action,
          actorUserId: principal.id,
          entityType: 'Room',
          entityId: roomId,
          requestId,
          after: result,
        });
        await this.outbox.append(tx, {
          eventId: randomUUID(),
          eventType: 'ROOM_STATE_CHANGED',
          aggregateType: 'Room',
          aggregateId: roomId,
          payload: { roomId, state: updated.state, version: updated.version },
        });
        return result;
      },
    });
  }
  private stale(): never {
    throw new DomainException(
      HttpStatus.PRECONDITION_FAILED,
      'VERSION_MISMATCH',
      'Room version is stale',
    );
  }
}
