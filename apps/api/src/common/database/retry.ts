export type RetryOptions = {
  maxAttempts?: number;
  baseJitterMs?: number;
  maxDelayMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
};

function postgresCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { code?: unknown; cause?: unknown; meta?: { code?: unknown } };
  if (typeof record.code === 'string') return record.code;
  if (typeof record.meta?.code === 'string') return record.meta.code;
  return postgresCode(record.cause);
}

export function isRetryableSerializationError(error: unknown): boolean {
  const code = postgresCode(error);
  return code === '40P01' || code === '40001';
}

export async function withPostgresRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseJitterMs = options.baseJitterMs ?? 50;
  const maxDelayMs = options.maxDelayMs ?? 1_000;
  const sleep =
    options.sleep ??
    ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const random = options.random ?? Math.random;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      if (attempt === maxAttempts || !isRetryableSerializationError(error)) throw error;
      const exponentialCap = baseJitterMs * 2 ** attempt;
      const delay = Math.min(maxDelayMs, Math.floor(random() * exponentialCap));
      await sleep(delay);
    }
  }

  throw new Error('Retry loop exhausted unexpectedly');
}
