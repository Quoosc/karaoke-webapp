import type { FastifyReply, FastifyRequest } from 'fastify';

import { EventsController } from './events.controller';

describe('EventsController SSE payload', () => {
  it('ends the HTTP response after three replay failures so a reader can reconnect', async () => {
    const replayAfter = jest.fn().mockRejectedValue(new Error('unavailable'));
    const controller = new EventsController({ replayAfter } as never);
    const raw = { writeHead: jest.fn(), write: jest.fn(), end: jest.fn() };
    const request = { headers: { 'last-event-id': '8' }, raw: { once: jest.fn() } };
    await controller.stream(
      request as unknown as FastifyRequest,
      { hijack: jest.fn(), raw } as unknown as FastifyReply,
    );
    expect(replayAfter).toHaveBeenCalledTimes(3);
    expect(raw.end).toHaveBeenCalledWith(expect.stringContaining('EVENT_STREAM_UNAVAILABLE'));
  });
  it('uses the outbox sequence as id and resumes only after Last-Event-ID', async () => {
    const writes: string[] = [];
    let onClose: (() => void) | undefined;
    const replayAfter = jest
      .fn()
      .mockResolvedValueOnce([
        {
          sequenceNo: 3n,
          eventId: '11111111-1111-4111-8111-111111111111',
          eventType: 'ROOM_STATE_CHANGED',
          occurredAt: new Date('2026-08-13T12:00:00.000Z'),
          payload: { roomId: '22222222-2222-4222-8222-222222222222' },
        },
      ])
      .mockResolvedValue([]);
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

    const streaming = controller.stream(request, reply);
    await new Promise((resolve) => setTimeout(resolve, 10));
    onClose?.();
    await streaming;

    expect(replayAfter).toHaveBeenCalledWith(2n);
    expect(writes.join('')).toContain('id: 3\n');
    expect(writes.join('')).not.toContain('id: 2\n');
    expect(writes.join('')).toContain('"sequence":"3"');
    expect(writes.join('')).toContain('"eventId":"11111111-1111-4111-8111-111111111111"');
  });

  it('delivers an event created after the client has connected', async () => {
    const writes: string[] = [];
    let onClose: (() => void) | undefined;
    const replayAfter = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          sequenceNo: 4n,
          eventId: '33333333-3333-4333-8333-333333333333',
          eventType: 'SESSION_UPDATED',
          occurredAt: new Date('2026-08-13T12:00:01.000Z'),
          payload: { sessionId: '44444444-4444-4444-8444-444444444444' },
        },
      ])
      .mockResolvedValue([]);
    const controller = new EventsController({ replayAfter } as never);
    const request = {
      headers: { 'last-event-id': '3' },
      raw: { once: (_event: string, handler: () => void) => (onClose = handler) },
    } as unknown as FastifyRequest;
    const reply = {
      hijack: jest.fn(),
      raw: {
        writeHead: jest.fn(),
        write: (chunk: string) => {
          writes.push(chunk);
          if (chunk.includes('id: 4')) setTimeout(() => onClose?.(), 0);
          return true;
        },
      },
    } as unknown as FastifyReply;

    await controller.stream(request, reply);

    expect(replayAfter).toHaveBeenNthCalledWith(1, 3n);
    expect(replayAfter).toHaveBeenNthCalledWith(2, 3n);
    expect(writes.join('')).toContain('id: 4\n');
    expect(writes.join('')).toContain('"eventId":"33333333-3333-4333-8333-333333333333"');
  });
});
