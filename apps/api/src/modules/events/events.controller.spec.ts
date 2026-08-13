import type { FastifyReply, FastifyRequest } from 'fastify';

import { EventsController } from './events.controller';

describe('EventsController SSE payload', () => {
  it('uses the outbox sequence as id and resumes only after Last-Event-ID', async () => {
    const writes: string[] = [];
    let onClose: (() => void) | undefined;
    const replayAfter = jest.fn().mockResolvedValue([
      {
        sequenceNo: 3n,
        eventId: '11111111-1111-4111-8111-111111111111',
        eventType: 'ROOM_STATE_CHANGED',
        occurredAt: new Date('2026-08-13T12:00:00.000Z'),
        payload: { roomId: '22222222-2222-4222-8222-222222222222' },
      },
    ]);
    const controller = new EventsController({
      replayAfter,
    } as never);
    const raw = {
      writeHead: jest.fn(),
      write: (chunk: string) => {
        writes.push(chunk);
        return true;
      },
    };
    const request = {
      headers: { 'last-event-id': '2' },
      raw: { once: (_event: string, handler: () => void) => (onClose = handler) },
    } as unknown as FastifyRequest;
    const reply = { hijack: jest.fn(), raw } as unknown as FastifyReply;

    await controller.stream(request, reply);
    onClose?.();

    expect(replayAfter).toHaveBeenCalledWith(2n);
    expect(writes.join('')).toContain('id: 3\n');
    expect(writes.join('')).not.toContain('id: 2\n');
    expect(writes.join('')).toContain('"sequence":"3"');
    expect(writes.join('')).toContain('"eventId":"11111111-1111-4111-8111-111111111111"');
  });
});
