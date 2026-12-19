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
import { CloseShiftDto, ListShiftsQueryDto, OpenShiftDto } from './shifts.dto';
import { ShiftsService } from './shifts.service';

@Controller('shifts')
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}
  @Roles(Role.OWNER, Role.CASHIER)
  @Get('current')
  @ApiOperation({ operationId: 'getCurrentShift' })
  current() {
    return this.shifts.current();
  }
  @Roles(Role.OWNER) @Get() @ApiOperation({ operationId: 'listShifts' }) list(
    @Query() query: ListShiftsQueryDto,
  ) {
    return this.shifts.list(query);
  }
  @Roles(Role.CASHIER)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'openShift' })
  async open(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: OpenShiftDto,
  ) {
    return (await this.shifts.open(req.user, key, body.openingCashVnd)).body;
  }
  @Roles(Role.CASHIER)
  @Post('current/preview-close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'previewShiftClose' })
  preview() {
    return this.shifts.preview();
  }
  @Roles(Role.CASHIER)
  @Patch('current/opening-cash')
  @ApiOperation({ operationId: 'updateOpeningCash' })
  async opening(
    @Req() req: AuthenticatedRequest,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: OpenShiftDto,
  ) {
    return (
      await this.shifts.updateOpeningCash(req.user, key, parseIfMatch(match), body.openingCashVnd)
    ).body;
  }
  @Roles(Role.CASHIER)
  @Post('current/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'closeShift' })
  async close(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: CloseShiftDto,
  ) {
    return (await this.shifts.close(req.user, key, body.actualCashVnd, body.previewToken)).body;
  }
  @Roles(Role.OWNER) @Get(':shiftId') @ApiOperation({ operationId: 'getShift' }) get(
    @Param('shiftId') id: string,
  ) {
    return this.shifts.get(id);
  }
}
