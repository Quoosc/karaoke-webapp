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
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';

import { parseIfMatch } from '../../common/database/command.service';
import { FeatureFlagKey, Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { SettingsService } from './settings.service';
import { UpdateFeatureFlagDto, UpsertSurchargeRuleDto } from './settings.dto';

@Roles(Role.OWNER)
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('feature-flags') @ApiOperation({ operationId: 'listFeatureFlags' }) flags() {
    return this.settings.flags();
  }
  @Put('feature-flags/:key') @ApiOperation({ operationId: 'updateFeatureFlag' }) async updateFlag(
    @Req() req: AuthenticatedRequest,
    @Param('key') key: FeatureFlagKey,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') idem: string,
    @Body() body: UpdateFeatureFlagDto,
  ) {
    return (await this.settings.updateFlag(req.user, key, parseIfMatch(match), idem, body)).body;
  }
  @Get('surcharge-rules') @ApiOperation({ operationId: 'listSurchargeRules' }) rules() {
    return this.settings.rules();
  }
  @Post('surcharge-rules')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'createSurchargeRule' })
  async createRule(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertSurchargeRuleDto,
  ) {
    return (await this.settings.surcharge(req.user, key, body)).body;
  }
  @Patch('surcharge-rules/:ruleId')
  @ApiOperation({ operationId: 'updateSurchargeRule' })
  async updateRule(
    @Req() req: AuthenticatedRequest,
    @Param('ruleId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertSurchargeRuleDto,
  ) {
    return (await this.settings.surcharge(req.user, key, body, id, parseIfMatch(match))).body;
  }
}
