import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { parseIfMatch } from '../../common/database/command.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { AdjustTimeDto, PaymentMethodDto } from './billing.dto';
import { BillingService } from './billing.service';
@Roles(Role.CASHIER)
@Controller('sessions/:sessionId')
export class BillingController {
  constructor(private readonly billing: BillingService) {}
  @Post('estimate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'calculateEstimate' })
  async estimate(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('idempotency-key') key: string,
  ) {
    return (await this.billing.estimate(req.user, id, key)).body;
  }
  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'startCheckout' })
  async checkout(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
  ) {
    return (await this.billing.checkout(req.user, id, parseIfMatch(match), key)).body;
  }
  @Post('time-adjustment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'adjustSessionTime' })
  async adjust(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: AdjustTimeDto,
  ) {
    return (await this.billing.adjust(req.user, id, parseIfMatch(match), key, body)).body;
  }
  @Put('payment-method') @ApiOperation({ operationId: 'selectPaymentMethod' }) async method(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: PaymentMethodDto,
  ) {
    return (await this.billing.method(req.user, id, parseIfMatch(match), key, body.paymentMethod))
      .body;
  }
}
