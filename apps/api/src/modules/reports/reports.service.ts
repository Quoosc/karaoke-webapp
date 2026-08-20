import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { InventoryMovementType, PaymentMethod, Prisma } from '../../generated/prisma/client';
import { optionalBusinessDateRange, utcBusinessDate } from '../../common/http/query.dto';
import type { ReportsInventoryQueryDto, ReportsRevenueQueryDto } from './reports.dto';
const date = (value: string | undefined, fallback: Date) =>
  value ? utcBusinessDate(value) : fallback;
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}
  async revenue(query: ReportsRevenueQueryDto) {
    optionalBusinessDateRange(query.fromBusinessDate, query.toBusinessDate);
    const now = new Date(),
      start = date(
        query.fromBusinessDate,
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      ),
      end = date(query.toBusinessDate, now);
    const invoices = await this.prisma.invoice.findMany({
      where: {
        businessDate: { gte: start, lte: end },
        ...(query.paymentMethod ? { paymentMethod: query.paymentMethod } : {}),
      },
      orderBy: [{ businessDate: 'asc' }, { paidAt: 'asc' }, { id: 'asc' }],
    });
    let total = 0n,
      cash = 0n,
      transfer = 0n,
      room = new Prisma.Decimal(0),
      item = new Prisma.Decimal(0),
      surcharge = new Prisma.Decimal(0);
    const by = new Map<string, { invoiceCount: number; totalRevenueVnd: bigint }>();
    for (const i of invoices) {
      total += i.totalVnd;
      if (i.paymentMethod === PaymentMethod.CASH) cash += i.totalVnd;
      else transfer += i.totalVnd;
      room = room.plus(i.roomSubtotalRawVnd);
      item = item.plus(i.itemSubtotalRawVnd);
      surcharge = surcharge.plus(i.surchargeRawVnd);
      const k = i.businessDate.toISOString().slice(0, 10);
      const current = by.get(k);
      by.set(k, {
        invoiceCount: (current?.invoiceCount ?? 0) + 1,
        totalRevenueVnd: (current?.totalRevenueVnd ?? 0n) + i.totalVnd,
      });
    }
    return {
      fromBusinessDate: start.toISOString().slice(0, 10),
      toBusinessDate: end.toISOString().slice(0, 10),
      totalRevenueVnd: total.toString(),
      roomRevenueRawVnd: room.toFixed(6),
      itemRevenueRawVnd: item.toFixed(6),
      surchargeRevenueRawVnd: surcharge.toFixed(6),
      cashRevenueVnd: cash.toString(),
      transferRevenueVnd: transfer.toString(),
      invoiceCount: invoices.length,
      byBusinessDate: [...by].map(([businessDate, summary]) => ({
        businessDate,
        totalRevenueVnd: summary.totalRevenueVnd.toString(),
        invoiceCount: summary.invoiceCount,
      })),
    };
  }
  async inventory(query: ReportsInventoryQueryDto) {
    optionalBusinessDateRange(query.fromBusinessDate, query.toBusinessDate);
    const now = new Date(),
      start = date(
        query.fromBusinessDate,
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      ),
      end = new Date(date(query.toBusinessDate, now).getTime() + 86_400_000 - 1);
    const [products, movements, global, session] = await Promise.all([
      this.prisma.product.findMany({ include: { baseUnit: true }, orderBy: { name: 'asc' } }),
      this.prisma.inventoryMovement.findMany({ where: { occurredAt: { gte: start, lte: end } } }),
      this.prisma.stockBalance.findMany(),
      this.prisma.sessionStockBalance.groupBy({
        by: ['productId'],
        _sum: { quantityBaseUnits: true },
      }),
    ]);
    const rows = products.map((p) => {
      const matching = (type: InventoryMovementType) =>
        movements.filter((m) => m.productId === p.id && m.movementType === type);
      const sum = (type: InventoryMovementType) =>
        matching(type).reduce((a, m) => a + m.quantityBaseUnits, 0n);
      const stocktakeNet = matching(InventoryMovementType.STOCKTAKE_ADJUSTMENT).reduce(
        (total, movement) =>
          total + ((movement.sourceBalanceAfter ?? 0n) - (movement.sourceBalanceBefore ?? 0n)),
        0n,
      );
      return {
        productId: p.id,
        productName: p.name,
        baseUnitName: p.baseUnit.name,
        soldBaseUnits: sum(InventoryMovementType.SALE).toString(),
        returnedToMainBaseUnits: sum(InventoryMovementType.RETURN_TO_MAIN).toString(),
        returnedToLooseBaseUnits: sum(InventoryMovementType.RETURN_TO_LOOSE).toString(),
        internalUseBaseUnits: sum(InventoryMovementType.INTERNAL_USE).toString(),
        damageBaseUnits: sum(InventoryMovementType.DAMAGE).toString(),
        lossBaseUnits: sum(InventoryMovementType.LOSS).toString(),
        stocktakeNetBaseUnits: stocktakeNet.toString(),
        mainStockBaseUnits: (
          global.find((v) => v.productId === p.id && v.location === 'MAIN_STOCK')
            ?.quantityBaseUnits ?? 0n
        ).toString(),
        roomAllocatedBaseUnits: (
          session.find((v) => v.productId === p.id)?._sum.quantityBaseUnits ?? 0n
        ).toString(),
        looseStockBaseUnits: (
          global.find((v) => v.productId === p.id && v.location === 'LOOSE_STOCK')
            ?.quantityBaseUnits ?? 0n
        ).toString(),
      };
    });
    return {
      fromBusinessDate: start.toISOString().slice(0, 10),
      toBusinessDate: end.toISOString().slice(0, 10),
      topSellingProducts: [...rows]
        .sort((a, b) => {
          const soldA = BigInt(a.soldBaseUnits),
            soldB = BigInt(b.soldBaseUnits);
          return soldA === soldB ? a.productId.localeCompare(b.productId) : soldA > soldB ? -1 : 1;
        })
        .slice(0, 10),
      products: rows,
    };
  }
}
