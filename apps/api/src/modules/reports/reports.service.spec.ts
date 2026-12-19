import { ConfigService } from '@nestjs/config';
import { ReportsService } from './reports.service';

it('opens the new reporting month at venue midnight even when UTC is still in the prior month', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-01-31T18:00:00Z'));
  try {
    const db = { invoice: { findMany: jest.fn().mockResolvedValue([]) } };
    const result = await new ReportsService(
      db as never,
      new ConfigService({ VENUE_TIMEZONE: 'Asia/Ho_Chi_Minh' }),
    ).revenue({});
    expect(result).toMatchObject({ fromBusinessDate: '2026-02-01', toBusinessDate: '2026-02-01' });
  } finally {
    jest.useRealTimers();
  }
});
