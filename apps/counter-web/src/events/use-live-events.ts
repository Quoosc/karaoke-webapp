import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { apiBaseUrl } from '../lib/api';
import { acceptEvent, type EventEnvelope } from './sse-event';

type ConnectionState = 'connected' | 'reconnecting' | 'offline';
const cursorKey = 'karaoke:last-event-sequence';

export function useLiveEvents(enabled: boolean) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<ConnectionState>('offline');
  const seen = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let attempt = 0;
    let stopped = false;

    const invalidate = (event: EventEnvelope) => {
      if (!acceptEvent(seen.current, event.eventId)) return;
      sessionStorage.setItem(cursorKey, event.sequence);
      if (event.type === 'ROOM_STATE_CHANGED')
        void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      if (event.type === 'SESSION_UPDATED')
        void queryClient.invalidateQueries({ queryKey: ['session'] });
      if (event.type === 'SHIFT_UPDATED')
        void queryClient.invalidateQueries({ queryKey: ['shift'] });
      if (event.type === 'INVENTORY_UPDATED')
        void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    };

    const connect = async (): Promise<void> => {
      while (!stopped) {
        try {
          setState(attempt ? 'reconnecting' : 'offline');
          const cursor = sessionStorage.getItem(cursorKey) || '0';
          const response = await fetch(`${apiBaseUrl}/events/stream`, {
            credentials: 'include',
            headers: { Accept: 'text/event-stream', 'Last-Event-ID': cursor },
            signal: controller.signal,
          });
          if (!response.ok || !response.body) throw new Error(`SSE ${response.status}`);
          setState('connected');
          attempt = 0;
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!stopped) {
            const chunk = await reader.read();
            if (chunk.done) break;
            buffer += decoder.decode(chunk.value, { stream: true });
            const frames = buffer.split('\n\n');
            buffer = frames.pop() || '';
            for (const frame of frames) {
              const data = frame
                .split('\n')
                .find((line) => line.startsWith('data: '))
                ?.slice(6);
              if (!data) continue;
              const event = JSON.parse(data) as EventEnvelope;
              invalidate(event);
            }
          }
          if (!stopped) throw new Error('SSE connection ended');
        } catch (error) {
          if (stopped || (error instanceof DOMException && error.name === 'AbortError')) return;
          attempt += 1;
          setState(navigator.onLine ? 'reconnecting' : 'offline');
          const delay = Math.min(10_000, 500 * 2 ** Math.min(attempt, 4));
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    };

    void connect();
    return () => {
      stopped = true;
      controller.abort();
    };
  }, [enabled, queryClient]);

  return state;
}
