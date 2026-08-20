import { Prisma, type PrismaClient } from '../../generated/prisma/client';

type ReadClient = Prisma.TransactionClient | PrismaClient;
export const sessionSummary = (s: {
  id: string;
  sessionNo: bigint;
  billingRootSessionId: string;
  status: string;
  checkInAt: Date;
  expectedEndAt: Date | null;
  checkoutTimeOriginal: Date | null;
  checkoutTime: Date | null;
  version: number;
}) => ({
  id: s.id,
  sessionNo: s.sessionNo.toString(),
  billingRootSessionId: s.billingRootSessionId,
  status: s.status,
  checkInAt: s.checkInAt,
  expectedEndAt: s.expectedEndAt,
  checkoutTimeOriginal: s.checkoutTimeOriginal,
  checkoutTime: s.checkoutTime,
  version: s.version,
});
export const quoteView = (
  q: {
    quoteType: string;
    cutoffAt: Date;
    roomSubtotalRawVnd: Prisma.Decimal;
    itemSubtotalRawVnd: Prisma.Decimal;
    surchargeRawVnd: Prisma.Decimal;
    discountRawVnd: Prisma.Decimal;
    preRoundTotalRawVnd: Prisma.Decimal;
    roundingAdjustmentRawVnd: Prisma.Decimal;
    finalTotalVnd: bigint;
    calculatedAt: Date;
  },
  surchargeRateBps: number,
) => ({
  type: q.quoteType,
  cutoffAt: q.cutoffAt,
  roomSubtotalRawVnd: q.roomSubtotalRawVnd.toFixed(6),
  itemSubtotalRawVnd: q.itemSubtotalRawVnd.toFixed(6),
  surchargeRateBps,
  surchargeRawVnd: q.surchargeRawVnd.toFixed(6),
  discountRawVnd: q.discountRawVnd.toFixed(6),
  preRoundTotalRawVnd: q.preRoundTotalRawVnd.toFixed(6),
  roundingAdjustmentRawVnd: q.roundingAdjustmentRawVnd.toFixed(6),
  finalTotalVnd: q.finalTotalVnd.toString(),
  calculatedAt: q.calculatedAt,
});

export async function loadSessionDetail(client: ReadClient, requestedId: string) {
  const requested = await client.roomSession.findUnique({ where: { id: requestedId } });
  if (!requested) return null;
  const sessions = await client.roomSession.findMany({
    where: { billingRootSessionId: requested.billingRootSessionId },
    orderBy: { openedAt: 'asc' },
  });
  const ids = sessions.map((value) => value.id);
  const [segments, items, quote] = await Promise.all([
    client.roomUsageSegment.findMany({
      where: { sessionId: { in: ids } },
      orderBy: [{ startedAt: 'asc' }, { sequenceNo: 'asc' }],
    }),
    client.sessionItem.findMany({
      where: { sessionId: { in: ids } },
      orderBy: { createdAt: 'asc' },
    }),
    client.sessionQuote.findFirst({
      where: { billingRootSessionId: requested.billingRootSessionId, isCurrent: true },
      orderBy: { calculatedAt: 'desc' },
    }),
  ]);
  const root = sessions.find((value) => value.id === requested.billingRootSessionId) ?? requested;
  return {
    root: sessionSummary(root),
    sessions: sessions.map(sessionSummary),
    segments: segments.map((v) => ({
      id: v.id,
      sessionId: v.sessionId,
      sequenceNo: v.sequenceNo,
      roomId: v.roomId,
      roomName: v.roomNameSnapshot,
      roomType: v.roomTypeSnapshot,
      hourlyRateVnd: v.hourlyRateVndSnapshot.toString(),
      startedAt: v.startedAt,
      endedAt: v.endedAt,
    })),
    items: items.map((v) => ({
      id: v.id,
      sourceSessionId: v.sessionId,
      productId: v.productId,
      productName: v.productNameSnapshot,
      baseUnitName: v.baseUnitNameSnapshot,
      unitPriceVnd: v.unitPriceVndSnapshot.toString(),
      stockPolicy: v.stockPolicySnapshot,
      quantityBaseUnits: v.quantityBaseUnits.toString(),
      default: v.isDefault,
      version: v.version,
    })),
    quote: quote ? quoteView(quote, root.surchargeRateBpsSnapshot) : null,
  };
}
