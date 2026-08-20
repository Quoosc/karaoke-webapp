export function postgresErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const value = error as { code?: unknown; cause?: unknown; meta?: { code?: unknown } };
  if (typeof value.code === 'string') return value.code;
  if (typeof value.meta?.code === 'string') return value.meta.code;
  return postgresErrorCode(value.cause);
}

export function isUniqueViolation(error: unknown) {
  const code = postgresErrorCode(error);
  return code === 'P2002' || code === '23505';
}
