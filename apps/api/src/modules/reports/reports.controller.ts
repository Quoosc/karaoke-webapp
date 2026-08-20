import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import { ReportsService } from './reports.service';
import { ReportsInventoryQueryDto, ReportsRevenueQueryDto } from './reports.dto';
@Roles(Role.OWNER)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('revenue') @ApiOperation({ operationId: 'getRevenueReport' }) revenue(
    @Query() query: ReportsRevenueQueryDto,
  ) {
    return this.reports.revenue(query);
  }
  @Get('inventory') @ApiOperation({ operationId: 'getInventoryReport' }) inventory(
    @Query() query: ReportsInventoryQueryDto,
  ) {
    return this.reports.inventory(query);
  }
}
