import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { LockService } from '../../common/database/lock.service';
import { OutboxService } from '../../common/database/outbox.service';
import type { TransactionClient } from '../../common/database/transaction.service';
import { DomainException } from '../../common/http/domain.exception';
import { pageResult, requireCursor } from '../../common/http/query.dto';
import { PrismaService } from '../../database/prisma.service';
import {
  GlobalStockLocation,
  InventoryLocation,
  InventoryMovementType,
  Prisma,
  StockPolicy,
  type InventoryMovement,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import type {
  InventoryAdjustmentDto,
  InventoryBalancesQueryDto,
  InventoryMovementsQueryDto,
  PurchaseStockDto,
} from './inventory.dto';

export const movementView = (m: InventoryMovement) => ({
  id: m.id,
  movementNo: m.movementNo.toString(),
  movementType: m.movementType,
  productId: m.productId,
  quantityBaseUnits: m.quantityBaseUnits.toString(),
  fromLocation: m.fromLocation,
  toLocation: m.toLocation,
  fromSessionId: m.fromSessionId,
  toSessionId: m.toSessionId,
  invoiceId: m.invoiceId,
  requestId: m.requestId,
  actorUserId: m.actorUserId,
  reason: m.reason,
  sourceBalanceBefore: m.sourceBalanceBefore?.toString() ?? null,
  sourceBalanceAfter: m.sourceBalanceAfter?.toString() ?? null,
  destinationBalanceBefore: m.destinationBalanceBefore?.toString() ?? null,
  destinationBalanceAfter: m.destinationBalanceAfter?.toString() ?? null,
  occurredAt: m.occurredAt,
});

@Injectable()
export class InventoryService {
  constructor(
    private readonly locks: LockService,
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async balances(query: InventoryBalancesQueryDto) {
    const [products, global, allocated] = await Promise.all([
      this.prisma.product.findMany({
        ...(query.productId ? { where: { id: query.productId } } : {}),
        include: { baseUnit: true, units: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.stockBalance.findMany(),
      this.prisma.sessionStockBalance.groupBy({
        by: ['productId'],
        _sum: { quantityBaseUnits: true },
      }),
    ]);
    const data = products.map((p) => {
      const main =
          global.find((v) => v.productId === p.id && v.location === GlobalStockLocation.MAIN_STOCK)
            ?.quantityBaseUnits ?? 0n,
        loose =
          global.find((v) => v.productId === p.id && v.location === GlobalStockLocation.LOOSE_STOCK)
            ?.quantityBaseUnits ?? 0n,
        room = allocated.find((v) => v.productId === p.id)?._sum.quantityBaseUnits ?? 0n,
        sealed = p.units.find((u) => u.isSealedPackage && u.isActive);
      return {
        productId: p.id,
        productName: p.name,
        baseUnitName: p.baseUnit.name,
        mainStockBaseUnits: main.toString(),
        roomAllocatedBaseUnits: room.toString(),
        looseStockBaseUnits: loose.toString(),
        sealedPackagesAvailable: sealed ? (main / sealed.factorToBase).toString() : null,
        sealedPackageSize: sealed?.factorToBase.toString() ?? null,
      };
    });
    return {
      data: query.location
        ? data.filter((value) => {
            if (query.location === InventoryLocation.MAIN_STOCK)
              return BigInt(value.mainStockBaseUnits) > 0n;
            if (query.location === InventoryLocation.ROOM_ALLOCATED)
              return BigInt(value.roomAllocatedBaseUnits) > 0n;
            return BigInt(value.looseStockBaseUnits) > 0n;
          })
        : data,
    };
  }
  async movements(query: InventoryMovementsQueryDto) {
    const cursor = requireCursor(
      query.cursor,
      query.cursor
        ? await this.prisma.inventoryMovement.findUnique({ where: { id: query.cursor } })
        : null,
    );
    const rows = await this.prisma.inventoryMovement.findMany({
      where: {
        ...(query.productId ? { productId: query.productId } : {}),
        ...(query.movementType ? { movementType: query.movementType } : {}),
        ...(cursor
          ? {
              OR: [
                { occurredAt: { lt: cursor.occurredAt } },
                { occurredAt: cursor.occurredAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = pageResult(rows, query.limit, (value) => value.id);
    return { ...page, data: page.data.map(movementView) };
  }

  purchase(principal: AuthenticatedPrincipal, key: string, body: PurchaseStockDto) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: body,
      responseStatus: 201,
      operation: async (tx, requestId) => {
        await this.locks.lockUuidRows(tx, 'products', [body.productId]);
        const unit = await tx.productUnit.findUnique({ where: { id: body.productUnitId } });
        if (!unit || unit.productId !== body.productId || !unit.isActive)
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'INVALID_PRODUCT_UNIT',
            'Invalid product unit',
          );
        const movement = await this.globalDelta(tx, {
          productId: body.productId,
          location: GlobalStockLocation.MAIN_STOCK,
          delta: BigInt(body.quantity) * unit.factorToBase,
          movementType: InventoryMovementType.PURCHASE_IN,
          actorUserId: principal.id,
          requestId,
          reason: body.reason,
        });
        await this.auditMovement(tx, principal.id, requestId, movement);
        await this.stockChanged(tx, movement);
        return movementView(movement);
      },
    });
  }
  adjustment(principal: AuthenticatedPrincipal, key: string, body: InventoryAdjustmentDto) {
    const adjustmentTypes: InventoryMovementType[] = [
      InventoryMovementType.INTERNAL_USE,
      InventoryMovementType.DAMAGE,
      InventoryMovementType.LOSS,
      InventoryMovementType.STOCKTAKE_ADJUSTMENT,
    ];
    if (!adjustmentTypes.includes(body.movementType))
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'Invalid adjustment movement type',
      );
    let delta = BigInt(body.quantityBaseUnits);
    if (body.movementType !== InventoryMovementType.STOCKTAKE_ADJUSTMENT) {
      if (delta <= 0n)
        throw new DomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'REQUEST_FAILED',
          'Outbound quantity must be positive',
        );
      delta = -delta;
    }
    if (delta === 0n)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'Adjustment cannot be zero',
      );
    return this.commands.execute({
      userId: principal.id,
      key,
      request: body,
      responseStatus: 201,
      operation: async (tx, requestId) => {
        await this.locks.lockUuidRows(tx, 'products', [body.productId]);
        const movement = await this.globalDelta(tx, {
          productId: body.productId,
          location: body.location,
          delta,
          movementType: body.movementType,
          actorUserId: principal.id,
          requestId,
          reason: body.reason,
        });
        await this.auditMovement(tx, principal.id, requestId, movement);
        await this.stockChanged(tx, movement);
        return movementView(movement);
      },
    });
  }

  async allocate(
    tx: TransactionClient,
    input: {
      sessionId: string;
      productId: string;
      quantity: bigint;
      actorUserId: string;
      requestId: string;
      stockPolicy: StockPolicy;
    },
  ) {
    if (input.stockPolicy === StockPolicy.NOT_TRACKED) return;
    if (input.stockPolicy === StockPolicy.BEER_SEALED_CASE)
      await this.requireWholeCases(tx, input.productId, input.quantity);
    const global = await this.lockGlobal(tx, input.productId, GlobalStockLocation.MAIN_STOCK);
    if (global < input.quantity)
      throw new DomainException(
        HttpStatus.CONFLICT,
        'INSUFFICIENT_STOCK',
        'Insufficient main stock',
      );
    const session = await tx.sessionStockBalance.upsert({
      where: { sessionId_productId: { sessionId: input.sessionId, productId: input.productId } },
      create: {
        sessionId: input.sessionId,
        productId: input.productId,
        quantityBaseUnits: input.quantity,
      },
      update: { quantityBaseUnits: { increment: input.quantity }, version: { increment: 1 } },
    });
    await tx.stockBalance.update({
      where: {
        productId_location: {
          productId: input.productId,
          location: GlobalStockLocation.MAIN_STOCK,
        },
      },
      data: { quantityBaseUnits: { decrement: input.quantity }, version: { increment: 1 } },
    });
    await this.createMovement(tx, {
      movementType: InventoryMovementType.ALLOCATE_TO_ROOM,
      productId: input.productId,
      quantity: input.quantity,
      fromLocation: InventoryLocation.MAIN_STOCK,
      toLocation: InventoryLocation.ROOM_ALLOCATED,
      toSessionId: input.sessionId,
      requestId: input.requestId,
      actorUserId: input.actorUserId,
      sourceBefore: global,
      sourceAfter: global - input.quantity,
      destinationBefore: session.quantityBaseUnits - input.quantity,
      destinationAfter: session.quantityBaseUnits,
    });
  }

  async returnFromSession(
    tx: TransactionClient,
    input: {
      sessionId: string;
      productId: string;
      quantity: bigint;
      destination: 'RETURN_TO_MAIN' | 'RETURN_TO_LOOSE';
      actorUserId: string;
      requestId: string;
    },
  ) {
    const session = await tx.sessionStockBalance.findUnique({
      where: { sessionId_productId: { sessionId: input.sessionId, productId: input.productId } },
    });
    if (!session || session.quantityBaseUnits < input.quantity)
      throw new DomainException(
        HttpStatus.CONFLICT,
        'STOCK_BALANCE_WOULD_BE_NEGATIVE',
        'Session stock would be negative',
      );
    const location =
      input.destination === 'RETURN_TO_MAIN'
        ? GlobalStockLocation.MAIN_STOCK
        : GlobalStockLocation.LOOSE_STOCK;
    const global = await this.lockGlobal(tx, input.productId, location);
    await tx.sessionStockBalance.update({
      where: { sessionId_productId: { sessionId: input.sessionId, productId: input.productId } },
      data: { quantityBaseUnits: { decrement: input.quantity }, version: { increment: 1 } },
    });
    await tx.stockBalance.update({
      where: { productId_location: { productId: input.productId, location } },
      data: { quantityBaseUnits: { increment: input.quantity }, version: { increment: 1 } },
    });
    await this.createMovement(tx, {
      movementType:
        input.destination === 'RETURN_TO_MAIN'
          ? InventoryMovementType.RETURN_TO_MAIN
          : InventoryMovementType.RETURN_TO_LOOSE,
      productId: input.productId,
      quantity: input.quantity,
      fromLocation: InventoryLocation.ROOM_ALLOCATED,
      toLocation:
        location === GlobalStockLocation.MAIN_STOCK
          ? InventoryLocation.MAIN_STOCK
          : InventoryLocation.LOOSE_STOCK,
      fromSessionId: input.sessionId,
      requestId: input.requestId,
      actorUserId: input.actorUserId,
      sourceBefore: session.quantityBaseUnits,
      sourceAfter: session.quantityBaseUnits - input.quantity,
      destinationBefore: global,
      destinationAfter: global + input.quantity,
    });
  }

  async sellSessionStock(
    tx: TransactionClient,
    input: {
      sessionId: string;
      productId: string;
      quantity: bigint;
      invoiceId: string;
      actorUserId: string;
      requestId: string;
      stockPolicy: StockPolicy;
    },
  ) {
    if (input.stockPolicy === StockPolicy.NOT_TRACKED) return;
    const session = await tx.sessionStockBalance.findUnique({
      where: { sessionId_productId: { sessionId: input.sessionId, productId: input.productId } },
    });
    if (!session || session.quantityBaseUnits < input.quantity)
      throw new DomainException(
        HttpStatus.CONFLICT,
        'INSUFFICIENT_STOCK',
        'Allocated stock is insufficient',
      );
    await tx.sessionStockBalance.update({
      where: { sessionId_productId: { sessionId: input.sessionId, productId: input.productId } },
      data: { quantityBaseUnits: { decrement: input.quantity }, version: { increment: 1 } },
    });
    await this.createMovement(tx, {
      movementType: InventoryMovementType.SALE,
      productId: input.productId,
      quantity: input.quantity,
      fromLocation: InventoryLocation.ROOM_ALLOCATED,
      fromSessionId: input.sessionId,
      invoiceId: input.invoiceId,
      requestId: input.requestId,
      actorUserId: input.actorUserId,
      sourceBefore: session.quantityBaseUnits,
      sourceAfter: session.quantityBaseUnits - input.quantity,
    });
  }

  private async globalDelta(
    tx: TransactionClient,
    input: {
      productId: string;
      location: GlobalStockLocation;
      delta: bigint;
      movementType: InventoryMovementType;
      actorUserId: string;
      requestId: string;
      reason: string;
    },
  ) {
    const product = await tx.product.findUnique({
      where: { id: input.productId },
      select: { stockPolicy: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    if (
      input.location === GlobalStockLocation.LOOSE_STOCK &&
      product.stockPolicy !== StockPolicy.BEER_SEALED_CASE &&
      input.delta > 0n
    )
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'Only beer can be added to loose stock',
      );
    const before = await this.lockGlobal(tx, input.productId, input.location);
    const after = before + input.delta;
    if (after < 0n)
      throw new DomainException(
        HttpStatus.CONFLICT,
        'STOCK_BALANCE_WOULD_BE_NEGATIVE',
        'Stock balance would be negative',
      );
    if (
      product.stockPolicy === StockPolicy.BEER_SEALED_CASE &&
      input.location === GlobalStockLocation.MAIN_STOCK
    )
      await this.requireWholeCases(tx, input.productId, after);
    await tx.stockBalance.update({
      where: { productId_location: { productId: input.productId, location: input.location } },
      data: { quantityBaseUnits: after, version: { increment: 1 } },
    });
    const isPurchase = input.movementType === InventoryMovementType.PURCHASE_IN;
    const movement = await this.createMovement(tx, {
      movementType: input.movementType,
      productId: input.productId,
      quantity: input.delta < 0n ? -input.delta : input.delta,
      ...(isPurchase
        ? {
            toLocation: InventoryLocation.MAIN_STOCK,
            destinationBefore: before,
            destinationAfter: after,
          }
        : {
            fromLocation:
              input.location === GlobalStockLocation.MAIN_STOCK
                ? InventoryLocation.MAIN_STOCK
                : InventoryLocation.LOOSE_STOCK,
            sourceBefore: before,
            sourceAfter: after,
          }),
      requestId: input.requestId,
      actorUserId: input.actorUserId,
      reason: input.reason,
    });
    return movement;
  }
  private async requireWholeCases(tx: TransactionClient, productId: string, quantity: bigint) {
    const packages = await tx.productUnit.findMany({
      where: { productId, isActive: true, isSealedPackage: true },
      select: { factorToBase: true },
      take: 2,
    });
    const [sealed] = packages;
    if (packages.length !== 1 || !sealed || quantity % sealed.factorToBase !== 0n)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_PRODUCT_UNIT',
        'Main stock requires whole sealed cases',
      );
  }
  private stockChanged(tx: TransactionClient, movement: InventoryMovement) {
    return this.outbox.append(tx, {
      eventId: randomUUID(),
      eventType: 'INVENTORY_UPDATED',
      aggregateType: 'Product',
      aggregateId: movement.productId,
      payload: { productId: movement.productId, movementId: movement.id },
    });
  }
  private async lockGlobal(
    tx: TransactionClient,
    productId: string,
    location: GlobalStockLocation,
  ) {
    await tx.stockBalance.upsert({
      where: { productId_location: { productId, location } },
      create: { productId, location, quantityBaseUnits: 0 },
      update: {},
    });
    const rows = await tx.$queryRaw<Array<{ quantity_base_units: bigint }>>(
      Prisma.sql`SELECT quantity_base_units FROM stock_balances WHERE product_id = ${productId}::uuid AND location = ${location}::global_stock_location_enum FOR UPDATE`,
    );
    return rows[0]?.quantity_base_units ?? 0n;
  }
  private createMovement(
    tx: TransactionClient,
    i: {
      movementType: InventoryMovementType;
      productId: string;
      quantity: bigint;
      fromLocation?: InventoryLocation;
      toLocation?: InventoryLocation;
      fromSessionId?: string;
      toSessionId?: string;
      invoiceId?: string;
      requestId: string;
      actorUserId: string;
      reason?: string;
      sourceBefore?: bigint;
      sourceAfter?: bigint;
      destinationBefore?: bigint;
      destinationAfter?: bigint;
    },
  ) {
    return tx.inventoryMovement.create({
      data: {
        id: randomUUID(),
        movementType: i.movementType,
        productId: i.productId,
        quantityBaseUnits: i.quantity,
        ...(i.fromLocation ? { fromLocation: i.fromLocation } : {}),
        ...(i.toLocation ? { toLocation: i.toLocation } : {}),
        ...(i.fromSessionId ? { fromSessionId: i.fromSessionId } : {}),
        ...(i.toSessionId ? { toSessionId: i.toSessionId } : {}),
        ...(i.invoiceId ? { invoiceId: i.invoiceId } : {}),
        requestId: i.requestId,
        ...(i.reason ? { reason: i.reason } : {}),
        ...(i.sourceBefore !== undefined ? { sourceBalanceBefore: i.sourceBefore } : {}),
        ...(i.sourceAfter !== undefined ? { sourceBalanceAfter: i.sourceAfter } : {}),
        ...(i.destinationBefore !== undefined
          ? { destinationBalanceBefore: i.destinationBefore }
          : {}),
        ...(i.destinationAfter !== undefined
          ? { destinationBalanceAfter: i.destinationAfter }
          : {}),
        actorUserId: i.actorUserId,
        occurredAt: new Date(),
      },
    });
  }
  private auditMovement(
    tx: TransactionClient,
    actorUserId: string,
    requestId: string,
    movement: InventoryMovement,
  ) {
    return this.audit.append(tx, {
      action: movement.movementType,
      actorUserId,
      entityType: 'InventoryMovement',
      entityId: movement.id,
      requestId,
      after: movementView(movement),
    });
  }
}
