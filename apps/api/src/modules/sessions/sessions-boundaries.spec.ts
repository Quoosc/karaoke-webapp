import { randomUUID } from 'node:crypto';

import { SessionsService } from './sessions.service';

describe('SessionsService check-in boundaries', () => {
  const principal = { id: randomUUID(), role: 'CASHIER', sessionId: randomUUID() } as never;
  const now = new Date('2026-08-20T12:00:00.000Z');
  const commands = { execute: jest.fn().mockResolvedValue({ body: {}, replayed: false }) };
  const service = new SessionsService(
    {} as never,
    commands as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    commands.execute.mockClear();
  });

  afterEach(() => jest.useRealTimers());

  it.each([
    ['29:59', 29 * 60_000 + 59_000],
    ['exactly 30:00', 30 * 60_000],
  ])('accepts a check-in backdated by %s', (_label, offset) => {
    service.open(principal, randomUUID(), {
      roomId: randomUUID(),
      checkInAt: new Date(now.getTime() - offset).toISOString(),
    });
    expect(commands.execute).toHaveBeenCalledTimes(1);
  });

  it('rejects a check-in beyond 30:00', () => {
    try {
      service.open(principal, randomUUID(), {
        roomId: randomUUID(),
        checkInAt: new Date(now.getTime() - 30 * 60_000 - 1).toISOString(),
      });
      throw new Error('Expected check-in boundary rejection');
    } catch (error) {
      expect((error as { getResponse(): unknown }).getResponse()).toMatchObject({
        code: 'CHECK_IN_TOO_EARLY',
      });
    }
    expect(commands.execute).not.toHaveBeenCalled();
  });

  it('rejects a future check-in', () => {
    try {
      service.open(principal, randomUUID(), {
        roomId: randomUUID(),
        checkInAt: new Date(now.getTime() + 1).toISOString(),
      });
      throw new Error('Expected future check-in rejection');
    } catch (error) {
      expect((error as { getResponse(): unknown }).getResponse()).toMatchObject({
        code: 'CHECK_IN_IN_FUTURE',
      });
    }
    expect(commands.execute).not.toHaveBeenCalled();
  });
});
