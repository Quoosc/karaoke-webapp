import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { serializeExactValues } from '../../common/serialization/exact-values';
import { SseAuthGuard } from '../auth/sse-auth.guard';
import { Public } from '../auth/auth.decorators';
import { EventsService } from './events.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { EventCursorDto } from './events.dto';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get('stream')
  @Public()
  @UseGuards(SseAuthGuard)
  @ApiOperation({
    operationId: 'streamEvents',
    summary: 'Stream internal room, session, shift and inventory events',
  })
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

    let cursor = lastSequence;
    let consecutiveFailures = 0;
    while (!closed) {
      try {
        const events = await this.events.replayAfter(cursor);
        consecutiveFailures = 0;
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
          cursor = event.sequenceNo;
        }
        if (events.length === 0) await this.wait(250);
      } catch {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) {
          if (!closed)
            reply.raw.write('event: error\ndata: {"code":"EVENT_STREAM_UNAVAILABLE"}\n\n');
          break;
        }
        await this.wait(Math.min(250 * 2 ** (consecutiveFailures - 1), 2_000));
      }
    }
    cleanup();
  }

  @Put('seen')
  @Roles(Role.OWNER, Role.CASHIER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'updateEventCursor' })
  async seen(@Req() request: AuthenticatedRequest, @Body() body: EventCursorDto) {
    await this.events.updateCursor(request.user.id, BigInt(body.lastSeenSequence));
  }

  private wait(milliseconds: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
  }
}
