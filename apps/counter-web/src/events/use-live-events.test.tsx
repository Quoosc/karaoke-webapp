import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { expect, it, vi } from 'vitest';
import { useLiveEvents } from './use-live-events';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://localhost/api/v1'));

it('reconnects at the last read sequence and refreshes rooms after a terminal replay error', async () => {
  const cache = new QueryClient();
  const invalidate = vi.spyOn(cache, 'invalidateQueries');
  const cursors: Array<string | null> = [];
  const frame = (sequence: string) => {
    const event = {
      sequence,
      eventId: crypto.randomUUID(),
      type: 'ROOM_STATE_CHANGED',
      occurredAt: '2026-12-12T01:00:00Z',
      data: {},
    };
    return `id: ${sequence}\nevent: ROOM_STATE_CHANGED\ndata: ${JSON.stringify(event)}\n\n`;
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      if (req.url.endsWith('/operations/bootstrap'))
        return Response.json({ lastEventSequence: '4' });
      if (req.url.endsWith('/events/seen')) return new Response(null, { status: 204 });
      cursors.push(req.headers.get('Last-Event-ID'));
      if (cursors.length === 1)
        return new Response(
          frame('5') + 'event: error\ndata: {"code":"EVENT_STREAM_UNAVAILABLE"}\n\n',
        );
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(frame('6')));
            req.signal.addEventListener('abort', () => controller.close(), { once: true });
          },
        }),
      );
    }),
  );
  const userId = crypto.randomUUID();
  const hook = renderHook(() => useLiveEvents(userId), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={cache}>{children}</QueryClientProvider>
    ),
  });
  try {
    await waitFor(
      () => expect(sessionStorage.getItem(`karaoke:last-event-sequence:${userId}`)).toBe('6'),
      { timeout: 4000 },
    );
    expect(cursors).toEqual(['4', '5']);
    expect(
      invalidate.mock.calls.filter(([filter]) => filter?.queryKey?.[0] === 'rooms'),
    ).toHaveLength(2);
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});
