import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { InventoryAdjustmentDto, PurchaseStockDto } from './inventory.dto';
import { InventoryService } from './inventory.service';
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}
  @Roles(Role.OWNER, Role.CASHIER)
  @Get('balances')
  @ApiOperation({ operationId: 'listInventoryBalances' })
  balances() {
    return this.inventory.balances();
  }
  @Roles(Role.OWNER)
  @Post('purchases')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'recordPurchaseIn' })
  async purchase(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: PurchaseStockDto,
  ) {
    return (await this.inventory.purchase(req.user, key, body)).body;
  }
  @Roles(Role.OWNER)
  @Post('adjustments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'adjustInventory' })
  async adjustment(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: InventoryAdjustmentDto,
  ) {
    return (await this.inventory.adjustment(req.user, key, body)).body;
  }
  @Roles(Role.OWNER)
  @Get('movements')
  @ApiOperation({ operationId: 'listInventoryMovements' })
  movements() {
    return this.inventory.movements();
  }
}
