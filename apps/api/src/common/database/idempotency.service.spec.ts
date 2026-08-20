import { IdempotencyStatus } from '../../generated/prisma/client';
import { IdempotencyService } from './idempotency.service';

describe('IdempotencyService', () => {
  const service = new IdempotencyService();

  it('replays a completed request for the same key and hash', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'record-1',
      requestHash: Buffer.from(service.hashRequest({ amount: 100 })),
      status: IdempotencyStatus.COMPLETED,
      responseStatus: 201,
      responseBody: { id: 'resource-1' },
    });
    const tx = { $executeRaw: jest.fn(), idempotencyRecord: { findFirst } } as never;

    await expect(
      service.claim(tx, 'payments', 'key-1', service.hashRequest({ amount: 100 })),
    ).resolves.toEqual({ kind: 'replay', status: 201, body: { id: 'resource-1' } });
  });

  it('hashes semantically equivalent object keys identically', () => {
    expect(Buffer.from(service.hashRequest({ alpha: 1, nested: { beta: 2, gamma: 3 } }))).toEqual(
      Buffer.from(service.hashRequest({ nested: { gamma: 3, beta: 2 }, alpha: 1 })),
    );
  });

  it('stores exact JSON-safe values in completed responses', async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    const tx = { idempotencyRecord: { update } } as never;
    await service.complete(tx, 'record-id', 201, {
      sequence: 9_007_199_254_740_993n,
      createdAt: new Date('2026-08-19T00:00:00.000Z'),
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          responseBody: {
            sequence: '9007199254740993',
            createdAt: '2026-08-19T00:00:00.000Z',
          },
        }),
      }),
    );
  });

  it('rejects reusing a key with a different request hash', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'record-1',
      requestHash: Buffer.from(service.hashRequest({ amount: 100 })),
      status: IdempotencyStatus.IN_PROGRESS,
    });
    const tx = { $executeRaw: jest.fn(), idempotencyRecord: { findFirst } } as never;

    await expect(
      service.claim(tx, 'payments', 'key-1', service.hashRequest({ amount: 200 })),
    ).rejects.toMatchObject({
      response: { code: 'IDEMPOTENCY_KEY_REUSED' },
    });
  });
});
