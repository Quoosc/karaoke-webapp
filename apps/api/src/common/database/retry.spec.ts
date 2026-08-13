import { withPostgresRetry } from './retry';

describe('withPostgresRetry', () => {
  it('retries deadlocks and serialization failures at most three times', async () => {
    let calls = 0;
    const result = await withPostgresRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw { code: '40001' };
        return 'ok';
      },
      { sleep: async () => undefined, random: () => 0 },
    );

    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('does not retry unrelated database errors', async () => {
    const operation = jest.fn().mockRejectedValue({ code: '23505' });
    await expect(
      withPostgresRetry(operation, { sleep: async () => undefined }),
    ).rejects.toMatchObject({ code: '23505' });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('uses random jitter and enforces the configured maximum delay', async () => {
    const delays: number[] = [];
    let calls = 0;
    await withPostgresRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw { code: '40P01' };
        return 'ok';
      },
      {
        baseJitterMs: 100,
        maxDelayMs: 150,
        random: () => 1,
        sleep: async (delay) => {
          delays.push(delay);
        },
      },
    );
    expect(delays).toEqual([150, 150]);

    const varied: number[] = [];
    calls = 0;
    await withPostgresRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw { code: '40001' };
        return 'ok';
      },
      {
        baseJitterMs: 100,
        random: (() => {
          const values = [0.1, 0.9];
          return () => values.shift() ?? 0;
        })(),
        sleep: async (delay) => {
          varied.push(delay);
        },
      },
    );
    expect(varied).toEqual([20, 360]);
  });
});
