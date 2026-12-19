import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { parseIfMatch } from '../../common/database/command.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ConfirmPaymentDto, ListInvoicesQueryDto } from './invoices.dto';
import { InvoicesService } from './invoices.service';
const invoiceIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
@Controller()
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}
  @Roles(Role.CASHIER)
  @Post('sessions/:sessionId/payment')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'confirmPayment' })
  async pay(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: ConfirmPaymentDto,
  ) {
    return (await this.invoices.pay(req.user, id, parseIfMatch(match), key, body)).body;
  }
  @Roles(Role.OWNER, Role.CASHIER)
  @Get('invoices')
  @ApiOperation({ operationId: 'listInvoices' })
  list(@Query() query: ListInvoicesQueryDto) {
    return this.invoices.list(query);
  }
  @Roles(Role.OWNER, Role.CASHIER)
  @Get('invoices/:invoiceId')
  @ApiOperation({ operationId: 'getInvoice' })
  get(@Param('invoiceId', invoiceIdPipe) id: string) {
    return this.invoices.get(id);
  }
  @Roles(Role.CASHIER)
  @Post('invoices/:invoiceId/print')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'recordInvoicePrint' })
  async print(
    @Req() req: AuthenticatedRequest,
    @Param('invoiceId', invoiceIdPipe) id: string,
    @Headers('idempotency-key') key: string,
  ) {
    return (await this.invoices.print(req.user, id, key)).body;
  }
}
