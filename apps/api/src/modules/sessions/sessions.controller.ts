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
  Req,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { parseIfMatch } from '../../common/database/command.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  AddSessionItemDto,
  MergeSessionsDto,
  OpenSessionDto,
  SetItemQuantityDto,
  TransferSessionDto,
} from './sessions.dto';
import { SessionsService } from './sessions.service';
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}
  @Roles(Role.CASHIER)
  @Post('open')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'openRoomSession' })
  async open(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: OpenSessionDto,
  ) {
    return (await this.sessions.open(req.user, key, body)).body;
  }
  @Roles(Role.OWNER, Role.CASHIER)
  @Get(':sessionId')
  @ApiOperation({ operationId: 'getSession' })
  get(@Param('sessionId') id: string) {
    return this.sessions.get(id);
  }
  @Roles(Role.CASHIER)
  @Post(':sessionId/items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'addSessionItem' })
  async item(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: AddSessionItemDto,
  ) {
    return (await this.sessions.item(req.user, id, parseIfMatch(match), key, body)).body;
  }
  @Roles(Role.CASHIER)
  @Patch(':sessionId/items/:itemId')
  @ApiOperation({ operationId: 'setSessionItemQuantity' })
  async quantity(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Param('itemId') itemId: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: SetItemQuantityDto,
  ) {
    return (await this.sessions.setQuantity(req.user, id, itemId, parseIfMatch(match), key, body))
      .body;
  }
  @Roles(Role.CASHIER)
  @Post(':sessionId/transfer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'transferSession' })
  async transfer(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: TransferSessionDto,
  ) {
    return (await this.sessions.transfer(req.user, id, parseIfMatch(match), key, body)).body;
  }
  @Roles(Role.CASHIER)
  @Post(':sessionId/merge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'mergeSessions' })
  async merge(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: MergeSessionsDto,
  ) {
    return (await this.sessions.merge(req.user, id, parseIfMatch(match), key, body)).body;
  }
}
