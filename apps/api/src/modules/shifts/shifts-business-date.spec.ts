import { randomUUID } from 'node:crypto';

import { LockService } from '../../common/database/lock.service';
import { Role } from '../../generated/prisma/client';
import { ShiftsService } from './shifts.service';

describe('ShiftsService venue business date', () => {
  function required<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) throw new Error('Expected recorded create call');
    return value;
  }

  afterEach(() => jest.useRealTimers());

  it('derives the business date across UTC midnight in the configured venue timezone', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-08-20T17:30:00.000Z'));
    const principal = { id: randomUUID(), role: Role.CASHIER, sessionId: randomUUID() };
    const shiftId = randomUUID();
    const shift = {
      id: shiftId,
      shiftNo: 1n,
      status: 'OPEN',
      businessDate: new Date('2026-08-21T00:00:00.000Z'),
      openedAt: new Date(),
      openedByUserId: principal.id,
      openingCashVnd: 0n,
      closedAt: null,
      closedByUserId: null,
      cashInvoiceCount: null,
      cashRevenueVnd: null,
      transferInvoiceCount: null,
      transferRevenueVnd: null,
      totalRevenueVnd: null,
      theoreticalCashVnd: null,
      actualCashVnd: null,
      cashVarianceVnd: null,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const tx = {
      $executeRaw: jest.fn(),
      shift: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...shift,
            businessDate: data.businessDate,
            openedAt: data.openedAt,
          }),
        ),
      },
    };
    const commands = {
      execute: jest.fn().mockImplementation(async (options) => ({
        body: await options.operation(tx, options.key),
        replayed: false,
      })),
    };
    const service = new ShiftsService(
      {} as never,
      commands as never,
      { append: jest.fn() } as never,
      { append: jest.fn() } as never,
      { get: jest.fn().mockReturnValue('Asia/Ho_Chi_Minh') } as never,
      new LockService(),
    );

    await service.open(principal, randomUUID(), '0');

    const createInput = required(tx.shift.create.mock.calls[0])[0];
    expect(createInput.data.businessDate.toISOString()).toBe('2026-08-21T00:00:00.000Z');
  });
});
