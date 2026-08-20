import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import { ReportsService } from './reports.service';
@Roles(Role.OWNER)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('revenue') @ApiOperation({ operationId: 'getRevenueReport' }) revenue(
    @Query('fromBusinessDate') from?: string,
    @Query('toBusinessDate') to?: string,
  ) {
    return this.reports.revenue(from, to);
  }
  @Get('inventory') @ApiOperation({ operationId: 'getInventoryReport' }) inventory(
    @Query('fromBusinessDate') from?: string,
    @Query('toBusinessDate') to?: string,
  ) {
    return this.reports.inventory(from, to);
  }
}
