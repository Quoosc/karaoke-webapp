import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';

import { parseIfMatch } from '../../common/database/command.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { RoomMaintenanceDto, RoomMapQueryDto, UpsertRoomDto } from './rooms.dto';
import { RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}
  @Roles(Role.OWNER, Role.CASHIER) @Get('map') @ApiOperation({ operationId: 'getRoomMap' }) map(
    @Query() query: RoomMapQueryDto,
  ) {
    return this.rooms.map(query.includeInactive);
  }
  @Roles(Role.OWNER, Role.CASHIER) @Get() @ApiOperation({ operationId: 'listRooms' }) list() {
    return this.rooms.list();
  }
  @Roles(Role.OWNER)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'createRoom' })
  async create(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertRoomDto,
  ) {
    return (await this.rooms.upsert(req.user, key, body)).body;
  }
  @Roles(Role.OWNER, Role.CASHIER) @Get(':roomId') @ApiOperation({ operationId: 'getRoom' }) get(
    @Param('roomId') id: string,
  ) {
    return this.rooms.get(id);
  }
  @Roles(Role.OWNER) @Patch(':roomId') @ApiOperation({ operationId: 'updateRoom' }) async update(
    @Req() req: AuthenticatedRequest,
    @Param('roomId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertRoomDto,
  ) {
    return (await this.rooms.upsert(req.user, key, body, id, parseIfMatch(match))).body;
  }
  @Roles(Role.OWNER)
  @Post(':roomId/maintenance')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'setRoomMaintenance' })
  async maintenance(
    @Req() req: AuthenticatedRequest,
    @Param('roomId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: RoomMaintenanceDto,
  ) {
    return (await this.rooms.maintenance(req.user, id, parseIfMatch(match), key, body)).body;
  }
  @Roles(Role.CASHIER)
  @Post(':roomId/cleaning/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'completeCleaning' })
  async cleaning(
    @Req() req: AuthenticatedRequest,
    @Param('roomId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
  ) {
    return (await this.rooms.completeCleaning(req.user, id, parseIfMatch(match), key)).body;
  }
}
