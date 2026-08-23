import { acceptEvent } from './sse-event';

describe('SSE client-visible deduplication', () => {
  it('accepts a stable eventId once and rejects the duplicate', () => {
    const seen = new Set<string>();
    const eventId = '00000000-0000-4000-8000-000000000003';

    expect(acceptEvent(seen, eventId)).toBe(true);
    expect(acceptEvent(seen, eventId)).toBe(false);
  });

  it('keeps the bounded dedupe window', () => {
    const seen = new Set<string>();
    acceptEvent(seen, 'event-1', 2);
    acceptEvent(seen, 'event-2', 2);
    acceptEvent(seen, 'event-3', 2);

    expect(seen).toEqual(new Set(['event-2', 'event-3']));
  });
});
