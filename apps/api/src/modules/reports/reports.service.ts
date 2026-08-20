import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { InventoryMovementType, PaymentMethod, Prisma } from '../../generated/prisma/client';
const date = (value: string | undefined, fallback: Date) =>
  value ? new Date(`${value}T00:00:00.000Z`) : fallback;
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}
  async revenue(from?: string, to?: string) {
    const now = new Date(),
      start = date(from, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))),
      end = date(to, now);
    const invoices = await this.prisma.invoice.findMany({
      where: { businessDate: { gte: start, lte: end } },
    });
    let total = 0n,
      cash = 0n,
      transfer = 0n,
      room = new Prisma.Decimal(0),
      item = new Prisma.Decimal(0),
      surcharge = new Prisma.Decimal(0);
    const by = new Map<string, bigint>();
    for (const i of invoices) {
      total += i.totalVnd;
      if (i.paymentMethod === PaymentMethod.CASH) cash += i.totalVnd;
      else transfer += i.totalVnd;
      room = room.plus(i.roomSubtotalRawVnd);
      item = item.plus(i.itemSubtotalRawVnd);
      surcharge = surcharge.plus(i.surchargeRawVnd);
      const k = i.businessDate.toISOString().slice(0, 10);
      by.set(k, (by.get(k) ?? 0n) + i.totalVnd);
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
      byBusinessDate: [...by].map(([businessDate, totalRevenueVnd]) => ({
        businessDate,
        totalRevenueVnd: totalRevenueVnd.toString(),
      })),
    };
  }
  async inventory(from?: string, to?: string) {
    const now = new Date(),
      start = date(from, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))),
      end = new Date(date(to, now).getTime() + 86_400_000 - 1);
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
      const sum = (type: InventoryMovementType) =>
        movements
          .filter((m) => m.productId === p.id && m.movementType === type)
          .reduce((a, m) => a + m.quantityBaseUnits, 0n);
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
        stocktakeNetBaseUnits: sum(InventoryMovementType.STOCKTAKE_ADJUSTMENT).toString(),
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
        .sort((a, b) => (BigInt(a.soldBaseUnits) > BigInt(b.soldBaseUnits) ? -1 : 1))
        .slice(0, 10),
      products: rows,
    };
  }
}
