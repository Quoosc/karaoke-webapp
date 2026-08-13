import { IdempotencyStatus } from '../../generated/prisma/client';
import { IdempotencyService } from './idempotency.service';

describe('IdempotencyService', () => {
  it('replays a completed request for the same key and hash', async () => {
    const service = new IdempotencyService();
    const findFirst = jest.fn().mockResolvedValue({
      id: 'record-1',
      requestHash: Buffer.from(service.hashRequest({ amount: 100 })),
      status: IdempotencyStatus.COMPLETED,
      responseStatus: 201,
      responseBody: { id: 'resource-1' },
    });
    const tx = { idempotencyRecord: { findFirst } } as never;

    await expect(
      service.claim(tx, 'payments', 'key-1', service.hashRequest({ amount: 100 })),
    ).resolves.toEqual({ kind: 'replay', status: 201, body: { id: 'resource-1' } });
  });

  it('rejects reusing a key with a different request hash', async () => {
    const service = new IdempotencyService();
    const findFirst = jest.fn().mockResolvedValue({
      id: 'record-1',
      requestHash: Buffer.from(service.hashRequest({ amount: 100 })),
      status: IdempotencyStatus.IN_PROGRESS,
    });
    const tx = { idempotencyRecord: { findFirst } } as never;

    await expect(
      service.claim(tx, 'payments', 'key-1', service.hashRequest({ amount: 200 })),
    ).rejects.toMatchObject({
      response: { code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST' },
    });
  });
});
