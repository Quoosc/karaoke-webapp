import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { InventoryMovementType, PaymentMethod, Prisma } from '../../generated/prisma/client';
import { optionalBusinessDateRange, utcBusinessDate } from '../../common/http/query.dto';
import type { ReportsInventoryQueryDto, ReportsRevenueQueryDto } from './reports.dto';
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private range(query: ReportsInventoryQueryDto) {
    const bounds = optionalBusinessDateRange(query.fromBusinessDate, query.toBusinessDate);
    const zone = this.config.get<string>('VENUE_TIMEZONE', 'Asia/Ho_Chi_Minh');
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const end = bounds.lte ?? utcBusinessDate(today);
    const start = bounds.gte ?? new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
    return { start, end, zone };
  }
  async revenue(query: ReportsRevenueQueryDto) {
    const { start, end } = this.range(query);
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
    const { start, end, zone } = this.range(query);
    const fromBusinessDate = start.toISOString().slice(0, 10);
    const toBusinessDate = end.toISOString().slice(0, 10);
    const [localDay] = await this.prisma.$queryRaw<Array<{ since: Date; until: Date }>>`
      SELECT ${fromBusinessDate}::date::timestamp AT TIME ZONE ${zone} AS since,
             (${toBusinessDate}::date + 1)::timestamp AT TIME ZONE ${zone} AS until
    `;
    if (!localDay) throw new Error('Missing venue day boundaries');
    const businessDate = { gte: start, lte: end };
    const [products, movements, global, session, sales] = await Promise.all([
      this.prisma.product.findMany({ include: { baseUnit: true }, orderBy: { name: 'asc' } }),
      this.prisma.inventoryMovement.findMany({
        where: {
          OR: [
            { invoice: { businessDate } },
            { fromSession: { businessDate } },
            { toSession: { businessDate } },
            {
              invoiceId: null,
              fromSessionId: null,
              toSessionId: null,
              occurredAt: { gte: localDay.since, lt: localDay.until },
            },
          ],
        },
      }),
      this.prisma.stockBalance.findMany(),
      this.prisma.sessionStockBalance.groupBy({
        by: ['productId'],
        _sum: { quantityBaseUnits: true },
      }),
      this.prisma.$queryRaw<Array<{ productId: string; quantity: string }>>`
        SELECT item.product_id AS "productId", SUM(line.quantity_base_units)::text AS quantity
        FROM invoice_item_lines AS line
        JOIN invoices AS invoice ON invoice.id = line.invoice_id
        JOIN session_items AS item ON item.id = line.source_session_item_id
        WHERE invoice.business_date BETWEEN ${fromBusinessDate}::date AND ${toBusinessDate}::date
        GROUP BY item.product_id
      `,
    ]);
    const soldByProduct = new Map(sales.map((sale) => [sale.productId, sale.quantity]));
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
        soldBaseUnits: soldByProduct.get(p.id) ?? '0',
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
      fromBusinessDate,
      toBusinessDate,
      topSellingProducts: rows
        .filter((row) => row.soldBaseUnits !== '0')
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
