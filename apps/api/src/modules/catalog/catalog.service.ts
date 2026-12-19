import { randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { isUniqueViolation } from '../../common/database/database-errors';
import { LockService } from '../../common/database/lock.service';
import { DomainException } from '../../common/http/domain.exception';
import { pageResult, requireCursor } from '../../common/http/query.dto';
import { PrismaService } from '../../database/prisma.service';
import type { Product, ProductCategory, ProductUnit, Unit } from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import type {
  ListProductsQueryDto,
  UpsertCategoryDto,
  UpsertProductDto,
  UpsertUnitDto,
} from './catalog.dto';

const categoryView = (value: ProductCategory) => ({
  id: value.id,
  name: value.name,
  active: value.isActive,
  version: value.version,
});
const unitView = (value: Unit) => ({
  id: value.id,
  code: value.code,
  name: value.name,
  active: value.isActive,
  version: value.version,
});

type ProductWithUnits = Product & { units: Array<ProductUnit & { unit: Unit }> };
const productView = (value: ProductWithUnits) => ({
  id: value.id,
  sku: value.sku,
  name: value.name,
  categoryId: value.categoryId,
  baseUnitId: value.baseUnitId,
  salePricePerBaseUnitVnd: value.salePricePerBaseUnitVnd.toString(),
  stockPolicy: value.stockPolicy,
  active: value.isActive,
  units: value.units.map((entry) => ({
    id: entry.id,
    unitId: entry.unitId,
    unitName: entry.unit.name,
    factorToBase: entry.factorToBase.toString(),
    base: entry.isBase,
    canAllocateToRoom: entry.canAllocateToRoom,
    sealedPackage: entry.isSealedPackage,
    active: entry.isActive,
  })),
  version: value.version,
});

@Injectable()
export class CatalogService {
  constructor(
    private readonly locks: LockService,
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly audit: AuditService,
  ) {}

  async listCategories() {
    return {
      data: (await this.prisma.productCategory.findMany({ orderBy: { name: 'asc' } })).map(
        categoryView,
      ),
    };
  }

  async listUnits() {
    return { data: (await this.prisma.unit.findMany({ orderBy: { code: 'asc' } })).map(unitView) };
  }

  async listProducts(query: ListProductsQueryDto) {
    const cursor = requireCursor(
      query.cursor,
      query.cursor ? await this.prisma.product.findUnique({ where: { id: query.cursor } }) : null,
    );
    const data = await this.prisma.product.findMany({
      where: {
        ...(query.query
          ? {
              OR: [
                { name: { contains: query.query.trim(), mode: 'insensitive' as const } },
                { sku: { contains: query.query.trim(), mode: 'insensitive' as const } },
              ],
            }
          : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.active === undefined ? {} : { isActive: query.active }),
        ...(cursor
          ? {
              AND: [
                {
                  OR: [{ name: { gt: cursor.name } }, { name: cursor.name, id: { gt: cursor.id } }],
                },
              ],
            }
          : {}),
      },
      include: { units: { include: { unit: true }, orderBy: { createdAt: 'asc' } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: query.limit + 1,
    });
    const page = pageResult(data, query.limit, (value) => value.id);
    return { ...page, data: page.data.map(productView) };
  }

  async getProduct(id: string) {
    const value = await this.prisma.product.findUnique({
      where: { id },
      include: { units: { include: { unit: true }, orderBy: { createdAt: 'asc' } } },
    });
    if (!value) throw new NotFoundException('Product not found');
    return productView(value);
  }

  category(
    principal: AuthenticatedPrincipal,
    key: string,
    body: UpsertCategoryDto,
    id?: string,
    version?: number,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { id, version, body },
      responseStatus: id ? 200 : 201,
      operation: async (tx, requestId) => {
        try {
          const before = id ? await tx.productCategory.findUnique({ where: { id } }) : null;
          if (id && !before) throw new NotFoundException('Category not found');
          if (before && before.version !== version) this.stale('Category');
          const value = id
            ? await tx.productCategory.update({
                where: { id },
                data: { name: body.name.trim(), isActive: body.active, version: { increment: 1 } },
              })
            : await tx.productCategory.create({
                data: { id: randomUUID(), name: body.name.trim(), isActive: body.active },
              });
          const result = categoryView(value);
          await this.audit.append(tx, {
            action: id ? 'CATEGORY_UPDATED' : 'CATEGORY_CREATED',
            actorUserId: principal.id,
            entityType: 'ProductCategory',
            entityId: value.id,
            requestId,
            ...(before ? { before: categoryView(before) } : {}),
            after: result,
          });
          return result;
        } catch (error) {
          if (isUniqueViolation(error))
            throw new ConflictException({ code: 'CONCURRENT_MODIFICATION' });
          throw error;
        }
      },
    });
  }

  unit(
    principal: AuthenticatedPrincipal,
    key: string,
    body: UpsertUnitDto,
    id?: string,
    version?: number,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { id, version, body },
      responseStatus: id ? 200 : 201,
      operation: async (tx, requestId) => {
        try {
          const before = id ? await tx.unit.findUnique({ where: { id } }) : null;
          if (id && !before) throw new NotFoundException('Unit not found');
          if (before && before.version !== version) this.stale('Unit');
          const value = id
            ? await tx.unit.update({
                where: { id },
                data: {
                  code: body.code.trim().toUpperCase(),
                  name: body.name.trim(),
                  isActive: body.active,
                  version: { increment: 1 },
                },
              })
            : await tx.unit.create({
                data: {
                  id: randomUUID(),
                  code: body.code.trim().toUpperCase(),
                  name: body.name.trim(),
                  isActive: body.active,
                },
              });
          const result = unitView(value);
          await this.audit.append(tx, {
            action: id ? 'UNIT_UPDATED' : 'UNIT_CREATED',
            actorUserId: principal.id,
            entityType: 'Unit',
            entityId: value.id,
            requestId,
            ...(before ? { before: unitView(before) } : {}),
            after: result,
          });
          return result;
        } catch (error) {
          if (isUniqueViolation(error))
            throw new ConflictException({ code: 'CONCURRENT_MODIFICATION' });
          throw error;
        }
      },
    });
  }

  product(
    principal: AuthenticatedPrincipal,
    key: string,
    body: UpsertProductDto,
    id?: string,
    version?: number,
  ) {
    this.validateUnits(body);
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { id, version, body },
      responseStatus: id ? 200 : 201,
      operation: async (tx, requestId) => {
        try {
          if (id) await this.locks.lockUuidRows(tx, 'products', [id]);
          const before = id
            ? await tx.product.findUnique({
                where: { id },
                include: { units: { where: { isActive: true, isSealedPackage: true } } },
              })
            : null;
          if (id && !before) throw new NotFoundException('Product not found');
          if (before && before.version !== version) this.stale('Product');
          if (
            before &&
            (before.stockPolicy === 'BEER_SEALED_CASE' || body.stockPolicy === 'BEER_SEALED_CASE')
          ) {
            const previous = before.units[0];
            const next = body.units.find((unit) => unit.active && unit.sealedPackage);
            const changed =
              before.stockPolicy !== body.stockPolicy ||
              before.baseUnitId !== body.baseUnitId ||
              previous?.unitId !== next?.unitId ||
              previous?.factorToBase.toString() !== next?.factorToBase;
            if (
              changed &&
              ((await tx.stockBalance.findFirst({
                where: {
                  productId: before.id,
                  location: 'MAIN_STOCK',
                  quantityBaseUnits: { gt: 0n },
                },
                select: { productId: true },
              })) ||
                (await tx.sessionStockBalance.findFirst({
                  where: { productId: before.id, quantityBaseUnits: { gt: 0n } },
                  select: { productId: true },
                })))
            ) {
              throw new DomainException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                'INVALID_PRODUCT_UNIT',
                'Giữ quy cách hiện tại khi kho chính hoặc phòng còn bia. Tạo mã sản phẩm mới để dùng song song.',
              );
            }
          }
          const productId = id ?? randomUUID();
          if (id) {
            await tx.product.update({
              where: { id },
              data: {
                sku: body.sku.trim().toUpperCase(),
                name: body.name.trim(),
                categoryId: body.categoryId,
                baseUnitId: body.baseUnitId,
                salePricePerBaseUnitVnd: BigInt(body.salePricePerBaseUnitVnd),
                stockPolicy: body.stockPolicy,
                isActive: body.active,
                version: { increment: 1 },
              },
            });
          } else {
            await tx.product.create({
              data: {
                id: productId,
                sku: body.sku.trim().toUpperCase(),
                name: body.name.trim(),
                categoryId: body.categoryId,
                baseUnitId: body.baseUnitId,
                salePricePerBaseUnitVnd: BigInt(body.salePricePerBaseUnitVnd),
                stockPolicy: body.stockPolicy,
                isActive: body.active,
              },
            });
          }
          for (const entry of body.units) {
            await tx.productUnit.upsert({
              where: { productId_unitId: { productId, unitId: entry.unitId } },
              create: {
                id: randomUUID(),
                productId,
                unitId: entry.unitId,
                factorToBase: BigInt(entry.factorToBase),
                isBase: entry.base,
                canAllocateToRoom: entry.canAllocateToRoom,
                isSealedPackage: entry.sealedPackage,
                isActive: entry.active,
              },
              update: {
                factorToBase: BigInt(entry.factorToBase),
                isBase: entry.base,
                canAllocateToRoom: entry.canAllocateToRoom,
                isSealedPackage: entry.sealedPackage,
                isActive: entry.active,
              },
            });
          }
          await tx.productUnit.updateMany({
            where: { productId, unitId: { notIn: body.units.map((entry) => entry.unitId) } },
            data: { isActive: false, isBase: false },
          });
          const value = await tx.product.findUniqueOrThrow({
            where: { id: productId },
            include: { units: { include: { unit: true }, orderBy: { createdAt: 'asc' } } },
          });
          const oldPack = before?.stockPolicy === 'BEER_SEALED_CASE' ? before.units[0] : undefined;
          const newPack =
            value.stockPolicy === 'BEER_SEALED_CASE'
              ? value.units.find((unit) => unit.isActive && unit.isSealedPackage)
              : undefined;
          if (
            oldPack &&
            newPack &&
            (oldPack.id !== newPack.id || oldPack.factorToBase !== newPack.factorToBase)
          ) {
            // Room defaults are configured in display units. Keep the configured number of cases.
            const defaults = await tx.roomDefaultProduct.findMany({
              where: { productId, displayProductUnitId: oldPack.id },
            });
            for (const row of defaults) {
              if (row.quantityBaseUnits % oldPack.factorToBase !== 0n)
                throw new DomainException(
                  HttpStatus.UNPROCESSABLE_ENTITY,
                  'INVALID_PRODUCT_UNIT',
                  'Room default is not an exact number of sealed cases',
                );
              await tx.roomDefaultProduct.update({
                where: { roomId_productId: { roomId: row.roomId, productId } },
                data: {
                  displayProductUnitId: newPack.id,
                  quantityBaseUnits:
                    (row.quantityBaseUnits / oldPack.factorToBase) * newPack.factorToBase,
                },
              });
            }
          }
          const result = productView(value);
          await this.audit.append(tx, {
            action: id ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED',
            actorUserId: principal.id,
            entityType: 'Product',
            entityId: productId,
            requestId,
            after: result,
          });
          return result;
        } catch (error) {
          if (isUniqueViolation(error))
            throw new ConflictException({ code: 'CONCURRENT_MODIFICATION' });
          throw error;
        }
      },
    });
  }

  private validateUnits(body: UpsertProductDto) {
    const base = body.units.filter((entry) => entry.base);
    if (base.length !== 1 || base[0]?.unitId !== body.baseUnitId || base[0].factorToBase !== '1') {
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_PRODUCT_UNIT',
        'Exactly one factor-1 base unit is required',
      );
    }
    if (new Set(body.units.map((entry) => entry.unitId)).size !== body.units.length) {
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_PRODUCT_UNIT',
        'Product units must be unique',
      );
    }
    if (
      body.stockPolicy === 'BEER_SEALED_CASE' &&
      body.units.filter((entry) => entry.active && entry.sealedPackage).length !== 1
    ) {
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_PRODUCT_UNIT',
        'Beer requires exactly one active sealed case unit',
      );
    }
  }

  private stale(entity: string): never {
    throw new DomainException(
      HttpStatus.PRECONDITION_FAILED,
      'VERSION_MISMATCH',
      `${entity} version is stale`,
    );
  }
}
