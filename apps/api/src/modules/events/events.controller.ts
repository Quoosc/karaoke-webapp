import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { serializeExactValues } from '../../common/serialization/exact-values';
import { SseAuthGuard } from '../auth/sse-auth.guard';
import { EventsService } from './events.service';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get('stream')
  @UseGuards(SseAuthGuard)
  @ApiOperation({ summary: 'Stream internal room, session, shift and inventory events' })
  @ApiProduces('text/event-stream')
  async stream(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const header = request.headers['last-event-id'];
    const rawLastId = Array.isArray(header) ? header[0] : header;
    const lastSequence = rawLastId && /^\d+$/.test(rawLastId) ? BigInt(rawLastId) : 0n;

    reply.hijack();
    reply.raw.writeHead(200, {
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'content-type': 'text/event-stream; charset=utf-8',
      'x-accel-buffering': 'no',
    });
    reply.raw.write('retry: 5000\n\n');

    let closed = false;
    const heartbeat = setInterval(() => {
      if (!closed) reply.raw.write(': heartbeat\n\n');
    }, 20_000);
    const cleanup = () => {
      closed = true;
      clearInterval(heartbeat);
    };
    request.raw.once('close', cleanup);

    try {
      const events = await this.events.replayAfter(lastSequence);
      for (const event of events) {
        if (closed) break;
        const payload = JSON.stringify(
          serializeExactValues({
            sequence: event.sequenceNo,
            eventId: event.eventId,
            type: event.eventType,
            occurredAt: event.occurredAt,
            data: event.payload,
          }),
        );
        reply.raw.write(`id: ${event.sequenceNo.toString()}\n`);
        reply.raw.write(`event: ${event.eventType}\n`);
        reply.raw.write(`data: ${payload}\n\n`);
      }
    } catch {
      if (!closed) reply.raw.write('event: error\ndata: {"code":"EVENT_STREAM_UNAVAILABLE"}\n\n');
    }
  }
}
