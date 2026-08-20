import {
  type Invoice,
  type InvoiceItemLine,
  type InvoiceRoomLine,
  type User,
} from '../../generated/prisma/client';
type InvoiceFull = Invoice & {
  paidBy: User;
  roomLines: InvoiceRoomLine[];
  itemLines: InvoiceItemLine[];
};
export function invoiceView(v: InvoiceFull) {
  return {
    id: v.id,
    invoiceNo: v.invoiceNo.toString(),
    invoiceCode: v.invoiceCode,
    status: v.status,
    billingRootSessionId: v.billingRootSessionId,
    shiftId: v.shiftId,
    businessDate: v.businessDate.toISOString().slice(0, 10),
    paymentMethod: v.paymentMethod,
    roomSubtotalRawVnd: v.roomSubtotalRawVnd.toFixed(6),
    itemSubtotalRawVnd: v.itemSubtotalRawVnd.toFixed(6),
    surchargeRateBps: v.surchargeRateBpsSnapshot,
    surchargeRawVnd: v.surchargeRawVnd.toFixed(6),
    discountRawVnd: v.discountRawVnd.toFixed(6),
    preRoundTotalRawVnd: v.preRoundTotalRawVnd.toFixed(6),
    roundingAdjustmentRawVnd: v.roundingAdjustmentRawVnd.toFixed(6),
    totalVnd: v.totalVnd.toString(),
    paidAt: v.paidAt,
    paidBy: {
      id: v.paidBy.id,
      username: v.paidBy.username,
      displayName: v.paidBy.displayName,
      role: v.paidBy.role,
    },
    roomLines: v.roomLines.map((l) => ({
      roomName: l.roomNameSnapshot,
      roomType: l.roomTypeSnapshot,
      startedAt: l.startedAt,
      endedAt: l.endedAt,
      billedMinutes: l.billedMinutes,
      hourlyRateVnd: l.hourlyRateVndSnapshot.toString(),
      amountRawVnd: l.lineAmountRawVnd.toFixed(6),
    })),
    itemLines: v.itemLines.map((l) => ({
      productName: l.productNameSnapshot,
      baseUnitName: l.baseUnitNameSnapshot,
      quantityBaseUnits: l.quantityBaseUnits.toString(),
      unitPriceVnd: l.unitPriceVndSnapshot.toString(),
      amountRawVnd: l.lineAmountRawVnd.toFixed(6),
    })),
  };
}
