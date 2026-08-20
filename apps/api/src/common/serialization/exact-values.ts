export function serializeExactValues(value: unknown): unknown {
  if (typeof value === 'bigint') {
    return value.toString(10);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(serializeExactValues);
  }

  if (value && typeof value === 'object') {
    const candidate = value as { toFixed?: unknown; toString?: () => string };
    if (typeof candidate.toFixed === 'function' && typeof candidate.toString === 'function') {
      return candidate.toString();
    }

    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, serializeExactValues(entry)]),
    );
  }

  return value;
}
