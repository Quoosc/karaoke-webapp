import { Prisma } from '../../generated/prisma/client';

const MINUTES_PER_HOUR = 60n;
const BASIS_POINTS = 10000n;
const DISPLAY_SCALE = 1000000n;
const ROUNDING_UNIT_VND = 1000n;

/** Format a non-negative rational value for the numeric(20,6) storage boundary. */
export function rawMoney(numerator: bigint, denominator: bigint): Prisma.Decimal {
  const scaled = (numerator * DISPLAY_SCALE + denominator / 2n) / denominator;
  const integer = scaled / DISPLAY_SCALE;
  const fraction = (scaled % DISPLAY_SCALE).toString().padStart(6, '0');
  return new Prisma.Decimal(`${integer}.${fraction}`);
}

export function billedMinutes(start: Date, end: Date) {
  return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 60_000));
}

export function roomLineSnapshot(hourlyRateVnd: bigint, minutes: number) {
  return rawMoney(hourlyRateVnd * BigInt(minutes), MINUTES_PER_HOUR);
}

export function exactBill(roomRateMinutes: bigint, itemsVnd: bigint, surchargeRateBps: number) {
  // Keep a common denominator until the final ceiling. Scale-6 snapshots are not calculation inputs.
  const base = roomRateMinutes + itemsVnd * MINUTES_PER_HOUR;
  const denominator = MINUTES_PER_HOUR * BASIS_POINTS;
  const surcharge = base * BigInt(surchargeRateBps);
  const preRound = base * BASIS_POINTS + surcharge;
  const roundingStep = denominator * ROUNDING_UNIT_VND;
  const final = ((preRound + roundingStep - 1n) / roundingStep) * ROUNDING_UNIT_VND;
  return {
    roomSubtotalRawVnd: rawMoney(roomRateMinutes, MINUTES_PER_HOUR),
    itemSubtotalRawVnd: rawMoney(itemsVnd, 1n),
    surchargeRawVnd: rawMoney(surcharge, denominator),
    discountRawVnd: rawMoney(0n, 1n),
    preRoundTotalRawVnd: rawMoney(preRound, denominator),
    roundingAdjustmentRawVnd: rawMoney(final * denominator - preRound, denominator),
    finalTotalVnd: final,
  };
}
