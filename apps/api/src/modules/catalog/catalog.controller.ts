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
  Query,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';

import { parseIfMatch } from '../../common/database/command.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  ListProductsQueryDto,
  UpsertCategoryDto,
  UpsertProductDto,
  UpsertUnitDto,
} from './catalog.dto';
import { CatalogService } from './catalog.service';

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Roles(Role.OWNER, Role.CASHIER)
  @Get('categories')
  @ApiOperation({ operationId: 'listCategories' })
  categories() {
    return this.catalog.listCategories();
  }

  @Roles(Role.OWNER)
  @Post('categories')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'createCategory' })
  async createCategory(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertCategoryDto,
  ) {
    return (await this.catalog.category(req.user, key, body)).body;
  }

  @Roles(Role.OWNER)
  @Patch('categories/:categoryId')
  @ApiOperation({ operationId: 'updateCategory' })
  async updateCategory(
    @Req() req: AuthenticatedRequest,
    @Param('categoryId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertCategoryDto,
  ) {
    return (await this.catalog.category(req.user, key, body, id, parseIfMatch(match))).body;
  }

  @Roles(Role.OWNER, Role.CASHIER)
  @Get('units')
  @ApiOperation({ operationId: 'listUnits' })
  units() {
    return this.catalog.listUnits();
  }

  @Roles(Role.OWNER)
  @Post('units')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'createUnit' })
  async createUnit(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertUnitDto,
  ) {
    return (await this.catalog.unit(req.user, key, body)).body;
  }

  @Roles(Role.OWNER)
  @Patch('units/:unitId')
  @ApiOperation({ operationId: 'updateUnit' })
  async updateUnit(
    @Req() req: AuthenticatedRequest,
    @Param('unitId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertUnitDto,
  ) {
    return (await this.catalog.unit(req.user, key, body, id, parseIfMatch(match))).body;
  }

  @Roles(Role.OWNER, Role.CASHIER)
  @Get('products')
  @ApiOperation({ operationId: 'listProducts' })
  products(@Query() query: ListProductsQueryDto) {
    return this.catalog.listProducts(query);
  }

  @Roles(Role.OWNER)
  @Post('products')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ operationId: 'createProduct' })
  async createProduct(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertProductDto,
  ) {
    return (await this.catalog.product(req.user, key, body)).body;
  }

  @Roles(Role.OWNER, Role.CASHIER)
  @Get('products/:productId')
  @ApiOperation({ operationId: 'getProduct' })
  product(@Param('productId') id: string) {
    return this.catalog.getProduct(id);
  }

  @Roles(Role.OWNER)
  @Patch('products/:productId')
  @ApiOperation({ operationId: 'updateProduct' })
  async updateProduct(
    @Req() req: AuthenticatedRequest,
    @Param('productId') id: string,
    @Headers('if-match') match: string | undefined,
    @Headers('idempotency-key') key: string,
    @Body() body: UpsertProductDto,
  ) {
    return (await this.catalog.product(req.user, key, body, id, parseIfMatch(match))).body;
  }
}
