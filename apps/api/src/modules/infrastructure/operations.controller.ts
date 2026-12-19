import { Controller, Get, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { PrismaService } from '../../database/prisma.service';
import { Role, ShiftStatus } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { RoomsService } from '../rooms/rooms.service';
import { shiftView } from '../shifts/shifts.service';
@Roles(Role.OWNER, Role.CASHIER)
@Controller('operations')
export class OperationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: RoomsService,
  ) {}
  @Get('bootstrap') @ApiOperation({ operationId: 'getOperationsBootstrap' }) async bootstrap(
    @Req() req: AuthenticatedRequest,
  ) {
    // Read the replay boundary before the initial data. A write committed during bootstrap
    // may already appear in the snapshot, but must still be eligible for SSE replay.
    const last = await this.prisma.outboxEvent.findFirst({ orderBy: { sequenceNo: 'desc' } });
    const [user, shift, roomMap] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: req.user.id } }),
      this.prisma.shift.findFirst({ where: { status: ShiftStatus.OPEN } }),
      this.rooms.map(),
    ]);
    return {
      serverTime: new Date(),
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
      currentShift: shift ? shiftView(shift) : null,
      rooms: roomMap.rooms,
      lastEventSequence: (last?.sequenceNo ?? 0n).toString(),
    };
  }
}
