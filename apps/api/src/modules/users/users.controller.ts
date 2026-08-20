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
import { CreateCashierDto, ResetCashierPasswordDto, UpdateCashierDto } from './users.dto';
import { UsersService } from './users.service';

@Roles(Role.OWNER)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ operationId: 'listUsers' })
  list() {
    return this.users.list();
  }

  @Post('cashiers')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'createCashier' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: CreateCashierDto,
  ) {
    return (await this.users.create(request.user, key, body)).body;
  }

  @Patch(':userId')
  @ApiOperation({ operationId: 'updateCashier' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: UpdateCashierDto,
  ) {
    return (await this.users.update(request.user, userId, parseIfMatch(ifMatch), key, body)).body;
  }

  @Post(':userId/reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'resetCashierPassword' })
  async resetPassword(
    @Req() request: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Headers('idempotency-key') key: string,
    @Body() body: ResetCashierPasswordDto,
  ) {
    await this.users.resetPassword(request.user, userId, key, body);
  }
}
