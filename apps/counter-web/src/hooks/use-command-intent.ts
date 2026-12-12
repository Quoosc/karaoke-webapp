import { useCallback, useRef, useState } from 'react';

import { isAmbiguousNetworkError, newIdempotencyKey } from '../lib/api';

type IntentState = {
  key: string;
  promise?: Promise<unknown>;
};

/**
 * Keeps one idempotency key for one user intent. A transport failure retains the key so a
 * deliberate retry resolves the original command; a server response or success closes the intent.
 */
export function useCommandIntent() {
  const intents = useRef(new Map<string, IntentState>());
  const [pendingIntent, setPendingIntent] = useState<string | null>(null);

  const execute = useCallback(async <T>(intent: string, command: (key: string) => Promise<T>) => {
    const existing = intents.current.get(intent);
    if (existing?.promise) return existing.promise as Promise<T>;

    const key = existing?.key ?? newIdempotencyKey();
    const promise = command(key);
    intents.current.set(intent, { key, promise });
    setPendingIntent(intent);
    try {
      const result = await promise;
      intents.current.delete(intent);
      return result;
    } catch (error) {
      if (isAmbiguousNetworkError(error)) intents.current.set(intent, { key });
      else intents.current.delete(intent);
      throw error;
    } finally {
      setPendingIntent((current) => (current === intent ? null : current));
    }
  }, []);

  const abandon = useCallback((intent: string) => intents.current.delete(intent), []);

  return {
    execute,
    abandon,
    pendingIntent,
    isPending: pendingIntent !== null,
  };
}
