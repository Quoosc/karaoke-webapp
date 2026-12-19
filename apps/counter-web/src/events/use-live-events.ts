import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  api,
  apiBaseUrl,
  commandHeaders,
  notifyAuthRequired,
  problemCode,
  requireData,
  requireOk,
} from '../lib/api';
import {
  acceptEvent,
  compareDecimalSequence,
  consumeSseChunk,
  type EventEnvelope,
} from './sse-event';

export type ConnectionState =
  'synchronizing' | 'connected' | 'resynchronized' | 'reconnecting' | 'offline';
function readSeenEventIds(storageKey: string) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) || '[]') as unknown;
    return new Set(
      Array.isArray(stored) ? stored.filter((value) => typeof value === 'string').slice(-500) : [],
    );
  } catch {
    return new Set<string>();
  }
}

function rememberEventIds(storageKey: string, seen: Set<string>) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify([...seen]));
  } catch {
    // Reconnect still uses the sequence cursor when storage is restricted.
  }
}

export function useLiveEvents(userId: string | undefined) {
  const queryClient = useQueryClient();
  const [streamState, setState] = useState<ConnectionState>('synchronizing');
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const handleNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('offline', handleNetwork);
    window.addEventListener('online', handleNetwork);
    return () => {
      window.removeEventListener('offline', handleNetwork);
      window.removeEventListener('online', handleNetwork);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const cursorKey = `karaoke:last-event-sequence:${userId}`;
    const eventIdsKey = `karaoke:seen-event-ids:${userId}`;
    const seen = readSeenEventIds(eventIdsKey);
    const controller = new AbortController();
    let streamController: AbortController | undefined;
    let resumeReconnect: (() => void) | undefined;
    let attempt = 0;
    let stopped = false;
    let acknowledgeTimer: ReturnType<typeof setTimeout> | undefined;
    let resynchronizedTimer: ReturnType<typeof setTimeout> | undefined;
    let acknowledged = '0';
    let cursor: string | undefined;

    const handleOffline = () => {
      if (resynchronizedTimer) clearTimeout(resynchronizedTimer);
      setState('offline');
      streamController?.abort();
    };
    const handleOnline = () => resumeReconnect?.();
    const waitToReconnect = (delay: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => resumeReconnect?.(), delay);
        resumeReconnect = () => {
          clearTimeout(timer);
          resumeReconnect = undefined;
          resolve();
        };
      });
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    const acknowledge = () => {
      if (
        stopped ||
        !cursor ||
        compareDecimalSequence(cursor, acknowledged) <= 0 ||
        acknowledgeTimer
      )
        return;
      acknowledgeTimer = setTimeout(() => {
        const sequence = cursor;
        if (!sequence || stopped) return;
        void (async () => {
          requireOk(
            await api.PUT('/events/seen', {
              headers: commandHeaders(),
              body: { lastSeenSequence: sequence },
              signal: controller.signal,
            }),
          );
          acknowledged = sequence;
        })()
          .catch(() => undefined)
          .finally(() => {
            acknowledgeTimer = undefined;
            if (acknowledged === sequence) acknowledge();
          });
      }, 400);
    };

    const invalidate = (event: EventEnvelope) => {
      if (!acceptEvent(seen, event.eventId)) return;
      if (event.type === 'ROOM_STATE_CHANGED') {
        void queryClient.invalidateQueries({ queryKey: ['operations'] });
        void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      }
      if (event.type === 'SESSION_UPDATED') {
        void queryClient.invalidateQueries({ queryKey: ['operations'] });
        void queryClient.invalidateQueries({ queryKey: ['session'] });
        void queryClient.invalidateQueries({ queryKey: ['rooms'] });
        void queryClient.invalidateQueries({ queryKey: ['invoices'] });
        void queryClient.invalidateQueries({ queryKey: ['shift'] });
        void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      }
      if (event.type === 'SHIFT_UPDATED') {
        void queryClient.invalidateQueries({ queryKey: ['operations'] });
        void queryClient.invalidateQueries({ queryKey: ['shift'] });
        void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
        void queryClient.invalidateQueries({ queryKey: ['shifts'] });
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
      }
      if (event.type === 'INVENTORY_UPDATED') {
        void queryClient.invalidateQueries({ queryKey: ['operations'] });
        void queryClient.invalidateQueries({ queryKey: ['inventory'] });
        void queryClient.invalidateQueries({ queryKey: ['products'] });
        void queryClient.invalidateQueries({ queryKey: ['session'] });
        void queryClient.invalidateQueries({ queryKey: ['reports', 'inventory'] });
      }
      rememberEventIds(eventIdsKey, seen);
    };

    const connect = async (): Promise<void> => {
      while (!stopped) {
        if (!navigator.onLine) {
          setState('offline');
          await waitToReconnect(10_000);
          continue;
        }
        try {
          setState(attempt ? 'reconnecting' : 'synchronizing');
          streamController = new AbortController();
          if (cursor === undefined) {
            const bootstrap = requireData(
              await api.GET('/operations/bootstrap', {
                signal: streamController.signal,
              }),
            );
            cursor = bootstrap.lastEventSequence;
            try {
              const saved = sessionStorage.getItem(cursorKey);
              if (saved && /^\d+$/.test(saved) && compareDecimalSequence(saved, cursor) <= 0)
                cursor = saved;
            } catch {
              // The bootstrap cursor is sufficient when browser storage is unavailable.
            }
            await queryClient.invalidateQueries();
          }
          if (stopped) return;
          const response = await fetch(`${apiBaseUrl}/events/stream`, {
            credentials: 'include',
            headers: { Accept: 'text/event-stream', 'Last-Event-ID': cursor },
            signal: streamController.signal,
          });
          if (response.status === 401) {
            notifyAuthRequired();
            stopped = true;
            return;
          }
          if (!response.ok || !response.body) throw new Error(`SSE ${response.status}`);
          acknowledge();
          if (attempt) {
            setState('resynchronized');
            resynchronizedTimer = setTimeout(() => setState('connected'), 1_500);
          } else setState('connected');
          attempt = 0;
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!stopped) {
            const chunk = await reader.read();
            if (chunk.done) break;
            const parsed = consumeSseChunk(buffer, decoder.decode(chunk.value, { stream: true }));
            buffer = parsed.buffer;
            for (const event of parsed.events) {
              if (compareDecimalSequence(event.sequence, cursor) <= 0) continue;
              invalidate(event);
              cursor = event.sequence;
              try {
                sessionStorage.setItem(cursorKey, cursor);
              } catch {
                // The in-memory cursor is retained until unmount.
              }
              acknowledge();
            }
          }
          if (!stopped) throw new Error('SSE connection ended');
        } catch (error) {
          if (stopped) return;
          if (problemCode(error) === 'AUTH_REQUIRED') return;
          if (resynchronizedTimer) clearTimeout(resynchronizedTimer);
          attempt += 1;
          setState(navigator.onLine ? 'reconnecting' : 'offline');
          const baseDelay = Math.min(10_000, 500 * 2 ** Math.min(attempt, 4));
          const delay = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
          await waitToReconnect(delay);
        }
      }
    };

    void connect();
    return () => {
      stopped = true;
      controller.abort();
      streamController?.abort();
      resumeReconnect?.();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (acknowledgeTimer) clearTimeout(acknowledgeTimer);
      if (resynchronizedTimer) clearTimeout(resynchronizedTimer);
    };
  }, [queryClient, userId]);

  return online ? streamState : 'offline';
}
