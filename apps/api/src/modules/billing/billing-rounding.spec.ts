import { randomUUID } from 'node:crypto';

import { Prisma, QuoteType } from '../../generated/prisma/client';
import { BillingService } from './billing.service';

describe('BillingService final rounding boundary matrix', () => {
  const rootId = randomUUID();
  const cutoff = new Date('2026-08-20T12:00:00.000Z');
  const service = new BillingService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it.each([
    ['000', 1000n, '1000', '0.000000'],
    ['001', 1001n, '2000', '999.000000'],
    ['999', 1999n, '2000', '1.000000'],
    ['below 1,000', 500n, '1000', '500.000000'],
  ])('rounds a raw total ending in %s exactly once', async (_case, raw, final, adjustment) => {
    const sessionQuote = {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
    };
    const tx = {
      roomSession: {
        findUnique: jest.fn().mockResolvedValue({ id: rootId, surchargeRateBpsSnapshot: 0 }),
        findMany: jest.fn().mockResolvedValue([{ id: rootId }]),
      },
      roomUsageSegment: {
        findMany: jest.fn().mockResolvedValue([
          {
            startedAt: new Date(cutoff.getTime() - 60_000),
            endedAt: cutoff,
            hourlyRateVndSnapshot: raw * 60n,
          },
        ]),
      },
      sessionItem: { findMany: jest.fn().mockResolvedValue([]) },
      sessionQuote,
    };

    const quote = await service.calculate(tx as never, rootId, QuoteType.CHECKOUT, cutoff);

    expect(quote.preRoundTotalRawVnd).toBe(new Prisma.Decimal(raw.toString()).toFixed(6));
    expect(quote.finalTotalVnd).toBe(final);
    expect(quote.roundingAdjustmentRawVnd).toBe(adjustment);
    expect(sessionQuote.create).toHaveBeenCalledTimes(1);
  });
});
